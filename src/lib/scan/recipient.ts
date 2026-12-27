import { getAddress } from "viem";
import { isKnownToken } from "./names";
import { Down, Stopped, type ChainNode } from "./node";

/* Facts about an address somebody is about to send to. Nothing here says that an address is fine to use. */

/** A transfer event from the wallet to somebody. `known`: from a token on our own list, whose events cannot be made up. */
export type Outgoing = { token: string; tx: string; block: number; known: boolean };
export type Contact = {
  address: string;
  /** Amounts above zero that left for this address, in tokens we know. Who sent them is checked apart, see proveSent. */
  sent: number;
  /** Amounts above zero that came from there, in tokens we know. */
  received: number;
  /** Zero-amount transfers in either direction: anybody can cause them, and they are how look-alike addresses get into a history. */
  empty: number;
  /** Transfers either way that only a contract we do not know reports. Its author can write any event, so they prove nothing. */
  claimed: number;
  last: number;
  out: Outgoing[];
};

export const MATCH = { ends: 6, each: 2 } as const;

/** Equal characters at the start and at the end, without 0x. */
export function sharedEnds(a: string, b: string): { head: number; tail: number } {
  const x = a.toLowerCase().slice(2);
  const y = b.toLowerCase().slice(2);
  let head = 0;
  while (head < 40 && x[head] === y[head]) head++;
  let tail = 0;
  while (tail < 40 - head && x[39 - tail] === y[39 - tail]) tail++;
  return { head, tail };
}

export type LookAlike = Contact & { head: number; tail: number };
/**
 * Past counterparties that resemble `target` but are not it. Two addresses agree by chance in 6 end characters about once in 6
 * million. Those that got known tokens from this wallet come first, so that made-up entries cannot push the real one off the list.
 */
export function lookAlikes(target: string, contacts: Contact[]): LookAlike[] {
  const t = target.toLowerCase();
  return contacts
    .filter((c) => c.address.toLowerCase() !== t)
    .map((c) => ({ ...c, ...sharedEnds(t, c.address) }))
    .filter((c) => c.head >= MATCH.each && c.tail >= MATCH.each && c.head + c.tail >= MATCH.ends)
    .sort((a, b) => Number(b.sent > 0) - Number(a.sent > 0) || b.head + b.tail - a.head - a.tail);
}

export type Spelling = "checksum-ok" | "checksum-wrong" | "no-checksum" | "not-an-address";
export function spelling(text: string): Spelling {
  if (!/^0x[0-9a-fA-F]{40}$/.test(text)) return "not-an-address";
  const body = text.slice(2);
  if (body === body.toLowerCase() || body === body.toUpperCase()) return "no-checksum";
  return getAddress(text.toLowerCase()) === text ? "checksum-ok" : "checksum-wrong";
}

/** Addresses nobody can ever send from. */
export function isDeadEnd(address: string): boolean {
  const a = address.toLowerCase();
  // The zero address, the built-in contracts right above it, and the usual burn address.
  return BigInt(a) < 0x10000n || a === "0x000000000000000000000000000000000000dead" || a === "0xdead000000000000000042069420694206942069";
}

export type Transfer = { from: string; to: string; amount: bigint; block: number; token: string; tx: string };
/** Events kept per address, the known tokens' ones before others. */
const KEPT = 40;
/** Adds transfers to a contact list. `me` is the wallet whose history it is; `known` says which contracts' events count. */
export function addTransfers(into: Map<string, Contact>, me: string, list: Transfer[], known: (token: string) => boolean = isKnownToken) {
  const self = me.toLowerCase();
  for (const t of list) {
    const out = t.from.toLowerCase() === self;
    const address = (out ? t.to : t.from).toLowerCase();
    if (address === self || (!out && t.to.toLowerCase() !== self)) continue;
    const c = into.get(address) ?? { address, sent: 0, received: 0, empty: 0, claimed: 0, last: 0, out: [] };
    const sure = known(t.token);
    if (t.amount === 0n) c.empty++;
    else if (!sure) c.claimed++;
    else if (out) c.sent++;
    else c.received++;
    if (out && t.amount > 0n) {
      c.out.push({ token: t.token.toLowerCase(), tx: t.tx.toLowerCase(), block: t.block, known: sure });
      if (c.out.length > KEPT * 2) c.out = byWeight(c.out).slice(0, KEPT);
    }
    c.last = Math.max(c.last, t.block);
    into.set(address, c);
  }
}
const byWeight = (list: Outgoing[]) => [...list].sort((a, b) => Number(b.known) - Number(a.known) || b.block - a.block);

/**
 * Whether the wallet itself sent something there.
 *   mine     transactions signed by this wallet that did it; `more` when there are others that were not looked at
 *   others   tokens we know left for this address, but in transactions somebody else sent
 *   unread   the chain did not show the transactions, so nothing is claimed
 */
export type Proof = { mine: number; more: boolean; others: number; unread: number };
type Tx = { hash?: string; from?: string; to?: string | null; input?: string };
const CHECKS = 8;

/** transfer(to), transferFrom(from, to) and the two safeTransferFrom calls, with `to` as the receiver. */
function callsTransferTo(input: string, to: string): boolean {
  const word = (n: number) => input.slice(10 + 64 * n, 74 + 64 * n).toLowerCase();
  const who = to.toLowerCase().slice(2).padStart(64, "0");
  const f = input.slice(0, 10).toLowerCase();
  return f === "0xa9059cbb" ? word(0) === who : ["0x23b872dd", "0x42842e0e", "0xb88d4fde", "0xf242432a"].includes(f) && word(1) === who;
}

/** Reads the transactions behind the transfers. An event alone is a claim of the contract that wrote it. */
export async function proveSent(node: Pick<ChainNode, "read">, me: string, contact: Contact | undefined): Promise<Proof> {
  const proof: Proof = { mine: 0, more: false, others: 0, unread: 0 };
  if (!contact) return proof;
  const events = byWeight(contact.out).filter((e, i, all) => all.findIndex((x) => x.tx === e.tx) === i);
  for (const e of events.slice(0, CHECKS)) {
    let tx: Tx;
    try {
      tx = await node.read<Tx>("eth_getTransactionByHash", [e.tx]);
      if (tx.hash?.toLowerCase() !== e.tx) throw new Down("The node answered a different question.");
    } catch (err) {
      if (err instanceof Stopped) throw err;
      proof.unread++;
      continue;
    }
    const signed = tx.from?.toLowerCase() === me.toLowerCase();
    // In a token we do not know, only a transfer the wallet asked for in so many words counts.
    const asked = tx.to?.toLowerCase() === e.token && callsTransferTo(tx.input ?? "", contact.address);
    if (signed && (e.known || asked)) proof.mine++;
    else if (e.known) proof.others++;
  }
  proof.more = proof.mine > 0 && events.length > CHECKS;
  return proof;
}

/** What the event index added to the comparison: nothing, a list, or a list that was cut off. */
export type IndexUse = "no" | "yes" | "part";
export const olderNote = (use: IndexUse) =>
  use === "part"
    ? "The event index named only a part of the older transfers of other tokens, so older look-alikes may be missing."
    : use === "yes"
      ? "The event index added older ones of other tokens, but its list may have holes."
      : "Older transfers of other tokens were not read, so older look-alikes may be missing.";
