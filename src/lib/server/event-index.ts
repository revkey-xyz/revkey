import { APPROVAL_EVENTS, EVENT, PERMIT2 } from "@/config/chain";
import { KNOWN_EVENT } from "@/config/known-event";
import { topicOf } from "@/lib/scan/events";
import { addRange, gaps } from "@/lib/scan/ranges";
import type { Range, RawLog } from "@/lib/scan/types";

/*
 * Reads a wallet's events from Blockscout's index (PRO API), which can search every contract at once. Used only when the owner of
 * the site has set BLOCKSCOUT_API_KEY. Written from the provider's public documentation (read on 27 December 2026) and tested with
 * made-up answers in its format; never yet run with a real key. The rules:
 *   - an answer counts as empty only when the index says so in its own words; anything else is a failure;
 *   - an unfinished or lagging index only covers the blocks it has really indexed, and it must know an old event that exists;
 *   - one answer holds at most 1,000 events, and the documentation gives neither an order nor a next page. A full answer is thus
 *     taken as cut anywhere: the range is cut in two and asked again, and only ranges with a shorter answer are reported.
 * The scan takes the result as a list of places to look. It never counts a block as searched because of it.
 */
const API = "https://api.blockscout.com";
export const PAGE = 1_000;
/** Requests for one kind of event. What they do not cover is left to the chain's node. */
export const MAX_PAGES = 16;
/** The longest data that the events we ask for need: three words. Longer data is dropped, the event itself is kept. */
const DATA = 2 + 3 * 64;
/** Blocks at the tip that are left to the chain's own RPC. */
const TIP = 50;

/** What one kind of event may still take: events, characters of answers and requests. */
export type Room = { events: number; text: number; requests: number };
export const ROOM: Room = { events: 8_000, text: 12_000_000, requests: 36 };
/** Fetches one address of the index and books it on `room`. The key is added by the caller as a header, so it is in no address and no log. */
export type Get = (url: string, room?: Room) => Promise<unknown>;
/** The answer is longer than we accept. Events may carry any amount of data, so somebody can cause this on purpose. */
export class TooLarge extends Error {}
/** The allowance for requests is used up. What was read whole before that still counts. */
export class AtLimit extends Error {}
type Answer = { status?: string; message?: string; result?: unknown };
type Row = { address: string; topics: (string | null)[]; data: string; blockNumber: string; logIndex: string; transactionHash: string };

const asHex = (v: string) => (v === "0x" ? "0x0" : v);
function rowOf(r: Row): RawLog {
  if (!Array.isArray(r?.topics)) throw new Error("index: unreadable event");
  const log = { address: r.address, topics: r.topics.slice(0, 4).filter((t): t is string => typeof t === "string"), data: String(r.data).length > DATA ? "0x" : r.data, blockNumber: asHex(r.blockNumber), logIndex: asHex(r.logIndex), transactionHash: r.transactionHash };
  if (!/^0x[0-9a-fA-F]{40}$/.test(log.address) || !/^0x[0-9a-fA-F]+$/.test(log.blockNumber) || !/^0x[0-9a-fA-F]+$/.test(log.logIndex) || !log.topics.length || !/^0x[0-9a-fA-F]*$/.test(log.data) || !/^0x[0-9a-fA-F]{64}$/.test(log.transactionHash)) throw new Error("index: unreadable event");
  return log;
}

function listOf(a: Answer): unknown[] {
  if (Array.isArray(a?.result) && a.status === "1") return a.result;
  if (Array.isArray(a?.result) && a.result.length === 0 && /^no (logs|records) found$/i.test(String(a.message))) return [];
  throw new Error("index: refused");
}

/** `weight`: its part of the room. */
type Query = { address?: string; topic0: string; slot: 1 | 2; weight?: number };
async function ask(get: Get, who: string, q: Query, [from, to]: Range, room?: Room): Promise<RawLog[]> {
  const url = `${API}/v2/api?chain_id=4663&module=logs&action=getLogs&fromBlock=${from}&toBlock=${to}&topic0=${q.topic0}&topic${q.slot}=${who}&topic0_${q.slot}_opr=and${q.address ? `&address=${q.address}` : ""}`;
  const rows = listOf((await get(url, room)) as Answer).map((r) => rowOf(r as Row));
  for (const l of rows) {
    const n = Number(BigInt(l.blockNumber));
    if (n < from || n > to || l.topics[0].toLowerCase() !== q.topic0 || l.topics[q.slot]?.toLowerCase() !== who || (q.address && l.address.toLowerCase() !== q.address)) throw new Error("index: answered a different question");
  }
  return rows;
}

async function readEvents(get: Get, wallet: string, q: Query, to: number, room: Room): Promise<{ logs: RawLog[]; ranges: Range[]; limit: boolean }> {
  const logs = new Map<string, RawLog>();
  let ranges: Range[] = [];
  const todo: Range[] = [[0, to]];
  let limit = false;
  for (let n = 0; n < MAX_PAGES && todo.length; n++) {
    if (room.events <= 0) {
      limit = true;
      break;
    }
    const part = todo.shift()!;
    const rows = await ask(get, topicOf(wallet), q, part, room).catch((e) => {
      if (e instanceof TooLarge) return null;
      if (!(e instanceof AtLimit)) throw e;
      limit = true;
      return null;
    });
    if (limit) break;
    if (!rows) {
      const middle = part[0] + Math.floor((part[1] - part[0]) / 2);
      if (part[0] < part[1]) todo.push([part[0], middle], [middle + 1, part[1]]);
      continue;
    }
    // Events of a cut answer are true as well; only their range is not finished.
    for (const l of rows) {
      const id = `${Number(l.blockNumber)}:${Number(l.logIndex)}`;
      if (logs.has(id)) continue;
      if (room.events <= 0) {
        limit = true;
        break;
      }
      room.events--;
      logs.set(id, l);
    }
    if (limit) break;
    if (rows.length < PAGE) ranges = addRange(ranges, part);
    else if (part[0] < part[1]) {
      // Where half of the events that came back lie: a wallet's events mostly sit close together.
      const at = rows.map((l) => Number(l.blockNumber)).sort((x, y) => x - y)[rows.length >> 1];
      const middle = Math.min(at, part[1] - 1);
      todo.push([part[0], middle], [middle + 1, part[1]]);
    }
  }
  return { logs: [...logs.values()], ranges, limit };
}

/** Newest block the index has finished, or null when it is still filling older blocks. */
async function finishedUpTo(get: Get, head: number): Promise<number | null> {
  const status = (await get(`${API}/4663/api/v2/main-page/indexing-status`)) as { finished_indexing_blocks?: boolean };
  if (status?.finished_indexing_blocks !== true) return null;
  const block = (await get(`${API}/v2/api?chain_id=4663&module=block&action=eth_block_number`)) as { result?: string };
  if (typeof block?.result !== "string" || !/^0x[0-9a-fA-F]{1,12}$/.test(block.result)) throw new Error("index: no block number");
  return Math.min(head, Number(BigInt(block.result))) - TIP;
}

export type IndexResult = { state: "ok"; logs: RawLog[]; ranges: Range[]; /** It names only a part of what there is. */ partial?: boolean } | { state: "failed" };

async function gather(get: Get, wallet: string, head: number, queries: Query[]): Promise<IndexResult> {
  const to = await finishedUpTo(get, head);
  if (to === null || to < 0) return { state: "failed" };
  if (to >= KNOWN_EVENT.block) {
    const old = await ask(get, KNOWN_EVENT.topics[1], { topic0: KNOWN_EVENT.topics[0], slot: 1, address: KNOWN_EVENT.address }, [KNOWN_EVENT.block, KNOWN_EVENT.block]);
    if (!old.some((l) => l.transactionHash.toLowerCase() === KNOWN_EVENT.tx)) return { state: "failed" };
  }
  // Every kind of event has its own part of the room, and what one leaves goes to the next. None can use up another's part.
  const parts = [];
  const left = { ...ROOM };
  for (const [i, q] of queries.entries()) {
    const part = (q.weight ?? 1) / queries.slice(i).reduce((n, x) => n + (x.weight ?? 1), 0);
    const share: Room = { events: Math.floor(left.events * part), text: Math.floor(left.text * part), requests: Math.floor(left.requests * part) };
    const room = { ...share };
    parts.push(await readEvents(get, wallet, q, to, room));
    for (const k of ["events", "text", "requests"] as const) left[k] -= share[k] - Math.max(0, room[k]);
  }
  // A block counts only when every kind of event was read in it.
  let missing: Range[] = [];
  for (const p of parts) for (const g of gaps(p.ranges, 0, to)) missing = addRange(missing, g);
  const ranges = gaps(missing, 0, to).reverse();
  const logs = parts.flatMap((p) => p.logs);
  if (!logs.length && !ranges.length && parts.some((p) => p.limit)) throw new AtLimit("index: limit reached");
  return { state: "ok", logs, ranges, ...(missing.length ? { partial: true } : {}) };
}

export const approvalsFromIndex = (get: Get, wallet: string, head: number) =>
  // Permit2 first: only the owner can cause its events, while anybody can write the others. Half of the room is kept for token
  // approvals, the kind that matters most, and whatever the others leave comes on top.
  gather(get, wallet, head, [...APPROVAL_EVENTS].reverse().map((topic0) => ({ topic0, slot: 1 as const, weight: topic0 === EVENT.approval ? 4 : 1, ...(topic0 === EVENT.approval || topic0 === EVENT.approvalForAll ? {} : { address: PERMIT2 }) })));

export const transfersFromIndex = (get: Get, wallet: string, head: number) =>
  gather(get, wallet, head, [{ topic0: EVENT.transfer, slot: 1 }, { topic0: EVENT.transfer, slot: 2 }]);
