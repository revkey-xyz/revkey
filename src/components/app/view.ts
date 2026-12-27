import { PERMIT2 } from "@/config/chain";
import { KNOWN_SPENDERS } from "@/config/lists.generated";
import { isKnownToken, knownSymbol, nameNote } from "@/lib/scan/names";
import { shortAddress } from "@/config/brand";
import { judge, isNoLimit, type Judged } from "@/lib/scan/risk";
import { daysSince, inOrder, newestDays, readFully, secondsLeft, standing, verdict, type ScanState } from "@/lib/scan/scan";
import type { ContractFacts, Grant, Live, SpenderFacts } from "@/lib/scan/types";

const NAMES = new Map(KNOWN_SPENDERS.map((k) => [k.address, k]));
export type Row = { key: string; grant: Grant; live: Live; judged: Judged; facts?: ContractFacts; spender?: SpenderFacts; known?: { name: string; source: string }; title: string; /** What to say about the token's name; null for tokens recognised by address, or while it is being read. */ named: { text: string; fake: boolean } | null; amount: string; setDaysAgo: number | null; /** The token's own code gives Permit2 this access as well. */ builtIn: boolean; /** See signedBy. */ signed: boolean | null };
const FAR = Date.UTC(2100, 0, 1) / 1000;
/** Permit2 lets an app ask for a date thousands of years away. That is no end. */
export const untilText = (until: number) => (until >= FAR ? "no end date" : `until ${new Date(until * 1000).toISOString().slice(0, 10)}`);

export function amountText(live: Live, facts?: ContractFacts): string {
  if (live.state !== "open") return "";
  if (live.amount === null) return "";
  if (isNoLimit(live.amount, facts?.supply ?? null)) return "No limit";
  if (!facts || facts.decimals === null) return `${live.amount} units`;
  return `${units(BigInt(live.amount), facts.decimals)} ${facts.symbol}`.trim();
}
export function units(v: bigint, decimals: number): string {
  const base = 10n ** BigInt(decimals);
  const whole = v / base;
  if (whole > 0n) {
    const frac = decimals ? (v % base).toString().padStart(decimals, "0").slice(0, 2).replace(/0+$/, "") : "";
    return whole.toLocaleString("en-US") + (frac && whole < 1_000_000n ? `.${frac}` : "");
  }
  if (v === 0n) return "0";
  const f = v.toString().padStart(decimals, "0");
  const lead = f.match(/^0*/)![0].length;
  return lead > 8 ? "<0.00000001" : `0.${f.slice(0, lead + 3).replace(/0+$/, "")}`;
}

const ORDER = { high: 0, unrated: 1, review: 2, fewer: 3 };
/** Approvals only the owner can have made, or of tokens recognised by address. Everything else may be spam. */
export const isSure = (g: Grant) => g.kind === "permit2" || isKnownToken(g.contract);

function rowOf(s: ScanState, key: string, grant: Grant, live: Live, contracts: Record<string, ContractFacts>, spenders: Record<string, SpenderFacts>): Row {
  const facts = contracts[grant.contract];
  const spender = spenders[grant.spender];
  const setDaysAgo = daysSince(s, grant.block);
  const judged = judge({ grant, live, facts, spender, setDaysAgo, bornDaysAgo: spender?.born ? daysSince(s, spender.born) : null });
  const symbol = knownSymbol(grant.contract) ?? facts?.symbol ?? "";
  const name = symbol || shortAddress(grant.contract);
  const title = grant.kind === "item" ? `${name} #${grant.item!.length > 12 ? `${grant.item!.slice(0, 6)}…${grant.item!.slice(-4)}` : grant.item}` : grant.kind === "collection" ? `${name}, whole collection` : name;
  return { key, grant, live, judged, facts, spender, known: NAMES.get(grant.spender), title, named: facts || isKnownToken(grant.contract) ? nameNote(grant.contract, symbol) : null, amount: live.state !== "open" ? "" : grant.kind === "item" ? "This one NFT" : grant.kind === "collection" ? "Every NFT held" : amountText(live, facts), setDaysAgo, builtIn: grant.spender === PERMIT2 && s.builtIn.includes(grant.contract), signed: null };
}

/** Lookups made in the background for contracts that may be spam: in all, and for the approvals of any one contract. */
export const LOOKUPS = { all: 200, each: 5 };
/**
 * Whose facts to read next without being asked. Approvals that are certain come first and all of them. The others share a budget, of
 * which no contract gets more than a few; `spent` remembers who used it. Lines that are on the screen are read in any case.
 */
export function nextLookups(open: Grant[], of: (g: Grant) => string, had: Set<string>, spent: Map<string, number>): string[] {
  const next = new Set(open.filter(isSure).map(of).filter((a) => !had.has(a)));
  let used = [...spent.values()].reduce((a, b) => a + b, 0);
  for (const g of open) {
    const a = of(g);
    const mine = spent.get(g.contract) ?? 0;
    if (isSure(g) || had.has(a) || next.has(a) || used >= LOOKUPS.all || mine >= LOOKUPS.each) continue;
    next.add(a);
    spent.set(g.contract, mine + 1);
    used++;
  }
  return [...next];
}

/** Transactions whose sender is read, at most. */
export const SENDERS = 2_000;
/**
 * Transactions whose sender decides where a line goes: only for tokens we do not know. One per contract first, and the newest and
 * the oldest in turns, so that a flood on either side does not keep the others waiting.
 */
export function nextSenders(open: Grant[], had: Set<string>): string[] {
  const by = open.filter((g) => !isSure(g) && g.tx).flatMap((g) => [{ contract: g.contract, tx: g.tx!, block: g.block! }, ...(g.first ? [{ contract: g.contract, tx: g.first.tx, block: g.first.block }] : [])]).filter((e) => !had.has(e.tx)).sort((a, b) => b.block - a.block);
  const turns = by.map((_, i) => by[i % 2 ? by.length - 1 - (i >> 1) : i >> 1]);
  const seen = new Set<string>();
  const first = turns.filter((e) => !seen.has(e.contract) && seen.add(e.contract));
  return [...new Set([...first, ...turns].map((e) => e.tx))].slice(0, Math.max(0, SENDERS - had.size));
}
/**
 * Whether this wallet sent the first or the latest transaction known for an approval. Only the latest would not do: a spender that
 * uses an approval becomes its last sender. Null as long as one of them is unread, and then the line is not moved down.
 */
export function signedBy(g: Grant, signed: Record<string, boolean>): boolean | null {
  const said = [g.tx, g.first?.tx].filter((t) => typeof t === "string").map((t) => signed[t]);
  return said.includes(true) ? true : said.length && said.every((x) => x === false) ? false : null;
}
/** Of a token we do not know, and every transaction known for it came from somebody else. */
export const isOthers = (r: Row) => !isSure(r.grant) && r.signed === false;

/** From how many lines of one unknown contract on the rest moves to the end. */
const CROWD = 3;
export function rowsOf(s: ScanState, contracts: Record<string, ContractFacts>, spenders: Record<string, SpenderFacts>, signed: Record<string, boolean> = {}): Row[] {
  const rows: Row[] = [];
  for (const [key, grant] of s.grants) {
    const live = s.live.get(key);
    if (live?.state === "open") rows.push({ ...rowOf(s, key, grant, live, contracts, spenders), signed: signedBy(grant, signed) });
  }
  rows.sort((a, b) => ORDER[a.judged.level] - ORDER[b.judged.level] || (b.judged.reachUsd ?? 0) - (a.judged.reachUsd ?? 0) || (b.grant.block ?? 0) - (a.grant.block ?? 0));
  // Anybody can write thousands of approvals into a wallet's history. They must not bury the ones that are certainly real, nor
  // may one contract push the others down. What the wallet signed itself comes before what others sent.
  const seen = new Map<string, number>();
  const place = new Map(rows.map((r) => {
    const n = seen.get(r.grant.contract) ?? 0;
    seen.set(r.grant.contract, n + 1);
    return [r.key, isSure(r.grant) ? 0 : (r.signed ? 1 : r.signed === null ? 3 : 5) + (n < CROWD ? 0 : 1)];
  }));
  return rows.sort((a, b) => place.get(a.key)! - place.get(b.key)!);
}
/** Approvals from the events that no contract has confirmed or denied. They are shown, never dropped. */
export function unansweredOf(s: ScanState, contracts: Record<string, ContractFacts>): Row[] {
  const rows: Row[] = [];
  for (const key of inOrder(s.grants, [...s.grants.keys()])) {
    const live = standing(s, key);
    // An older "open" is still in the list above.
    if (live.state === "unknown" && s.live.get(key)?.state === "open") continue;
    if (live.state === "unknown" || live.state === "silent") rows.push(rowOf(s, key, s.grants.get(key)!, live, contracts, {}));
  }
  return rows;
}

export const waitText = (seconds: number) => (seconds < 90 ? `about ${Math.max(5, Math.round(seconds / 5) * 5)} seconds` : seconds < 5_400 ? `about ${Math.round(seconds / 60)} minutes` : `about ${(seconds / 3600).toFixed(1)} hours`);
const ageText = (seconds: number) => (seconds < 5_400 ? `${Math.round(seconds / 60)} minutes` : seconds < 172_800 ? `${(seconds / 3600).toFixed(1)} hours` : `${Math.round(seconds / 86_400)} days`);
const many = (n: number, one: string, more: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;

/** What the page says about a scan, in one place: a title, what was read, and what was not. An unfinished scan never sounds finished. */
export function headline(s: ScanState): { title: string; read: string; left: string } {
  const v = verdict(s);
  const n = many(v.open, "open approval", "open approvals");
  const mute = v.silent ? `${many(v.silent, "approval", "approvals")} got no answer from ${many(v.mute, "contract", "contracts")} and may still be open` : "";
  if (s.phase === "failed" && s.head === 0) return { title: "The chain could not be read", read: "", left: "Nothing is known about this wallet yet. This is not an empty result." };
  if (s.head === 0) return { title: "Incomplete: the search is starting", read: "", left: "No block has been read yet." };
  if (v.kind === "complete") {
    const read = `Every contract was searched, blocks 0 to ${s.head.toLocaleString("en-US")}.`;
    const left = [mute ? `${mute}, so ${v.silent === 1 ? "it counts" : "they count"} neither as open nor as closed. ${v.silent === 1 ? "It is" : "They are"} listed as “no answer, may still be open”.` : "", v.open ? "" : "Rights that leave no standard event cannot be found this way."].filter(Boolean).join(" ");
    return { title: v.open ? `${n} in the whole chain${mute ? `; ${mute.replace(/^([\d,]+) approvals?/, "$1 more")}` : ""}` : mute ? `None confirmed open, but ${mute}` : "No open approval found in the whole chain", read, left };
  }
  const waiting = v.unknown ? `${many(v.unknown, "approval has", "approvals have")} no live answer yet.` : "";
  if (s.phase === "failed" && v.percent === 0 && v.open === 0) return { title: "Incomplete: the scan stopped", read: "", left: `No part of the chain could be searched fully, so nothing can be said about this wallet. ${waiting}`.trim() };
  const whole = readFully(s);
  const days = newestDays(s);
  const parts = [whole.permit2 ? "Permit2" : "", whole.contracts ? many(whole.contracts, "token you hold or are likely to use", "tokens you hold or are likely to use") : ""].filter(Boolean);
  const part = v.percent > 0 || s.any.length ? `${days !== null ? `the newest ${days < 10 ? days.toFixed(1) : Math.round(days)} days` : "the newest blocks"} (${v.percent === 0 ? "under 0.1" : v.percent}% of all blocks)` : "";
  const read = [parts.length ? `Read from first block to last: ${parts.join(" and ")}.` : "", part ? `Every other contract: ${v.missing.length > 1 ? `${v.percent}% of all blocks` : part}.` : ""].filter(Boolean).join(" ");
  const left = secondsLeft(s);
  const rest = v.missing.length ? `Not read yet: older approvals of other contracts${left ? `, ${waitText(left)} on the public node` : ""}.` : s.late ? "All blocks that this node knows were searched." : "All blocks were searched.";
  const late = s.late ? `The newest block this node knows is ${ageText(s.late)} old, so newer approvals may be missing. If other sites work, check the clock of this device.` : "";
  return {
    title: v.open ? `Incomplete: ${n} so far` : v.unknown ? `Incomplete: ${v.unknown} not confirmed yet` : "Incomplete: nothing found so far",
    read, left: [late, rest, waiting, mute ? `${mute[0].toUpperCase()}${mute.slice(1)}.` : ""].filter(Boolean).join(" "),
  };
}
export const PHASE: Record<ScanState["phase"], string> = { start: "Asking for the newest block", index: "Asking the event index", lists: "Reading Permit2 and well-known tokens", walk: "Searching every contract, newest blocks first", paused: "Paused", done: "Finished", failed: "Stopped by an error" };
