import assert from "node:assert/strict";
import { test } from "node:test";
import { headline, unansweredOf } from "@/components/app/view";
import { USDG } from "@/config/chain";
import { confirm } from "./live";
import { APP, ME, NFT, approval, deps, nodeOf, world } from "./mock-chain";
import { newState, pack, scan, standing, unpack, verdict, type IndexAnswer } from "./scan";
import type { Grant } from "./types";

const BAD = "0x6666666666666666666666666666666666666666";
const claims = async (): Promise<IndexAnswer> => ({ state: "ok", logs: [], ranges: [[0, 290_000]] });
/** An index that hides the approval of USDG. */
const chain = () => world({ logs: [approval(100, USDG, APP, 5n)], allowance: { [`${USDG}:${APP}`]: 5n } });

test("whatever the index claims, only blocks read from the chain count, also in what is stored", async () => {
  const seen: number[] = [];
  const s = newState(ME);
  await scan(s, deps(chain(), { index: claims, emit: (x) => x.phase !== "walk" && x.phase !== "done" && seen.push(verdict(x).percent, unpack(pack(x), ME).any.length) }));
  assert.ok(seen.length > 0);
  assert.ok(seen.every((n) => n === 0), seen.join());
});
test("continuing a scan does not take the index at its word either", async () => {
  const w = world({ logs: [approval(100, NFT, APP, 5n)], allowance: { [`${NFT}:${APP}`]: 5n } });
  const s = await scan(newState(ME), deps(w, { index: async () => ({ state: "ok", logs: [], ranges: [[0, 290_000]] }) }), { full: true, skipLists: true });
  assert.equal(verdict(s).kind, "complete");
  assert.equal(verdict(s).open, 1, "the approval the index hid is found");
  assert.equal(s.index.state, "wrong");
});
test("progress stored by the first version keeps its findings and loses its ranges", () => {
  const s = newState(ME);
  s.any = [[0, 100]];
  const old = JSON.parse(pack(s));
  const g = { kind: "token", contract: NFT, spender: APP, item: null, block: 9, logIndex: 0, tx: null };
  const back = unpack(JSON.stringify({ ...old, v: 1, indexed: undefined, permit2: [[0, 100]], grants: [g] }), ME);
  assert.deepEqual([back.any, back.permit2, back.grants.size], [[], [], 1]);
});
test("a closed answer from an earlier visit does not hide a renewed approval", async () => {
  const w = world({ logs: [approval(100, NFT, APP, 5n)] });
  const s = await scan(newState(ME), deps(w), { full: true });
  assert.equal(verdict(s).open, 0);
  assert.equal(verdict(s).kind, "complete");
  w.logs.push(approval(300_500, NFT, APP, 7n));
  w.allowance[`${NFT}:${APP}`] = 7n;
  w.head = 301_000;
  w.fail = (m) => (m === "eth_call" ? "down" : null);
  await scan(s, deps(w), { full: true });
  assert.equal(standing(s, `token:${NFT}:${APP}`).state, "unknown");
  assert.equal(verdict(s).kind, "incomplete");
  w.fail = undefined;
  await scan(s, deps(w), { full: true });
  assert.deepEqual([verdict(s).kind, verdict(s).open], ["complete", 1]);
});
test("answers from a node that lags behind stay unknown", async () => {
  const w = world({ logs: [approval(299_990, NFT, APP, 5n)], lag: 500 });
  const s = await scan(newState(ME), deps(w), { full: true });
  assert.equal(verdict(s).kind, "incomplete");
  assert.equal(verdict(s).unknown, 1);
  w.lag = 0;
  await scan(s, deps(w), { full: true });
  assert.equal(verdict(s).kind, "complete");
});
test("an answer that does not name its block does not count", async () => {
  const w = world({ logs: [approval(100, NFT, APP, 5n)], nameless: true });
  const s = await scan(newState(ME), deps(w), { full: true });
  assert.deepEqual([verdict(s).kind, verdict(s).unknown], ["incomplete", 1]);
});
test("an index at its limit is named as the reason for the slow way", async () => {
  const s = await scan(newState(ME), deps(world(), { index: async () => ({ state: "limit" }) }), { full: true });
  assert.match(s.problems.join(), /reached its limit/);
  assert.equal(verdict(s).kind, "complete");
});

const grant = (contract: string, i: number): Grant => ({ kind: "token", contract, spender: `0x7${i.toString(16).padStart(39, "0")}`, item: null, block: 1, logIndex: i, tx: null });
test("a contract that chokes the node is set aside after three tries and named as silent", async () => {
  let asked = 0;
  const w = world({ nasty: { [BAD]: "hang" }, allowance: { [`${NFT}:${grant(NFT, 1).spender}`]: 5n }, heard: (c) => c.includes(BAD) && asked++ });
  const node = nodeOf(w, 0);
  const live = await confirm(node, ME, [...Array.from({ length: 64 }, (_, i) => grant(BAD, i)), grant(NFT, 1)], 0);
  assert.deepEqual([...new Set(live.slice(0, 64).map((l) => l.state))].sort(), ["silent", "unknown"]);
  assert.equal(live.filter((l) => l.state === "unknown").length, 2);
  assert.equal(live[64].state, "open");
  assert.ok(asked <= 20, `asked ${asked} times`);
  asked = 0;
  const again = await confirm(node, ME, [grant(BAD, 99), grant(NFT, 1)], 0);
  assert.equal(asked, 0);
  assert.deepEqual(again.map((l) => l.state), ["silent", "open"]);
});
test("an outage of the node marks nobody", async () => {
  let down = true;
  const w = world({ allowance: { [`${NFT}:${grant(NFT, 1).spender}`]: 5n } });
  w.fail = (m) => (down && m === "eth_call" ? "down" : null);
  const node = nodeOf(w, 0);
  for (let i = 0; i < 5; i++) await assert.rejects(confirm(node, ME, [grant(NFT, 1)], 0));
  down = false;
  assert.equal((await confirm(node, ME, [grant(NFT, 1)], 0))[0].state, "open");
});
for (const [kind, n] of [["bomb", 1], ["bomb", 5], ["burn", 1], ["burn", 5], ["hang", 1], ["hang", 5]] as const)
  test(`a scan ends although ${n} approvals of a contract that answers with "${kind}" are in the history, and names them`, async () => {
    const logs = [approval(50, NFT, APP, 5n), ...Array.from({ length: n }, (_, i) => approval(100 + i, BAD, grant(BAD, i).spender, 1n))];
    const s = await scan(newState(ME), deps(world({ logs, nasty: { [BAD]: kind }, allowance: { [`${NFT}:${APP}`]: 5n } })), { full: true });
    const v = verdict(s);
    assert.deepEqual([v.kind, v.open, v.unknown, v.silent, v.mute], ["complete", 1, 0, n, 1]);
    assert.match(headline(s).title, new RegExp(`${n} more got no answer from 1 contract and may still be open`));
    assert.equal(unansweredOf(s, {}).length, n);
  });
