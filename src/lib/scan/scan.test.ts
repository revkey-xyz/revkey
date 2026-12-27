import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeEventTopics, parseAbi, toEventSelector } from "viem";
import { EVENT, PERMIT2, USDG, WETH } from "@/config/chain";
import { keyOf, merge, readLog, topicOf } from "./events";
import { APP, ME, NFT, ODD, approval, chain, deps, log, word, world } from "./mock-chain";
import { cleanText } from "./names";
import { Busy, ChainNode, Down, TooMany } from "./node";
import { addRange, gaps, nextWindow, percentRead } from "./ranges";
import { newState, pack, scan, unpack, verdict, type IndexAnswer } from "./scan";
import type { Range } from "./types";

test("event topics are the hashes of their signatures", () => {
  assert.equal(EVENT.approval, toEventSelector("Approval(address,address,uint256)"));
  assert.equal(EVENT.approvalForAll, toEventSelector("ApprovalForAll(address,address,bool)"));
  assert.equal(EVENT.permit2Approval, toEventSelector("Approval(address,address,address,uint160,uint48)"));
  assert.equal(EVENT.permit2Permit, toEventSelector("Permit(address,address,address,uint160,uint48,uint48)"));
  assert.equal(EVENT.permit2Lockdown, toEventSelector("Lockdown(address,address,address)"));
  assert.equal(EVENT.transfer, toEventSelector("Transfer(address,address,uint256)"));
  assert.equal(encodeEventTopics({ abi: parseAbi(["event Approval(address indexed a, address indexed b, uint256 v)"]), args: { a: ME } })[1], topicOf(ME));
});

test("each kind of approval event becomes a place to look", () => {
  assert.equal(readLog(approval(5, USDG, APP, 1n), ME)?.kind, "token");
  assert.deepEqual(readLog(log(5, NFT, [EVENT.approval, topicOf(ME), topicOf(APP), word(77)]), ME)?.item, "77");
  assert.equal(readLog(log(5, NFT, [EVENT.approvalForAll, topicOf(ME), topicOf(APP)], word(1)), ME)?.kind, "collection");
  const p = readLog(log(5, PERMIT2, [EVENT.permit2Approval, topicOf(ME), topicOf(USDG), topicOf(APP)], "0x"), ME);
  assert.deepEqual([p?.kind, p?.contract, p?.spender], ["permit2", USDG, APP]);
  // Somebody else's event, and a Permit2 event from a contract that is not Permit2.
  assert.equal(readLog(log(5, USDG, [EVENT.approval, topicOf(APP), topicOf(ME)], word(1)), ME), null);
  assert.equal(readLog(log(5, NFT, [EVENT.permit2Approval, topicOf(ME), topicOf(USDG), topicOf(APP)], "0x"), ME), null);
});

test("the newest event wins whatever the order of arrival, and one NFT has one spender", () => {
  const m = new Map();
  merge(m, [readLog(approval(9, USDG, APP, 0n, 3), ME), readLog(approval(9, USDG, APP, 5n, 1), ME), readLog(approval(2, USDG, APP, 5n), ME)]);
  assert.equal([...m.values()][0].logIndex, 3);
  const nft = (b: number, to: string) => readLog(log(b, NFT, [EVENT.approval, topicOf(ME), topicOf(to), word(1)]), ME)!;
  merge(m, [nft(5, APP), nft(8, ODD)]);
  assert.equal(m.get(keyOf(nft(1, APP))).spender, ODD);
  assert.equal(m.size, 2);
});

test("ranges join, and gaps are counted exactly", () => {
  let r: Range[] = [];
  r = addRange(r, [10, 19]);
  r = addRange(r, [30, 39]);
  assert.deepEqual(gaps(r, 0, 49), [[40, 49], [20, 29], [0, 9]]);
  r = addRange(r, [20, 29]);
  assert.deepEqual(r, [[10, 39]]);
  assert.deepEqual(nextWindow(r, 49, 4), [46, 49]);
  // One missing block in ten million is never rounded up to 100.
  assert.equal(percentRead([[0, 9_999_998]], 9_999_999), 99.9);
  assert.equal(percentRead([[0, 9]], 9), 100);
});

test("a full scan finds an approval of an unlisted token and matches the live value", async () => {
  const w = world({ logs: [approval(120_000, NFT, APP, 9n), approval(4, USDG, ODD, 5n)], allowance: { [`${NFT}:${APP}`]: 7n } });
  const s = await scan(newState(ME), deps(w), { full: true });
  assert.equal(s.phase, "done");
  const v = verdict(s);
  assert.deepEqual([v.kind, v.percent, v.open, v.unknown], ["complete", 100, 1, 0]);
  assert.deepEqual(s.live.get(`token:${NFT}:${APP}`), { state: "open", amount: "7", until: null, gate: null });
  assert.equal(s.live.get(`token:${USDG}:${ODD}`)?.state, "closed");
  // Every block was asked for, in windows the node accepts.
  assert.deepEqual(w.asked.any.reduce((r, x) => addRange(r, x), [] as Range[]), [[0, 300_000]]);
});

for (const how of ["busy", "down", "null", "html"] as const) {
  test(`a node that answers "${how}" to event reads never leads to "complete" or to a covered block`, async () => {
    const w = world({ fail: (m) => (m === "eth_getLogs" ? how : null) });
    const s = await scan(newState(ME), deps(w), { full: true });
    const v = verdict(s);
    assert.equal(v.kind, "incomplete");
    assert.equal(v.percent, 0);
    assert.equal(s.phase, "failed");
    assert.ok(s.problems.length > 0);
  });
  test(`a node that answers "${how}" to live reads leaves findings unknown, not closed`, async () => {
    const w = world({ logs: [approval(120_000, NFT, APP, 9n)], allowance: { [`${NFT}:${APP}`]: 9n }, fail: (m) => (m === "eth_call" ? how : null) });
    const s = await scan(newState(ME), deps(w), { full: true });
    const v = verdict(s);
    assert.equal(v.kind, "incomplete");
    assert.equal(v.unknown, 1);
    assert.equal(s.live.get(`token:${NFT}:${APP}`), undefined);
  });
}

test("one failed window in the middle stays a gap and the scan can go on from there", async () => {
  let broken = true;
  const w = world({ fail: (m, p) => (broken && m === "eth_getLogs" && !(p[0] as { address?: string }).address && Number((p[0] as { fromBlock: string }).fromBlock) <= 100_000 && Number((p[0] as { toBlock: string }).toBlock) >= 100_000 ? "down" : null) });
  const s = await scan(newState(ME), deps(w, { parallel: 1 }), { full: true });
  assert.equal(verdict(s).kind, "incomplete");
  assert.ok(verdict(s).missing.some(([a, b]) => a <= 100_000 && b >= 100_000));
  broken = false;
  const later = unpack(pack(s), ME);
  assert.equal(later.live.size, 0, "live values are not kept");
  await scan(later, deps(w), { full: true });
  assert.equal(verdict(later).kind, "complete");
});

test("the first visit reads the newest blocks and says it is incomplete", async () => {
  const w = world({ head: 5_000_000 });
  const s = await scan(newState(ME), deps(w));
  assert.equal(s.phase, "paused");
  assert.equal(verdict(s).kind, "incomplete");
  assert.deepEqual(s.any, [[5_000_000 - 45 * 30_000 + 1, 5_000_000]]);
});

test("a search the node gives up on is cut in halves", async () => {
  const w = world({ fail: (m, p) => (m === "eth_getLogs" && Number((p[0] as { toBlock: string }).toBlock) - Number((p[0] as { fromBlock: string }).fromBlock) > 9_000 ? "too many" : null), logs: [approval(120_000, NFT, APP, 9n)], allowance: { [`${NFT}:${APP}`]: 9n } });
  const s = await scan(newState(ME), deps(w), { full: true });
  assert.equal(verdict(s).kind, "complete");
  assert.equal(verdict(s).open, 1);
});

test("an answer to a different question is refused", async () => {
  const foreign = approval(50, USDG, APP, 1n);
  const node = new ChainNode({ history: ["https://a"], state: ["https://a"], sleep: async () => {}, fetcher: async () => Response.json({ jsonrpc: "2.0", id: 1, result: [foreign] }) });
  await assert.rejects(node.logs({ topics: [[EVENT.approval], topicOf(ME)] }, [60, 70]), Down);
  await assert.rejects(node.logs({ topics: [[EVENT.approval], topicOf(APP)] }, [40, 60]), Down);
  assert.equal((await node.logs({ topics: [[EVENT.approval], topicOf(ME)] }, [40, 60])).length, 1);
});

test("busy, too long and down are told apart", async () => {
  const answer = (error: object, status = 200) => new ChainNode({ history: ["https://a"], state: ["https://a"], sleep: async () => {}, patience: 0, fetcher: async () => Response.json({ error }, { status }) });
  await assert.rejects(answer({ code: 429, message: "Too Many Requests" }, 429).logs({ topics: [] }, [0, 1]), Busy);
  await assert.rejects(answer({ code: -32005, message: "too many results" }).logs({ topics: [] }, [0, 1]), TooMany);
  await assert.rejects(answer({ code: -32602, message: "Archive requests require a personal token" }).logs({ topics: [] }, [0, 1]), Down);
});

test("a node that hides old events is found out before the scan starts", async () => {
  const known = { address: USDG, topics: [EVENT.approval, topicOf(APP)], block: 90_000, tx: word(90_000) };
  const hides = await scan(newState(ME), deps(world(), { known }), { full: true });
  assert.equal(hides.phase, "failed");
  assert.equal(verdict(hides).percent, 0);
  assert.equal(verdict(hides).kind, "incomplete");
  const honest = world({ logs: [log(90_000, USDG, [EVENT.approval, topicOf(APP), topicOf(ODD)], word(1))] });
  assert.equal(verdict(await scan(newState(ME), deps(honest, { known }), { full: true })).kind, "complete");
});

test("the index adds findings at once but covers no block", async () => {
  const w = world({ head: 200_000, logs: [approval(190_000, NFT, APP, 1n)], allowance: { [`${NFT}:${APP}`]: 1n, [`${NFT}:${ODD}`]: 3n } });
  const index = async (): Promise<IndexAnswer> => ({ state: "ok", logs: [approval(10, NFT, ODD, 3n)], ranges: [[0, 180_000]] });
  const early: number[] = [];
  const s = await scan(newState(ME), deps(w, { index, emit: (x) => x.phase === "lists" && early.push(verdict(x).open, verdict(x).percent) }));
  assert.equal(verdict(s).kind, "complete");
  assert.equal(verdict(s).open, 2);
  assert.ok(early.includes(1), "found before any block was searched");
  assert.equal(Math.max(...early), 1);
  assert.deepEqual(w.asked.any.reduce((r, x) => addRange(r, x), [] as Range[]), [[0, 200_000]]);
  const t = await scan(newState(ME), deps(world({ head: 5_000_000 }), { index: async () => ({ state: "failed" }) }));
  assert.equal(verdict(t).kind, "incomplete");
  assert.match(t.problems.join(), /index did not answer/);
});

test("a contract that refuses the question is reported as silent, not closed", async () => {
  const w = world({ logs: [approval(100, ODD, APP, 9n)] });
  const s = await scan(newState(ME), deps(w), { full: true });
  assert.equal(verdict(s).silent, 1);
  assert.equal(verdict(s).open, 0);
});

test("kept progress of another wallet, or damaged progress, is ignored", () => {
  const s = newState(ME);
  s.any = [[0, 100]];
  assert.deepEqual(unpack(pack(s), APP).any, []);
  assert.deepEqual(unpack(pack(s).replace("[0,100]", "[0,\"x\"]"), ME).any, []);
  assert.deepEqual(unpack(pack(s), ME).any, [[0, 100]]);
});

test("names from contracts lose control and direction characters", () => {
  assert.equal(cleanText("US\u202eDG\u0000\n"), "USDG");
  assert.equal(cleanText("x".repeat(90)).length, 24);
});
test("a refusal the browser cannot read is waited out when the node has answered before", async () => {
  let n = 0;
  const node = new ChainNode({ history: ["https://a"], state: ["https://a"], sleep: async () => {}, fetcher: async () => {
    if (++n > 1 && n < 6) throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify({ result: "0x10" }));
  } });
  assert.equal(await node.head(), 16);
  assert.equal(await node.head(), 16);
  assert.equal(n, 6);
});
test("a right the token's own code gives to everybody is not listed as an approval", async () => {
  const w = world({ head: 100_000, allowance: { [`${WETH}:${PERMIT2}`]: 5n }, everybody: [`${USDG}:${PERMIT2}`] });
  const s = newState(ME);
  await scan(s, { node: new ChainNode({ history: ["a"], state: ["a"], fetcher: chain(w), sleep: async () => {} }), index: async () => ({ state: "off" }), emit: () => {} });
  assert.deepEqual([...s.grants.keys()], [`token:${WETH}:${PERMIT2}`]);
  assert.equal(verdict(s).open, 1);
  // Found without an event, so it is asked for again next time instead of being kept.
  assert.equal(unpack(pack(s), ME).grants.size, 0);
});
