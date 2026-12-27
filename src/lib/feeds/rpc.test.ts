import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { isBusyBody, MAX_ATTEMPTS, rpc, RpcError } from "./rpc";

const real = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout };
let hits: string[] = [];
const answer = (body: unknown, status = 200) => {
  globalThis.fetch = (async (url: string) => {
    hits.push(String(url));
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
};
beforeEach(() => {
  hits = [];
  // The waits between attempts are not what is tested here.
  globalThis.setTimeout = ((f: () => void, ms: number) => real.setTimeout(f, ms >= 9_000 ? ms : 0)) as typeof setTimeout;
});
afterEach(() => void Object.assign(globalThis, real));

const REVERTS = [
  { code: 3, message: "execution reverted: rate limit" },
  { code: -32000, message: "execution reverted: too many requests" },
  { code: -32015, message: "rate limit", data: "0x08c379a0" },
  { code: 429, message: "Execution reverted: too many requests" },
];

test("a revert is never a busy answer, whatever a contract writes in it", () => {
  for (const error of REVERTS) assert.equal(isBusyBody({ error }), false, JSON.stringify(error));
});
test("a real rate limit still is", () => {
  for (const error of [{ code: 429, message: "slow down" }, { code: -32005, message: "rate limit reached" }, { code: -32000, message: "Too Many Requests", data: { see: "https://example.org" } }]) assert.equal(isBusyBody({ error }), true);
  assert.equal(isBusyBody({ result: "0x" }), false);
  assert.equal(isBusyBody([{ error: { code: 429 } }]), false);
});
test("a contract that reverts with the words of a rate limit is asked once", async () => {
  answer({ error: REVERTS[0] });
  await assert.rejects(rpc("eth_call", []), (e) => e instanceof RpcError && e.revert);
  assert.equal(hits.length, 1);
});
test("one request never makes more than the capped number of upstream calls, over every endpoint together", async () => {
  for (const go of [() => rpc("eth_call", [])]) {
    hits = [];
    answer({ error: { code: 429, message: "busy" } });
    await assert.rejects(go());
    assert.ok(hits.length <= MAX_ATTEMPTS && MAX_ATTEMPTS <= 6, `${hits.length} calls`);
    assert.equal(new Set(hits).size, 2, "every endpoint still gets its turn");
  }
});
test("old events are only asked of nodes that keep them, and a long answer is told apart from a refusal", async () => {
  answer({ error: { code: -32000, message: "log query timed out" } });
  await assert.rejects(rpc("eth_getLogs", []), (e) => e instanceof RpcError && e.message === "too many results");
  assert.ok(hits.every((h) => !h.includes("publicnode")));
});
