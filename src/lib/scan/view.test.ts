import assert from "node:assert/strict";
import { test } from "node:test";
import { LOOKUPS, headline, nextLookups, nextSenders, rowsOf, signedBy, unansweredOf, untilText } from "@/components/app/view";
import { PERMIT2, USDG } from "@/config/chain";
import { APP, ME, NOW, approval, deps, world } from "./mock-chain";
import { newState, pack, scan, unpack, verdict } from "./scan";
import type { Grant } from "./types";

const BAD = "0x6666666666666666666666666666666666666666";

test("an unfinished scan says how much was read and never sounds like a clean result", async () => {
  const h = headline(await scan(newState(ME), deps(world({ head: 50_000_000 }))));
  assert.match(h.title, /^Incomplete/);
  assert.match(h.read, /first block to last: Permit2/);
  assert.match(h.read, /% of all blocks/);
  assert.match(h.left, /Not read yet: older approvals of other contracts, about \d/);
  assert.doesNotMatch(`${h.title} ${h.read} ${h.left}`, /\b0 (open|approvals)/);
});
test("before the first answer nothing is said to be searched", () => {
  const h = headline(newState(ME));
  assert.match(h.title, /^Incomplete/);
  assert.doesNotMatch(`${h.title} ${h.read} ${h.left}`, /were searched|nothing found/);
});
test("a whole scan with a mute contract does not say that nothing was found", async () => {
  const s = await scan(newState(ME), deps(world({ logs: [approval(9, BAD, APP, 1n)], nasty: { [BAD]: "burn" } })), { full: true });
  const h = headline(s);
  assert.match(h.title, /None confirmed open, but 1 approval got no answer from 1 contract and may still be open/);
  assert.equal(unansweredOf(s, {}).length, 1);
});
test("lines of unknown tokens come after the ones only the owner can have made", async () => {
  const logs = [approval(5, USDG, APP, 1n)];
  const allowance: Record<string, bigint> = { [`${USDG}:${APP}`]: 1n, [`${USDG}:${PERMIT2}`]: 2n };
  for (let i = 1; i < 90; i++) {
    const spender = `0x7${i.toString(16).padStart(39, "0")}`;
    logs.push(approval(100 + i, BAD, spender, 1n));
    allowance[`${BAD}:${spender}`] = (1n << 256n) - 1n;
  }
  const rows = rowsOf(await scan(newState(ME), deps(world({ logs, allowance })), { full: true }), {}, {});
  assert.equal(rows.length, 91);
  assert.deepEqual(rows.slice(0, 2).map((r) => r.grant.contract), [USDG, USDG]);
});
test("an end date thousands of years away is called no end date", () => {
  assert.equal(untilText(281_474_976_710_655), "no end date");
  assert.equal(untilText(1_800_000_000), "until 2027-01-15");
});
test("one contract cannot use up the lookups of the others", () => {
  const g = (contract: string, i: number): Grant => ({ kind: "token", contract, spender: `0x7${i.toString(16).padStart(39, "0")}`, item: null, block: 1, logIndex: i, tx: null });
  const spam = Array.from({ length: 5_000 }, (_, i) => g(BAD, i));
  const real = Array.from({ length: 20 }, (_, i) => g(`0x8${i.toString(16).padStart(39, "0")}`, 9_000 + i));
  const had = new Set<string>();
  const spent = new Map<string, number>();
  const first = nextLookups([...spam, ...real, g(USDG, 9_999)], (x) => x.spender, had, spent);
  assert.equal(first.length, LOOKUPS.each + 21);
  assert.ok([...real, g(USDG, 9_999)].every((x) => first.includes(x.spender)));
  first.forEach((a) => had.add(a));
  assert.deepEqual(nextLookups([...spam, ...real], (x) => x.spender, had, spent), []);
});
test("a node that is hours behind never leads to a finished search", async () => {
  const at = (hours: number) => () => (NOW + hours * 3_600) * 1_000;
  const late = await scan(newState(ME), deps(world(), { clock: at(6) }), { full: true });
  assert.equal(verdict(late).kind, "incomplete");
  assert.match(headline(late).title, /^Incomplete/);
  assert.match(headline(late).left, /newest block this node knows is 6\.0 hours old/);
  const fresh = await scan(newState(ME), deps(world(), { clock: at(0) }), { full: true });
  assert.equal(verdict(fresh).kind, "complete");
});
test("what the wallet signed itself comes before a flood from others, and nothing is hidden", async () => {
  const real = "0x7777777777777777777777777777777777777777";
  const logs = [approval(3, real, APP, 1n)];
  const allowance: Record<string, bigint> = { [`${real}:${APP}`]: (1n << 256n) - 1n };
  for (let i = 1; i <= 250; i++) {
    const fake = `0x6${i.toString(16).padStart(39, "0")}`;
    logs.push(approval(100 + i, fake, APP, 1n));
    allowance[`${fake}:${APP}`] = (1n << 256n) - 1n;
  }
  const s = await scan(newState(ME), deps(world({ logs, allowance })), { full: true });
  const mine = [...s.grants.values()].find((g) => g.contract === real)!.tx!;
  const others = Object.fromEntries([...s.grants.values()].filter((g) => g.contract !== real && g.tx).map((g) => [g.tx!, false]));
  const place = (signed: Record<string, boolean>) => rowsOf(s, {}, {}, signed).filter((r) => !r.builtIn && r.grant.contract !== USDG).findIndex((r) => r.grant.contract === real);
  assert.ok(place({}) > 100, "buried as long as nobody looked at the senders");
  assert.equal(place({ ...others, [mine]: true }), 0);
  assert.equal(place(others), 0, "not read yet stands above what others sent");
  assert.equal(rowsOf(s, {}, {}, { ...others, [mine]: true }).length, rowsOf(s, {}, {}).length);
  assert.ok(nextSenders([...s.grants.values()], new Set()).slice(0, 4).includes(mine), "the oldest does not wait for the flood");
});
test("a spender that uses an approval does not push it down, although the token writes the event again", async () => {
  const real = "0x7777777777777777777777777777777777777777";
  const logs = [approval(3, real, APP, 9n), approval(500, real, APP, 8n), approval(900, real, APP, 7n)];
  const allowance: Record<string, bigint> = { [`${real}:${APP}`]: 7n };
  for (let i = 1; i <= 250; i++) {
    const fake = `0x6${i.toString(16).padStart(39, "0")}`;
    logs.push(approval(1_000 + i, fake, APP, 1n));
    allowance[`${fake}:${APP}`] = (1n << 256n) - 1n;
  }
  const s = await scan(newState(ME), deps(world({ logs, allowance })), { full: true });
  const g = [...s.grants.values()].find((x) => x.contract === real)!;
  assert.deepEqual([g.block, g.first?.block], [900, 3]);
  const others = Object.fromEntries(logs.map((l) => [l.transactionHash, false]));
  const place = (signed: Record<string, boolean>) => rowsOf(s, {}, {}, signed).filter((r) => r.grant.contract.startsWith("0x6") || r.grant.contract === real).findIndex((r) => r.grant.contract === real);
  assert.equal(place({ ...others, [g.first!.tx]: true }), 0, "first in front, although the thief sent the latest one");
  const { [g.first!.tx]: _, ...unread } = others;
  assert.equal(signedBy(g, unread), null, "one unread sender: no verdict");
  assert.equal(place(unread), 0, "and no demotion");
  assert.equal(signedBy(g, others), false);
  assert.ok(nextSenders([g], new Set()).includes(g.first!.tx));
  // The order in which blocks are read must not matter, nor a reload in between.
  const back = unpack(pack(s), ME).grants;
  assert.equal([...back.values()].find((x) => x.contract === real)!.first?.tx, g.first!.tx);
});
