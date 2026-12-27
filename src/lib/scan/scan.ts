import { APPROVAL_EVENTS, EVENT, PERMIT2, SPAN_ANY_CONTRACT, SPAN_ONE_CONTRACT, USDG, WETH } from "@/config/chain";
import { COMMON_COLLECTIONS, COMMON_SPENDERS, COMMON_TOKENS, KNOWN_SPENDERS, PRICED } from "@/config/lists.generated";
import { merge, readLog, topicOf } from "./events";
import { ask, askAll, confirm, confirmAt } from "./live";
import { isListed } from "./names";
import { Down, Stopped, type ChainNode } from "./node";
import { addRange, gaps, nextWindow, percentRead } from "./ranges";
import type { Grant, Live, Range, RawLog } from "./types";

/*
 * The approval scan.
 *
 *   index   an event index, when the site has one: names approvals to ask about, early; covers nothing
 *   lists   Permit2's whole history for this wallet, then well-known tokens and the ones the wallet holds
 *   walk    every contract on the chain, newest blocks first, 30,000 blocks at a time
 *
 * `any` holds the blocks in which EVERY contract was read. Only that decides whether a scan is complete; the lists are a head start
 * and never count. A range is added in one place, `cover`, after the chain's own answer arrived, so a failed read leaves a gap that
 * stays visible. Live answers carry the block they were read at, and one place, `standing`, decides whether they still count.
 */
export type Phase = "start" | "index" | "lists" | "walk" | "paused" | "done" | "failed";
export type ScanState = {
  owner: string;
  head: number;
  /** Chain time of the head block, in seconds. */
  now: number;
  /** Seconds that the newest block is behind the clock of this device, when that is too much. */
  late: number;
  phase: Phase;
  any: Range[];
  permit2: Range[];
  perContract: Record<string, Range[]>;
  grants: Map<string, Grant>;
  live: Map<string, Live>;
  /** The block each live answer comes from. See `standing`. */
  readAt: Map<string, number>;
  /** The index only names places to look. Whatever it says, no block counts as read because of it. "wrong": it left out an event. */
  index: { state: "off" | "used" | "failed" | "wrong"; upTo: number | null };
  /** Block and chain time, oldest first, read at a few points of the chain. */
  clock: [block: number, time: number][];
  /** Plain sentences about what went wrong. An entry here never hides a finding. */
  problems: string[];
  /** Held tokens whose contract gives a spender access to everybody. */
  builtIn: string[];
  /** Held tokens whose history is read ahead of the walk. */
  ahead: { done: number; total: number };
  /** Whole-chain windows read in this visit, with their time, for the estimate. */
  pace: { windows: number; ms: number };
};

export type IndexAnswer = { state: "off" } | { state: "failed" } | { state: "limit" } | { state: "ok"; logs: RawLog[]; ranges: Range[]; partial?: boolean };
/** An old event that is known to exist. A node that does not return it does not keep old events, whatever else it answers. */
export type KnownEvent = { address: string; topics: string[]; block: number; tx: string };
export type ScanDeps = {
  node: ChainNode;
  known?: KnownEvent;
  index: (owner: string, head: number) => Promise<IndexAnswer>;
  emit: (s: ScanState) => void;
  clock?: () => number;
  parallel?: number;
  /** Leaves out the thousands of direct questions about listed pairs. A fork on a laptop fetches each of them one by one. */
  noPairs?: boolean;
};

export const newState = (owner: string): ScanState => ({
  owner: owner.toLowerCase(), head: 0, now: 0, late: 0, phase: "start", any: [], permit2: [], perContract: {}, grants: new Map(), live: new Map(),
  readAt: new Map(), index: { state: "off", upTo: null }, clock: [], problems: [], builtIn: [], ahead: { done: 0, total: 0 }, pace: { windows: 0, ms: 0 },
});

/**
 * What is known about one approval now. The only place that decides whether a live answer still counts: it must come from this scan,
 * and from a block that is not older than the newest event of this approval.
 */
export function standing(s: ScanState, key: string): Live {
  const live = s.live.get(key);
  if (!live) return { state: "unknown", why: "Not asked yet." };
  const at = s.readAt.get(key);
  const g = s.grants.get(key);
  return at !== undefined && at >= s.head && at >= (g?.block ?? 0) ? live : { state: "unknown", why: "There is no answer yet that is as new as this search." };
}

/** The only place where blocks become read: after the chain's node itself answered for all contracts in them. */
const cover = (s: ScanState, part: Range) => void (s.any = addRange(s.any, part));

export type Verdict = { kind: "complete" | "incomplete"; percent: number; missing: Range[]; open: number; unknown: number; silent: number; /** Contracts behind the silent ones. */ mute: number };
/** The only place that decides what the page may say. Zero findings in an incomplete scan stay "incomplete". */
export function verdict(s: ScanState): Verdict {
  const missing = s.head > 0 ? gaps(s.any, 0, s.head) : [];
  let open = 0;
  let unknown = 0;
  let silent = 0;
  const mute = new Set<string>();
  for (const key of s.grants.keys()) {
    const l = standing(s, key);
    // An older "open" stays on the list while it is asked for again; an older "closed" proves nothing.
    if (l.state === "unknown") {
      unknown++;
      if (s.live.get(key)?.state === "open") open++;
    } else if (l.state === "open") open++;
    else if (l.state === "silent") {
      silent++;
      mute.add(s.grants.get(key)!.contract);
    }
  }
  const complete = s.head > 0 && missing.length === 0 && unknown === 0 && s.late === 0;
  return { kind: complete ? "complete" : "incomplete", percent: s.head > 0 ? percentRead(s.any, s.head) : 0, missing, open, unknown, silent, mute: mute.size };
}

const say = (s: ScanState, text: string) => {
  if (!s.problems.includes(text)) s.problems.push(text);
};

/**
 * The order in which contracts are asked. Anybody can write thousands of approvals into a wallet's history, so the ones that only
 * the owner can have made (inside Permit2) and listed tokens go first, and one contract cannot push all the others back.
 */
export function inOrder(grants: Map<string, Grant>, keys: string[]): string[] {
  const seen = new Map<string, number>();
  const rank = (k: string) => {
    const g = grants.get(k)!;
    if (g.kind === "permit2" || isListed(g.contract)) return -1;
    const n = seen.get(g.contract) ?? 0;
    seen.set(g.contract, n + 1);
    return n;
  };
  return keys.map((k) => [k, rank(k)] as const).sort((a, b) => a[1] - b[1]).map(([k]) => k);
}

/** Asks the contracts about every approval that has no answer yet, or only the given ones. */
export async function confirmPending(s: ScanState, node: ChainNode, keys?: string[], tick?: () => void) {
  const todo = inOrder(s.grants, keys ?? [...s.grants.keys()].filter((k) => standing(s, k).state === "unknown"));
  for (let i = 0; i < todo.length; i += 60) {
    let part = todo.slice(i, i + 60);
    // A node that lags behind the newest block is given a moment. After that its answers are kept, and count as unknown.
    for (let k = 0; k < 3 && part.length; k++) {
      if (k) await node.rest(1_000);
      const said = await confirmAt(node, s.owner, part.map((x) => s.grants.get(x)!), s.now);
      part.forEach((x, n) => {
        s.live.set(x, said[n].live);
        // An answer that does not name its block may be of any age, so it does not count.
        if (said[n].at === null) s.readAt.delete(x);
        else s.readAt.set(x, said[n].at!);
      });
      part = part.filter((x) => s.live.get(x)!.state !== "unknown" && standing(s, x).state === "unknown");
    }
    tick?.();
  }
}

async function testHistory(node: ChainNode, k: KnownEvent) {
  const logs = await node.logs({ address: k.address, topics: k.topics }, [k.block - 5_000, k.block + 5_000]);
  if (!logs.some((l) => l.transactionHash.toLowerCase() === k.tx)) throw new Down("The node left out an old event that is on the chain, so its answers cannot be used");
}

/** Blocks come several times a second. A node this far behind has missed them, and with them maybe new approvals. */
const LATE = 300;

async function readHead(s: ScanState, node: ChainNode, clock: () => number) {
  // Two blocks back, so that every node behind the public address already has it.
  const head = Math.max(0, (await node.head()) - 2);
  const block = await node.read<{ timestamp: string }>("eth_getBlockByNumber", [`0x${head.toString(16)}`, false]);
  s.head = Math.max(s.head, head);
  s.now = Number(BigInt(block.timestamp));
  const behind = Math.floor(clock() / 1000) - s.now;
  s.late = behind > LATE ? behind : 0;
}

/** Reads the time of a few blocks spread over the chain. The pace of blocks changes, so one average would put dates days off. */
async function readClock(s: ScanState, node: ChainNode) {
  const at = [1, ...Array.from({ length: 11 }, (_, i) => Math.floor((s.head * (i + 1)) / 12)), s.head - 1_000_000].filter((b) => b > 0 && b < s.head);
  const points: [number, number][] = [[s.head, s.now]];
  for (const b of new Set(at)) {
    try {
      const block = await node.read<{ timestamp: string }>("eth_getBlockByNumber", [`0x${b.toString(16)}`, false], "history");
      points.push([b, Number(BigInt(block.timestamp))]);
    } catch (e) {
      if (e instanceof Stopped) throw e;
      // Fewer points only make a date less exact, and without any the page gives no date.
    }
  }
  s.clock = points.sort((a, b) => a[0] - b[0]);
}
/** About when a block was made, in seconds, or null when that was not read. */
export function timeOf(s: Pick<ScanState, "clock">, block: number): number | null {
  const i = s.clock.findIndex(([b]) => b >= block);
  if (i < 0) return null;
  const [b1, t1] = s.clock[i];
  if (b1 === block) return t1;
  if (i === 0) return null;
  const [b0, t0] = s.clock[i - 1];
  return t0 + ((t1 - t0) * (block - b0)) / (b1 - b0);
}
export function daysSince(s: Pick<ScanState, "clock" | "now">, block: number | null): number | null {
  const t = block === null ? null : timeOf(s, block);
  return t === null ? null : Math.max(0, (s.now - t) / 86_400);
}

/** One event, whether it came from the index or from the node. */
const eventId = (e: { blockNumber: string; logIndex: string } | Grant) => ("blockNumber" in e ? `${Number(BigInt(e.blockNumber))}:${Number(BigInt(e.logIndex))}` : `${e.block}:${e.logIndex}`);

function take(s: ScanState, logs: RawLog[]) {
  // Whether a live answer survives a newer event is decided in `standing`. An NFT may have got another spender to ask about.
  for (const key of merge(s.grants, logs.filter((l) => Number(l.blockNumber) <= s.head).map((l) => readLog(l, s.owner)))) if (s.grants.get(key)!.kind === "item") s.live.delete(key);
}

/** One contract's whole history for this wallet. Ranges already read are skipped. */
async function contractHistory(s: ScanState, node: ChainNode, address: string, topics: (string | null)[], have: Range[], store: (r: Range[]) => void) {
  let ranges = have;
  for (const [from, to] of gaps(have, 0, s.head)) {
    for (let hi = to; hi >= from; hi -= SPAN_ONE_CONTRACT) {
      await node.eachPart({ address, topics }, [Math.max(from, hi - SPAN_ONE_CONTRACT + 1), hi], (logs, part) => {
        take(s, logs);
        ranges = addRange(ranges, part);
        store(ranges);
      });
    }
  }
}

/** Reads one contract for approvals: token amounts and single NFTs, and whole-collection rights. */
export async function readContract(s: ScanState, node: ChainNode, contract: string) {
  for (const event of [EVENT.approval, EVENT.approvalForAll]) {
    const key = `${contract.toLowerCase()}:${event.slice(0, 10)}`;
    await contractHistory(s, node, contract.toLowerCase(), [event, topicOf(s.owner)], s.perContract[key] ?? [], (r) => (s.perContract[key] = r));
  }
}

/** An address made up for comparison. */
const STRANGER = "0x5c1e77aa04b2d9930f1b6e48c2d7a90b3f6614ee";

const BARE = { block: null, logIndex: 0, tx: null, item: null };

/**
 * Adds the pairs that are open now, found without an event.
 *
 * Some token contracts let a spender, mostly Permit2, move everybody's balance from the start. That right was never given and
 * cannot be taken back, so it is no approval. It shows because an address nobody uses "gave" it as well.
 */
async function addOpen(s: ScanState, node: ChainNode, pairs: Grant[], mine: (contract: string) => boolean, silentToo = false) {
  const live = await confirm(node, s.owner, pairs, s.now);
  const open = pairs.filter((_, i) => live[i].state === "open" || (silentToo && live[i].state !== "closed"));
  const same = await confirm(node, STRANGER, open, s.now);
  s.builtIn = [...new Set([...s.builtIn, ...open.filter((g, i) => same[i].state === "open" && mine(g.contract)).map((g) => g.contract)])];
  for (const key of merge(s.grants, open.filter((_, i) => same[i].state !== "open"))) s.live.delete(key);
}

/**
 * The outer layer of Permit2: which tokens Permit2 itself may take from the wallet. Every token that ever got a right inside
 * Permit2 is asked, also when that right has ended, because the outer approval stays until somebody closes it.
 */
async function gates(s: ScanState, node: ChainNode): Promise<string[]> {
  const tokens = [...new Set([...s.grants.values()].filter((g) => g.kind === "permit2").map((g) => g.contract))];
  await addOpen(s, node, tokens.map((contract) => ({ ...BARE, kind: "token", contract, spender: PERMIT2 })), () => true, true);
  return tokens;
}

/** Approvals the most used spenders hold now, asked directly: no events needed. */
async function commonPairs(s: ScanState, node: ChainNode): Promise<string[]> {
  const tokens = [...PRICED.map((p) => p.address), ...COMMON_TOKENS];
  const takers = [...new Set([...KNOWN_SPENDERS.map((k) => k.address), ...COMMON_SPENDERS])];
  const balances = await askAll(node, tokens.map((t) => ask.balance(t, s.owner)));
  const held = tokens.filter((_, i) => balances[i] !== null && BigInt(balances[i]!.slice(0, 66)) > 0n);
  const look = [...new Set([USDG, WETH, ...held])];
  const pairs: Grant[] = [];
  // Held tokens against every listed spender; the other listed contracts only against the most used ones, to stay within about seventy reads.
  for (const contract of look) for (const spender of takers) pairs.push({ ...BARE, kind: "token", contract, spender });
  for (const contract of tokens.filter((t) => !look.includes(t))) for (const spender of [PERMIT2, ...COMMON_SPENDERS.slice(0, 10)]) pairs.push({ ...BARE, kind: "token", contract, spender });
  for (const contract of COMMON_COLLECTIONS) for (const spender of COMMON_SPENDERS.slice(0, 20)) pairs.push({ ...BARE, kind: "collection", contract, spender });
  await addOpen(s, node, pairs, (c) => held.includes(c));
  return look;
}

async function lists(s: ScanState, d: ScanDeps) {
  await contractHistory(s, d.node, PERMIT2, [null, topicOf(s.owner)], s.permit2, (r) => (s.permit2 = r));
  await confirmPending(s, d.node);
  d.emit(s);
  const outer = await gates(s, d.node);
  await confirmPending(s, d.node);
  d.emit(s);
  const held = d.noPairs ? [USDG, WETH] : await commonPairs(s, d.node);
  await confirmPending(s, d.node);
  d.emit(s);
  // Tokens used with Permit2 and held ones matter most, and one contract may be read far back at once. Twelve keep the wait short.
  const named = [...s.grants.values()].filter((g) => g.kind === "token" && g.tx).map((g) => g.contract).filter(isListed);
  const first = [...new Set([...outer, ...held, ...named])].slice(0, 12);
  s.ahead = { done: 0, total: first.length };
  const todo = [...first];
  const worker = async () => {
    for (let contract; (contract = todo.shift()); ) {
      const key = `${contract}:${EVENT.approval.slice(0, 10)}`;
      await contractHistory(s, d.node, contract, [EVENT.approval, topicOf(s.owner)], s.perContract[key] ?? [], (r) => (s.perContract[key] = r));
      s.ahead = { done: s.ahead.done + 1, total: first.length };
      d.emit(s);
    }
  };
  await Promise.all(Array.from({ length: d.parallel ?? 3 }, worker));
  await confirmPending(s, d.node);
}

/** Walks back through the chain. Stops after `windows` windows, or runs to the first block. */
export async function walk(s: ScanState, d: ScanDeps, windows = Infinity) {
  const clock = d.clock ?? Date.now;
  s.phase = "walk";
  const began = clock();
  const msBefore = s.pace.ms;
  let confirming = false;
  let claimed = s.any;
  let started = 0;
  let failure: unknown = null;
  // One range that cannot be read must not keep the others from being read. Three in a row mean that the node is the problem.
  let first: unknown = null;
  let inRow = 0;
  let full = 0;
  const topics = [APPROVAL_EVENTS, topicOf(s.owner)];
  const worker = async () => {
    while (!failure && started < windows) {
      const next = nextWindow(claimed, s.head, SPAN_ANY_CONTRACT);
      if (!next) return;
      started++;
      claimed = addRange(claimed, next);
      try {
        await d.node.eachPart({ topics }, next, (logs, part) => {
          take(s, logs);
          cover(s, part);
        }, () => void full++);
        inRow = 0;
        s.pace = { windows: s.pace.windows + 1, ms: msBefore + clock() - began };
        // Live values are read as findings come in, by one worker at a time.
        const due = [...s.grants.keys()].filter((k) => s.live.get(k)?.state !== "unknown" && standing(s, k).state === "unknown");
        if (due.length && !confirming) {
          confirming = true;
          await confirmPending(s, d.node, due).finally(() => (confirming = false));
        }
        d.emit(s);
      } catch (e) {
        first ??= e;
        if (e instanceof Stopped || ++inRow >= 3) failure ??= e;
      }
    }
  };
  await Promise.all(Array.from({ length: d.parallel ?? 3 }, worker));
  if (full) say(s, `${full} ${full === 1 ? "block holds" : "blocks hold"} more events than the node will list, so ${full === 1 ? "it stays" : "they stay"} on the list of unread blocks. Somebody may have filled ${full === 1 ? "it" : "them"} on purpose.`);
  if (failure) throw failure;
  // A few rounds, so that a contract that chokes the node reaches the end of its chances and the search can end without it.
  for (let k = 0; k < 3 && (k === 0 || verdict(s).unknown); k++) await confirmPending(s, d.node, undefined, () => d.emit(s));
  if (first) throw first;
}

/** Windows read without being asked, about two days of blocks. The rest of the chain is read when the visitor starts it. */
export const FIRST_WINDOWS = 45;

/** Runs a scan, or carries on with an earlier one. Never throws: what went wrong is in `problems` and the state says "failed" or "paused". */
export async function scan(s: ScanState, d: ScanDeps, options: { full?: boolean; skipLists?: boolean } = {}): Promise<ScanState> {
  const step = async (name: string, run: () => Promise<void>) => {
    try {
      await run();
      return true;
    } catch (e) {
      if (e instanceof Stopped) throw e;
      say(s, `${name}: ${e instanceof Down || e instanceof Error ? e.message : "it failed"}`);
      return false;
    }
  };
  s.problems = [];
  s.phase = "start";
  let clock = Promise.resolve();
  d.emit(s);
  try {
    if (!(await step("Reading the newest block failed", () => readHead(s, d.node, d.clock ?? Date.now)))) {
      s.phase = "failed";
      d.emit(s);
      return s;
    }
    if (d.known && !(await step("Checking the node failed", () => testHistory(d.node, d.known!)))) {
      s.phase = "failed";
      d.emit(s);
      return s;
    }
    // Dates are nice to have: nothing waits for them until the lists are done, and nothing stops without them.
    clock = readClock(s, d.node).then(() => d.emit(s), () => {});
    // The index names approvals to ask about, at once and over the whole chain. It gives no list of what it left out, so its word
    // never makes a block count as read; the walk below still does that.
    let told: { events: Set<string>; upTo: number } | null = null;
    /** Tells the visitor when the chain has shown an approval that the index did not name. */
    const compare = () => {
      if (!told || s.index.state === "wrong" || ![...s.grants.values()].some((g) => g.tx && g.block! <= told!.upTo && !told!.events.has(eventId(g)))) return;
      s.index = { state: "wrong", upTo: null };
      say(s, "The event index left out an approval that is on the chain. Its list is not whole.");
    };
    if (gaps(s.any, 0, s.head).length) {
      s.phase = "index";
      d.emit(s);
      const said = await d.index(s.owner, s.head).catch(() => ({ state: "failed" }) as IndexAnswer);
      if (said.state === "failed") {
        s.index = { state: "failed", upTo: null };
        say(s, "The event index did not answer, so the blocks are read one range at a time.");
      } else if (said.state === "limit") {
        s.index = { state: "failed", upTo: null };
        say(s, "The event index has reached its limit for now, so the blocks are read one range at a time.");
      } else if (said.state === "ok") {
        take(s, said.logs);
        if (said.partial) say(s, "The event index named only a part of the older approvals, because there are too many or its limit was reached. The rest shows up as the blocks are read.");
        const from0 = said.ranges.find(([a]) => a === 0);
        const upTo = Math.min(s.head, from0?.[1] ?? 0);
        told = { events: new Set(said.logs.map(eventId)), upTo };
        s.index = { state: "used", upTo };
      }
    }
    if (!options.skipLists) {
      s.phase = "lists";
      d.emit(s);
      await step("Reading well-known tokens stopped early", () => lists(s, d));
    }
    compare();
    await clock;
    await step("Asking the contracts stopped early", () => confirmPending(s, d.node, [...s.grants.keys()], () => d.emit(s)));
    const walked = await step("Part of the chain could not be read", () => walk(s, d, options.full ? Infinity : FIRST_WINDOWS));
    compare();
    s.phase = gaps(s.any, 0, s.head).length === 0 ? "done" : walked ? "paused" : "failed";
  } catch (e) {
    // The visitor pressed stop.
    s.phase = "paused";
    if (!(e instanceof Stopped)) say(s, (e as Error).message);
  }
  d.emit(s);
  return s;
}

/** Milliseconds per window over a whole search, measured on the public node on 27 December 2026. The first windows go faster. */
export const USUAL_PACE = 440;
/** Seconds left, never less than the usual pace says until this visit has shown a pace of its own; null when nothing is left to walk. */
export function secondsLeft(s: ScanState): number | null {
  const windows = gaps(s.any, 0, s.head).reduce((n, [a, b]) => n + Math.ceil((b - a + 1) / SPAN_ANY_CONTRACT), 0);
  if (!windows || !s.head) return null;
  const own = s.pace.windows ? s.pace.ms / s.pace.windows : USUAL_PACE;
  return Math.max(1, Math.round((windows * (s.pace.windows >= 300 ? own : Math.max(own, USUAL_PACE))) / 1000));
}

/** What was read from the first block to the newest, whatever happened elsewhere. */
export function readFully(s: ScanState): { permit2: boolean; contracts: number } {
  const all = (r: Range[] | undefined) => s.head > 0 && Boolean(r) && gaps(r!, 0, s.head).length === 0;
  const event = `:${EVENT.approval.slice(0, 10)}`;
  return { permit2: all(s.permit2), contracts: Object.entries(s.perContract).filter(([k, r]) => k.endsWith(event) && all(r)).length };
}
/** Days before the newest block in which every contract was read without a gap; null when that is not known. */
export function newestDays(s: ScanState): number | null {
  const last = s.any.find(([a, b]) => a <= s.head && b >= s.head);
  return last ? daysSince(s, last[0]) : null;
}

/* ---------- kept in this browser only, so a long scan can go on later. Findings without an event are asked for again. ---------- */
type Kept = { v: 2; owner: string; any: Range[]; permit2: Range[]; perContract: Record<string, Range[]>; grants: Grant[] };
export const pack = (s: ScanState): string => JSON.stringify({ v: 2, owner: s.owner, any: s.any, permit2: s.permit2, perContract: s.perContract, grants: [...s.grants.values()].filter((g) => g.block !== null) } satisfies Kept);
/** Live values are never kept: they are read again every time. */
export function unpack(text: string | null, owner: string): ScanState {
  const s = newState(owner);
  try {
    const k = JSON.parse(text ?? "") as Kept;
    const ok = (r: unknown): r is Range[] => Array.isArray(r) && r.every((x) => Array.isArray(x) && x.length === 2 && x.every((n) => Number.isSafeInteger(n) && n >= 0));
    if (k.owner !== s.owner || !Array.isArray(k.grants)) return s;
    merge(s.grants, k.grants);
    // In the first version a block could count as read because the index said so. Its findings are asked again, its ranges dropped.
    if (k.v !== 2 || !ok(k.any) || !ok(k.permit2) || !Object.values(k.perContract).every(ok)) return s;
    return { ...s, any: k.any, permit2: k.permit2, perContract: k.perContract };
  } catch {
    return s;
  }
}
