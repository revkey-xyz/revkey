import assert from "node:assert/strict";
import { test } from "node:test";
import { shared } from "./shared";

test("many callers at once cause one reading, and the next one comes only after the period", async () => {
  let reads = 0;
  let clock = 0;
  const get = shared(1_000, async () => (await new Promise((r) => setTimeout(r, 5)), ++reads), () => clock);
  assert.deepEqual(new Set(await Promise.all(Array.from({ length: 200 }, get))), new Set([1]));
  clock = 1_000;
  assert.equal(await get(), 1);
  clock = 1_001;
  assert.deepEqual(new Set(await Promise.all(Array.from({ length: 200 }, get))), new Set([2]));
  assert.equal(reads, 2);
});

test("a failed reading is not kept and does not block the next one", async () => {
  let reads = 0;
  const get = shared(1_000, async () => {
    if (++reads === 1) throw new Error("no");
    return reads;
  });
  await assert.rejects(get());
  assert.equal(await get(), 2);
});
