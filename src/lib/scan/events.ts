import { EVENT, PERMIT2 } from "@/config/chain";
import type { Grant, RawLog } from "./types";

export const topicOf = (address: string) => `0x${address.toLowerCase().slice(2).padStart(64, "0")}`;
const asAddress = (word: string) => `0x${word.slice(-40)}`.toLowerCase();
const ADDRESS_WORD = /^0x0{24}[0-9a-fA-F]{40}$/;

export const keyOf = (g: Pick<Grant, "kind" | "contract" | "spender" | "item">) =>
  // One NFT has one approved spender at a time, so a newer approval of the same NFT replaces the older one.
  g.kind === "item" ? `item:${g.contract}:${g.item}` : `${g.kind}:${g.contract}:${g.spender}`;

/** Turns an approval event into a place to look, or null when it is not one of this owner's approvals. */
export function readLog(log: RawLog, owner: string): Grant | null {
  const [t0, t1, t2, t3] = log.topics;
  if (!t1 || !ADDRESS_WORD.test(t1) || asAddress(t1) !== owner.toLowerCase()) return null;
  const contract = log.address.toLowerCase();
  const base = { block: Number(BigInt(log.blockNumber)), logIndex: Number(BigInt(log.logIndex)), tx: log.transactionHash, item: null };
  if (t0 === EVENT.approval && log.topics.length === 3) return { ...base, kind: "token", contract, spender: asAddress(t2) };
  if (t0 === EVENT.approval && log.topics.length === 4) return { ...base, kind: "item", contract, spender: asAddress(t2), item: BigInt(t3).toString() };
  if (t0 === EVENT.approvalForAll && log.topics.length === 3) return { ...base, kind: "collection", contract, spender: asAddress(t2) };
  if (contract !== PERMIT2) return null;
  if ((t0 === EVENT.permit2Approval || t0 === EVENT.permit2Permit) && log.topics.length === 4) return { ...base, kind: "permit2", contract: asAddress(t2), spender: asAddress(t3) };
  if (t0 === EVENT.permit2Lockdown && /^0x[0-9a-fA-F]{128}$/.test(log.data)) return { ...base, kind: "permit2", contract: asAddress(log.data.slice(2, 66)), spender: asAddress(log.data.slice(66, 130)) };
  return null;
}

type At = { block: number | null; logIndex: number };
const later = (a: At, b: At) => (a.block ?? -1) - (b.block ?? -1) || a.logIndex - b.logIndex;

/** The earliest event that two reports of one approval know of, or none when that is the newest one itself. */
function firstOf(newest: Grant, other: Grant): Grant["first"] {
  const known = [newest, other].filter((g) => g.spender === newest.spender).flatMap((g) => [g.first, g.tx !== null && g.block !== null ? { block: g.block, logIndex: g.logIndex, tx: g.tx } : undefined]).filter((x) => x !== undefined);
  const first = known.sort(later)[0];
  return first && first.tx !== newest.tx ? first : undefined;
}

/** Keeps the newest event for each approval. Returns the keys that are new or changed. */
export function merge(into: Map<string, Grant>, add: Iterable<Grant | null>): string[] {
  const touched: string[] = [];
  for (const g of add) {
    if (!g) continue;
    const key = keyOf(g);
    const old = into.get(key);
    if (old && later(g, old) <= 0) {
      const first = firstOf(old, g);
      if (first?.tx !== old.first?.tx) into.set(key, { ...old, first });
      continue;
    }
    into.set(key, old ? { ...g, first: firstOf(g, old) } : g);
    touched.push(key);
  }
  return touched;
}
