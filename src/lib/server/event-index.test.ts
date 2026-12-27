import assert from "node:assert/strict";
import { test } from "node:test";
import { EVENT, USDG } from "@/config/chain";
import { topicOf } from "@/lib/scan/events";
import { KNOWN_EVENT } from "@/config/known-event";
import { ME as OWNER, NFT, ODD, approval, deps, world } from "@/lib/scan/mock-chain";
import { addRange, gaps } from "@/lib/scan/ranges";
import type { Range } from "@/lib/scan/types";
import { newState, scan, verdict } from "@/lib/scan/scan";
import { PAGE, TooLarge, approvalsFromIndex, type Get } from "./event-index";

const ME = `0x${"1".repeat(40)}`;
const APP = `0x${"2".repeat(40)}`;
const row = (block: number, i = 0) => ({ address: USDG, topics: [EVENT.approval, topicOf(ME), topicOf(APP), null], data: `0x${"0".repeat(63)}1`, blockNumber: `0x${block.toString(16)}`, logIndex: i ? `0x${i.toString(16)}` : "0x", transactionHash: `0x${"a".repeat(64)}`, timeStamp: "0x1", gasPrice: "0x1", gasUsed: "0x1", transactionIndex: "0x" });
const none = { status: "0", message: "No logs found", result: [] };

/** Stands in for the index, with the answer shapes its documentation shows. */
function index(rows: ReturnType<typeof row>[], o: { finished?: boolean; block?: number; answer?: unknown } = {}): Get {
  return async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith("indexing-status")) return { finished_indexing_blocks: o.finished ?? true };
    if (u.searchParams.get("action") === "eth_block_number") return { jsonrpc: "2.0", id: 1, result: `0x${(o.block ?? 100_000).toString(16)}` };
    if (o.answer) return o.answer;
    const [a, b] = [Number(u.searchParams.get("fromBlock")), Number(u.searchParams.get("toBlock"))];
    // The documentation promises no order, so the answer comes shuffled.
    const all = rows.filter((r) => r.topics[0] === u.searchParams.get("topic0") && r.topics[1] === u.searchParams.get("topic1") && Number(r.blockNumber) >= a && Number(r.blockNumber) <= b && (!u.searchParams.get("address") || r.address === u.searchParams.get("address")));
    const hit = all.map((r, i) => [(i * 7_919) % 10_007, r] as const).sort((x, y) => x[0] - y[0]).map(([, r]) => r).slice(0, PAGE);
    return hit.length ? { status: "1", message: "OK", result: hit } : none;
  };
}

test("a normal answer covers everything up to just below the newest indexed block", async () => {
  const r = await approvalsFromIndex(index([row(10), row(20, 3)]), ME, 200_000);
  assert.ok(r.state === "ok");
  assert.equal(r.logs.length, 2);
  assert.equal(r.logs[0].logIndex, "0x0");
  assert.deepEqual(r.ranges, [[0, 99_950]]);
});
test("a long list is read on, without losing or repeating events", async () => {
  const rows = Array.from({ length: 2_500 }, (_, i) => row(100 + Math.floor(i / 3), (i % 3) + 1));
  const r = await approvalsFromIndex(index(rows), ME, 100_000);
  assert.ok(r.state === "ok");
  assert.equal(r.logs.length, 2_500);
});
test("when the requests run out, only ranges with a whole answer are claimed", async () => {
  const rows = Array.from({ length: 40_000 }, (_, i) => row(100 + i, 1));
  const r = await approvalsFromIndex(index(rows), ME, 100_000);
  assert.ok(r.state === "ok");
  assert.ok(gaps(r.ranges, 0, 99_950).length > 0, "it does not claim everything");
  const got = new Set(r.logs.map((l) => Number(l.blockNumber)));
  for (const [a, b] of r.ranges) for (let n = Math.max(a, 100); n <= Math.min(b, 40_099); n++) assert.ok(got.has(n), `block ${n} was claimed without its event`);
});
test("a block with a full page of events is never claimed", async () => {
  const r = await approvalsFromIndex(index(Array.from({ length: PAGE }, (_, i) => row(500, i + 1))), ME, 100_000);
  assert.ok(r.state === "ok");
  assert.ok(r.ranges.every(([a, b]) => 500 < a || 500 > b));
});
test("an index that lacks an old event of the chain is not used", async () => {
  const old = { ...row(KNOWN_EVENT.block), address: KNOWN_EVENT.address, topics: [...KNOWN_EVENT.topics, topicOf(APP), null], transactionHash: KNOWN_EVENT.tx };
  assert.equal((await approvalsFromIndex(index([row(10)], { block: 9_000_000 }), ME, 9_000_000)).state, "failed");
  assert.equal((await approvalsFromIndex(index([row(10), old as never], { block: 9_000_000 }), ME, 9_000_000)).state, "ok");
});
test("a scan with the index ends with the same list as one without, and still reads every block", async () => {
  const logs = Array.from({ length: 2_300 }, (_, i) => approval(50 + i * 80, i % 3 ? NFT : ODD, `0x7${(i + 1).toString(16).padStart(39, "0")}`, 5n));
  const w = () => world({ head: 200_000, logs, allowance: Object.fromEntries(logs.filter((_, i) => i % 2).map((l) => [`${l.address}:0x${l.topics[2].slice(26)}`, 5n])) });
  const rows = logs.map((l) => ({ ...row(Number(l.blockNumber)), address: l.address, topics: [...l.topics, null], data: l.data, transactionHash: l.transactionHash }));
  const byChain = await scan(newState(OWNER), deps(w()), { full: true });
  const used = w();
  const byIndex = await scan(newState(OWNER), deps(used, { index: (who, head) => approvalsFromIndex(index(rows as never, { block: 150_000 }), who, head) }), { full: true });
  assert.equal(byIndex.index.state, "used");
  assert.equal(gaps(used.asked.any.reduce(addRange, [] as Range[]), 0, 200_000).length, 0);
  for (const s of [byChain, byIndex]) assert.equal(verdict(s).kind, "complete");
  const list = (s: typeof byChain) => [...s.grants].map(([k, g]) => `${k} ${g.block} ${JSON.stringify(s.live.get(k))}`).sort();
  assert.equal(list(byChain).length, 2_300);
  assert.deepEqual(list(byIndex), list(byChain));
});
test("one event with a huge load does not switch the index off", async () => {
  const inner = index([row(10), row(90_000)]);
  const get: Get = async (url) => {
    const u = new URL(url).searchParams;
    if (u.get("action") === "getLogs" && Number(u.get("fromBlock")) <= 70_000 && Number(u.get("toBlock")) >= 70_000) throw new TooLarge("index: too large");
    return inner(url);
  };
  const r = await approvalsFromIndex(get, ME, 100_000);
  assert.ok(r.state === "ok");
  assert.equal(r.logs.length, 2);
  assert.ok(r.ranges.every(([a, b]) => 70_000 < a || 70_000 > b));
  assert.ok(r.ranges.some(([a, b]) => a <= 90_000 && b >= 90_000));
});
test("an unfinished index is not used", async () => {
  assert.equal((await approvalsFromIndex(index([row(10)], { finished: false }), ME, 1_000)).state, "failed");
});
test("an error, a rate limit or a strange answer is a failure, never an empty list", async () => {
  for (const answer of [{ status: "0", message: "NOTOK", result: "Max rate limit reached" }, { status: "0", message: "Query timeout", result: [] }, { status: "0", message: "No logs found", result: null }, {}, null, { status: "1", message: "OK", result: [{ ...row(10), topics: [EVENT.approval, topicOf(APP)] }] }]) {
    await assert.rejects(approvalsFromIndex(index([], { answer: answer ?? { nothing: true } }), ME, 1_000));
  }
});
test("data that no approval needs is dropped, the event is kept", async () => {
  const r = await approvalsFromIndex(index([{ ...row(10), data: `0x${"ab".repeat(50_000)}` }, row(20)]), ME, 200_000);
  assert.ok(r.state === "ok");
  assert.deepEqual(r.logs.map((l) => l.data.length).sort((a, b) => a - b), [2, 66]);
});
