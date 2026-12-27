import assert from "node:assert/strict";
import { test } from "node:test";
import { PERMIT2, USDG } from "@/config/chain";
import { calmFirst, fitForGroup, inTurn, outcome, tally, type Answer, type Step } from "./queue";
import type { Call } from "./revoke";

class No extends Error {}
class Stop extends Error {}
const sort = (e: unknown) => (e instanceof No ? "refused" : e instanceof Stop ? "stop" : "other");
const call = (to: string): Call => ({ to, data: "0x", closes: [to] });
const calls = ["a", "b", "c", "d"].map(call);
/** Runs the queue with one outcome per call. */
async function run(what: Record<string, "refuse" | "stop" | "lost" | "open" | "silent" | "failed" | "no receipt">, up = true) {
  const steps: Step[] = [];
  const sent: string[] = [];
  const end = await inTurn(calls, () => false, {
    send: async (c) => {
      if (what[c.to] === "refuse") throw new No("Its contract refuses the call.");
      if (what[c.to] === "stop") throw new Stop("You declined it in your wallet.");
      if (what[c.to] === "lost") throw new Error("The chain could not be reached.");
      sent.push(c.to);
      return c.to;
    },
    receipt: async (tx) => (what[tx] === "no receipt" ? null : { ok: what[tx] !== "failed" }),
    ask: async ([k]): Promise<Answer> => (what[k] === "open" || what[k] === "failed" ? "still open" : what[k] === "silent" ? "no answer" : "closed"),
    mark: (i, s) => void (steps[i] = s), sort, alive: async () => up,
  });
  return { end, sent, steps, states: calls.map((_, i) => steps[i]?.state ?? "waiting") };
}

test("a contract that refuses, lies or fails does not hold up the ones after it", async () => {
  for (const bad of ["refuse", "open", "silent", "failed"] as const) {
    const r = await run({ a: bad });
    assert.equal(r.end, null, bad);
    assert.deepEqual(r.states.slice(1), ["closed", "closed", "closed"], bad);
  }
  assert.equal(tally((await run({ a: "refuse", b: "refuse" })).steps), "2 closed, 2 refused by its contract");
});
test("a no from the visitor ends the queue, and so does an unknown outcome", async () => {
  assert.deepEqual((await run({ b: "stop" })).sent, ["a"]);
  const r = await run({ b: "no receipt" });
  assert.deepEqual(r.states, ["closed", "unknown", "waiting", "waiting"]);
  assert.match(r.end!, /not known/);
});
test("contracts that choke the node are passed over, a chain out of reach ends the queue", async () => {
  assert.deepEqual((await run({ a: "lost", b: "lost", c: "lost" })).sent, ["d"]);
  assert.deepEqual((await run({ b: "lost" }, false)).sent, ["a"]);
});
test("a good receipt with a right that is still open is never called closed", async () => {
  assert.equal((await outcome(calls[0], "a", true, { ask: async () => "still open" })).state, "still open");
  assert.match((await outcome(calls[0], undefined, true, { ask: async () => "still open" })).note!, /probably not sent/);
  assert.equal((await outcome(calls[0], "a", true, { ask: async () => { throw new Error("offline"); } })).state, "unknown");
});
test("a refusing call is left out of the group and named", async () => {
  const steps: Step[] = [];
  const r = await fitForGroup(calls, () => false, async (c) => { if (c.to === "b") throw new No("Its contract refuses the call."); }, { mark: (i, s) => void (steps[i] = s), sort, alive: async () => true });
  assert.deepEqual(r, { fit: [0, 2, 3], stop: null });
  assert.equal(steps[1].state, "refused");
  const poor = await fitForGroup(calls, () => false, async () => { throw new Stop("Not enough ETH."); }, { mark: () => {}, sort, alive: async () => true });
  assert.deepEqual(poor, { fit: [], stop: "Not enough ETH." });
});
test("known contracts go first", () => {
  assert.deepEqual(calmFirst([call("0xbad"), call(USDG), call(PERMIT2)]).map((c) => c.to), [USDG, PERMIT2, "0xbad"]);
});

test("a transaction that nobody can find is not said to have gone through", async () => {
  const open = { ask: async (): Promise<Answer> => "still open" };
  const lost = await outcome(calls[0], "0xghost", true, open, false);
  assert.match(lost.note!, /no such transaction was found/);
  assert.equal(lost.tx, undefined, "no link to something that does not exist");
  assert.match((await outcome(calls[0], "0xreal", true, open)).note!, /went through/);
});
