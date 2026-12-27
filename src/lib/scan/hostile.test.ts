import assert from "node:assert/strict";
import { test } from "node:test";
import { confirm } from "./live";
import { headline } from "@/components/app/view";
import { EVENT, PERMIT2, USDG, WETH } from "@/config/chain";
import { PRICED } from "@/config/lists.generated";
import { topicOf } from "./events";
import { APP, ME, NFT, approval, chain, deps, log, word, world, nodeOf } from "./mock-chain";
import { ChainNode } from "./node";
import { gaps } from "./ranges";
import { daysSince, newState, pack, scan, secondsLeft, timeOf, unpack, verdict, type IndexAnswer } from "./scan";

/* Anybody can write events with a wallet's address in them, through a contract of their own. These tests take the attacker's side. */

/** A stock token from our list that is not read ahead here. */
const LISTED = PRICED.find((p) => p.address !== USDG && p.address !== WETH)!.address;
const BAD = "0x6666666666666666666666666666666666666666";
const maker = (i: number) => `0x9${(i + 1).toString(16).padStart(39, "0")}`;

for (const how of ["burn", "bomb", "hang"] as const) {
  test(`a contract that answers with "${how}" silences nobody but itself`, async () => {
    const w = world({ nasty: { [BAD]: how } });
    // Real approvals on both sides of the hostile ones.
    for (let i = 0; i < 40; i++) {
      w.logs.push(approval(200_000 + i * 2, maker(i), APP, 9n), approval(200_001 + i * 2, BAD, maker(i), 9n));
      w.allowance[`${maker(i)}:${APP}`] = 9n;
    }
    const s = await scan(newState(ME), deps(w), { full: true });
    const v = verdict(s);
    assert.equal(v.open, 40, "every real approval is still found open");
    // Its own approvals stay on the list, as not answered. They are never called closed.
    assert.equal(v.silent + v.unknown, 40);
    assert.match(headline(s).title, /and may still be open|^Incomplete/);
  });
}

test("a contract that has a real approval spent while it is asked changes no other answer", async () => {
  const w = world({ nasty: { [BAD]: "thief" }, allowance: { [`${maker(1)}:${APP}`]: 9n, [`p2:${maker(2)}:${APP}`]: 9n } });
  const g = (kind: "token" | "permit2", contract: string) => ({ kind, contract, spender: APP, item: null, block: 1, logIndex: 0, tx: null });
  const live = await confirm(nodeOf(w), ME, [g("token", BAD), g("token", maker(1)), g("permit2", maker(2))], 0);
  assert.deepEqual(live.map((l) => l.state), ["silent", "open", "open"]);
});

test("a known token's approval is asked before thousands of made-up ones", async () => {
  const w = world({ allowance: { [`${LISTED}:${APP}`]: 5n } });
  for (let i = 0; i < 3_000; i++) w.logs.push(approval(100 + i, BAD, maker(i), 1n));
  w.logs.push(approval(50, LISTED, APP, 5n));
  const s = newState(ME);
  let calls = 0;
  // The node stops answering soon after the first answers.
  w.fail = (m) => (m === "eth_call" && ++calls > 2 ? "down" : null);
  s.any = [[0, 0]];
  await scan(s, deps(w, { noPairs: true }), { full: true });
  assert.equal(s.live.get(`token:${LISTED}:${APP}`)?.state, "open");
  assert.equal(verdict(s).kind, "incomplete");
  assert.ok(verdict(s).unknown > 2_000, "what was not asked stays visible as unread");
});

test("hundreds of hostile contracts cost time, not findings", async () => {
  const w = world({ nasty: {} });
  for (let i = 0; i < 300; i++) {
    const bad = `0xbad${i.toString(16).padStart(37, "0")}`;
    w.nasty![bad] = "burn";
    w.logs.push(approval(200_000 + i * 2, bad, APP, 9n));
    if (i % 10 === 0) (w.logs.push(approval(200_001 + i * 2, maker(i), APP, 9n)), (w.allowance[`${maker(i)}:${APP}`] = 9n));
  }
  let calls = 0;
  w.fail = (m) => (m === "eth_call" && calls++, null);
  const s = await scan(newState(ME), deps(w), { full: true });
  assert.equal(verdict(s).open, 30);
  assert.equal(verdict(s).silent, 300);
  assert.ok(calls < 300 * 12, `${calls} calls`);
});

test("a block filled with events stays unread and does not end the search", async () => {
  const w = world({ crowded: [150_000], logs: [approval(20_000, NFT, APP, 9n)], allowance: { [`${NFT}:${APP}`]: 9n } });
  const s = await scan(newState(ME), deps(w), { full: true });
  assert.equal(verdict(s).open, 1, "the approval below that block is found");
  assert.equal(verdict(s).kind, "incomplete");
  assert.deepEqual(gaps(s.any, 0, s.head), [[150_000, 150_000]]);
  assert.match(s.problems.join(), /more events than the node will list/);
});

test("one range that fails is left as a gap while the others are read", async () => {
  const w = world({ head: 900_000, logs: [approval(20_000, NFT, APP, 9n)], allowance: { [`${NFT}:${APP}`]: 9n } });
  w.fail = (m, p) => {
    const f = p[0] as { address?: string; fromBlock: string; toBlock: string };
    return m === "eth_getLogs" && !f.address && Number(f.fromBlock) <= 500_000 && Number(f.toBlock) >= 500_000 ? "down" : null;
  };
  const s = await scan(newState(ME), deps(w, { parallel: 1 }), { full: true });
  assert.equal(verdict(s).open, 1);
  assert.equal(verdict(s).kind, "incomplete");
  assert.equal(gaps(s.any, 0, s.head).length, 1);
  assert.ok(s.problems.length > 0);
});

test("an NFT contract that names another spender than its event is not called closed", async () => {
  // ownerOf and getApproved are not in the made-up chain, so the answers are given here.
  const { confirm } = await import("./live");
  const { decodeFunctionData, encodeFunctionResult, parseAbi } = await import("viem");
  const multi = parseAbi(["function aggregate3((address target, bool allowFailure, bytes callData)[] calls) payable returns ((bool success, bytes returnData)[])"]);
  const node = new ChainNode({ history: ["a"], state: ["a"], sleep: async () => {}, fetcher: async (_u, init) => {
    const tx = JSON.parse(String(init.body)).params[0];
    const calls = decodeFunctionData({ abi: multi, data: tx.data }).args[0];
    const result = calls.map((c) => ({ success: true, returnData: c.callData.startsWith("0x6352211e") ? (`0x${topicOf(ME).slice(2)}` as const) : c.callData.startsWith("0x081812fc") ? (`0x${topicOf(BAD).slice(2)}` as const) : (`0x${"0".repeat(128)}` as const) }));
    return Response.json({ result: encodeFunctionResult({ abi: multi, functionName: "aggregate3", result }) });
  } });
  const [live] = await confirm(node, ME, [{ kind: "item", contract: NFT, spender: APP, item: "1", block: 1, logIndex: 0, tx: null }], 0);
  assert.equal(live.state, "silent");
  assert.match((live as { why: string }).why, new RegExp(BAD));
});

test("the approval of a token to Permit2 is found, also when no app holds a right any more", async () => {
  // The token is on no list, and its approval event is old and has not been read.
  const permit = log(100, PERMIT2, [EVENT.permit2Approval, topicOf(ME), topicOf(NFT), topicOf(APP)], word(1));
  const w = world({ head: 5_000_000, logs: [permit], allowance: { [`${NFT}:${PERMIT2}`]: 7n } });
  const s = await scan(newState(ME), deps(w));
  assert.deepEqual(s.live.get(`token:${NFT}:${PERMIT2}`), { state: "open", amount: "7", until: null, gate: null });
});

test("a gate that gives no answer is shown as unanswered, and a closed one is not shown", async () => {
  const permit = (t: string, i: number) => log(100, PERMIT2, [EVENT.permit2Approval, topicOf(ME), topicOf(t), topicOf(APP)], word(1), i);
  const w = world({ logs: [permit(BAD, 0), permit(WETH, 1)], nasty: { [BAD]: "burn" } });
  const s = await scan(newState(ME), deps(w));
  assert.equal(s.live.get(`token:${BAD}:${PERMIT2}`)?.state, "silent");
  assert.equal(s.grants.has(`token:${WETH}:${PERMIT2}`), false);
});

test("an index that leaves out an approval is found out", async () => {
  const logs = [approval(100, USDG, APP, 5n), approval(200, NFT, APP, 5n)];
  const w = world({ logs, allowance: { [`${USDG}:${APP}`]: 5n, [`${NFT}:${APP}`]: 5n } });
  const index = async (): Promise<IndexAnswer> => ({ state: "ok", logs: [], ranges: [[0, 290_000]] });
  const s = await scan(newState(ME), deps(w, { index }), { full: true });
  assert.equal(s.index.state, "wrong");
  assert.equal(verdict(s).open, 2, "the other missing one is found on the chain");
  assert.equal(verdict(s).kind, "complete");
});

test("dates follow the chain's own clock, not one average", async () => {
  // Slow blocks first, fast ones later, as on the real chain.
  const start = 1_800_000_000 - 100 * 86_400;
  const times = (b: number) => Math.round(b <= 6_000_000 ? start + b * 1.2 : start + 7_200_000 + (b - 6_000_000) * 0.24);
  const w = world({ head: 12_000_000, times });
  const s = await scan(newState(ME), deps(w));
  for (const b of [1, 40_000, 5_999_000, 9_000_000, 11_999_000]) assert.ok(Math.abs(timeOf(s, b)! - times(b)) < 0.1 * 86_400, `block ${b}`);
  assert.equal(daysSince(s, null), null);
  assert.equal(daysSince(newState(ME), 5), null, "no date without a clock");
});

test("the time left is not guessed from a few fast windows", () => {
  const s = newState(ME);
  s.head = 30_000 * 1_000 - 1;
  s.pace = { windows: 45, ms: 45 * 100 };
  assert.ok(secondsLeft(s)! >= 400);
  s.pace = { windows: 45, ms: 45 * 2_000 };
  assert.equal(secondsLeft(s), 2_000);
  assert.equal(unpack(pack(s), ME).any.length, 0);
});

test("a node that turns requests away is asked at a slower pace, not hammered", async () => {
  const w = world({ head: 3_000_000 });
  let turned = 0;
  let asked = 0;
  let now = 0;
  const real = Date.now;
  Date.now = () => now;
  let bucket = 10;
  let last = 0;
  w.fail = (m) => {
    if (m !== "eth_getLogs") return null;
    asked++;
    bucket = Math.min(10, bucket + (now - last) / 250);
    last = now;
    if (bucket < 1) return (turned++, "busy");
    bucket--;
    return null;
  };
  try {
    const node = new ChainNode({ history: ["a"], state: ["a"], fetcher: chain(w), sleep: async (ms) => void (now += ms) });
    const s = await scan(newState(ME), deps(w, { node, parallel: 1 }), { full: true });
    assert.equal(verdict(s).kind, "complete");
  } finally {
    Date.now = real;
  }
  assert.ok(turned / asked < 0.2, `${turned} of ${asked} requests were turned away`);
});
