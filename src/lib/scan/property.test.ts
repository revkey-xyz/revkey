import assert from "node:assert/strict";
import { test } from "node:test";
import { headline, unansweredOf } from "@/components/app/view";
import { EVENT, PERMIT2, USDG } from "@/config/chain";
import { topicOf } from "./events";
import { ME, approval, deps, log, nodeOf, word, world } from "./mock-chain";
import { Stopped } from "./node";
import { newState, pack, scan, standing, unpack, verdict, type IndexAnswer, type ScanState } from "./scan";
import type { RawLog } from "./types";

/* Random visits: scans, stops, reloads, failures, new and renewed approvals, honest and lying indexes, lagging nodes. */

/** A small generator with a seed, so that a failing run can be repeated. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

async function life(seed: number) {
  const r = random(seed);
  const pick = <T,>(list: T[]) => list[Math.floor(r() * list.length)];
  const upTo = (n: number) => Math.floor(r() * n);
  const w = world({ head: 100_000 + upTo(200_000), nasty: {} });
  const tokens = [USDG, ...Array.from({ length: 5 }, (_, i) => `0x8${i.toString(16).padStart(39, "0")}`)];
  const hostile = tokens.slice(4);
  for (const t of hostile) if (r() < 0.6) w.nasty![t] = pick(["burn", "bomb", "hang", "thief"]);
  const spenders = Array.from({ length: 4 }, (_, i) => `0x7${i.toString(16).padStart(39, "0")}`);
  /** Keys of approvals that are open now, with the block they were last set in. */
  const truth = new Map<string, number>();
  let n = 0;
  const steps: { block: number; key: string; amount: bigint }[] = [];
  w.past = (block) => Object.fromEntries(steps.filter((x) => x.block <= block).map((x) => [x.key, x.amount]));
  const set = (block: number) => {
    const [t, s] = [pick(tokens), pick(spenders)];
    const amount = r() < 0.4 ? 0n : BigInt(1 + upTo(1_000));
    const inside = r() < 0.25;
    w.logs.push(inside ? log(block, PERMIT2, [EVENT.permit2Approval, topicOf(ME), topicOf(t), topicOf(s)], word(amount), n++) : approval(block, t, s, amount, n++));
    steps.push({ block, key: `${inside ? "p2:" : ""}${t}:${s}`, amount });
    const key = `${inside ? "permit2" : "token"}:${t}:${s}`;
    if (amount) truth.set(key, block);
    else truth.delete(key);
  };
  for (const b of Array.from({ length: 3 + upTo(12) }, () => 1 + upTo(w.head - 1)).sort((a, b) => a - b)) set(b);

  const index = async (_o: string, head: number): Promise<IndexAnswer> => {
    const kind = pick(["off", "failed", "limit", "honest", "holes", "empty", "made up"]);
    if (kind === "off" || kind === "failed" || kind === "limit") return { state: kind };
    const logs: RawLog[] = kind === "empty" ? [] : w.logs.filter(() => kind === "honest" || r() < 0.5);
    if (kind === "made up") logs.push(approval(upTo(head), pick(tokens), pick(spenders), 9n, 9_999), approval(head + 5_000, pick(tokens), pick(spenders), 0n, 9_998));
    return { state: "ok", logs, ranges: [[0, r() < 0.5 ? head : upTo(head)]] };
  };

  let s: ScanState = newState(ME);
  let complete = 0;
  const check = (x: ScanState) => {
    if (verdict(x).kind !== "complete") return;
    complete++;
    for (const [key, block] of truth) {
      if (block > x.head) continue;
      const state = standing(x, key).state;
      // A contract that never answers may leave its approvals open. Then the page has to name them, in the title and in the list.
      if (state === "silent" && w.nasty![key.split(":")[1]]) {
        assert.match(headline(x).title, /got no answer from \d+ contracts? and may still be open/, `seed ${seed}`);
        assert.ok(unansweredOf(x, {}).some((l) => l.key === key), `seed ${seed}: ${key} is not listed`);
      } else assert.equal(state, "open", `seed ${seed}: ${key} is open since block ${block}, yet the scan up to ${x.head} calls itself complete`);
    }
  };
  for (let visit = 0; visit < 7; visit++) {
    const trouble = r();
    const breakAt = upTo(r() < 0.5 ? 2 : 40);
    let reads = 0;
    w.nameless = visit !== 6 && r() < 0.1;
    const last = visit === 6;
    w.lag = !last && r() < 0.15 ? 1 + upTo(30_000) : 0;
    const only = pick(["eth_call", "eth_getLogs", ""]);
    w.fail = (method) => (!last && trouble < 0.45 && (!only || method === only) && ++reads > breakAt ? pick(["down", "null", "html"]) : null);
    const node = nodeOf(w, 0);
    const read = node.read.bind(node);
    let left = !last && trouble > 0.7 ? upTo(40) : Infinity;
    node.read = (async (...a: Parameters<typeof read>) => {
      if (left-- <= 0) throw new Stopped("Stopped.");
      return read(...a);
    }) as typeof node.read;
    const full = last || r() < 0.6;
    await scan(s, deps(w, { node, index, emit: check, noPairs: true, parallel: 1 + upTo(3) }), { full, skipLists: !last && r() < 0.4 });
    check(s);
    if (last) assert.equal(verdict(s).kind, "complete", `seed ${seed}: an undisturbed scan must finish: ${s.problems.join()}`);
    if (r() < 0.4) s = unpack(pack(s), ME);
    // Time passes, and approvals are given, changed or ended.
    if (r() < 0.6 && !last) {
      const from = w.head + 3;
      w.head += 10 + upTo(60_000);
      for (const b of Array.from({ length: 1 + upTo(3) }, () => from + upTo(w.head - from)).sort((a, b) => a - b)) set(b);
    }
  }
  return complete;
}

test("no sequence of events ever leads to 'complete' while an open approval is missing", async () => {
  let complete = 0;
  for (let seed = 1; seed <= 400; seed++) complete += await life(seed);
  assert.ok(complete >= 400, "the claim was really put to the test");
});
