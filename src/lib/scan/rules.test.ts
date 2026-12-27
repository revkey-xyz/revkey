import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeFunctionData } from "viem";
import { EVENT, PERMIT2, USDG } from "@/config/chain";
import { codeKind, publishedSource } from "./facts";
import { addTransfers, isDeadEnd, lookAlikes, olderNote, sharedEnds, spelling, type Contact } from "./recipient";
import { EXPECTED, REVOKE_ABI, decodeCall, revokeCalls } from "./revoke";
import { isNoLimit, judge, withinReach, LEVEL_NAME } from "./risk";
import { transferOf } from "./history";
import type { ContractFacts, Grant, Live, SpenderFacts } from "./types";

const APP = "0x2222222222222222222222222222222222222222";
const ME = "0x1111111111111111111111111111111111111111";
const open = (amount: string | null, gate: string | null = null): Live => ({ state: "open", amount, until: null, gate });
const facts = (o: Partial<ContractFacts> = {}): ContractFacts => ({ symbol: "T", decimals: 6, balance: "0", supply: "1000000000000", usd: 1, ...o });
const known: SpenderFacts = { code: "contract", source: true, sourceName: "Router", born: null };
const base = { grant: { kind: "token" as const }, setDaysAgo: null, bornDaysAgo: null };

test("a plain wallet as spender is high risk on its own", () => {
  const j = judge({ ...base, live: open("5"), facts: facts(), spender: { ...known, code: "wallet", source: null } });
  assert.equal(j.level, "high");
  assert.equal(judge({ ...base, live: open("5"), facts: facts(), spender: { ...known, code: "delegated" } }).level, "high");
});

test("no limit means 2^128 or the whole supply", () => {
  assert.equal(isNoLimit(((1n << 256n) - 1n).toString(), null), true);
  assert.equal(isNoLimit(((1n << 160n) - 1n).toString(), null), true);
  assert.equal(isNoLimit("1000000000000", "1000000000000"), true);
  assert.equal(isNoLimit("999999999999", "1000000000000"), false);
  assert.equal(isNoLimit("5", "0"), false);
});

test("value within reach is the smallest of amount, balance and what Permit2 may pass on", () => {
  assert.equal(withinReach(open("500"), facts({ balance: "300" })), 300n);
  assert.equal(withinReach(open("500", "100"), facts({ balance: "300" })), 100n);
  assert.equal(withinReach(open("500"), facts({ balance: null })), null);
  const j = judge({ ...base, live: open("5000000000"), facts: facts({ balance: "2500000000" }), spender: known });
  assert.equal(j.reachUsd, 2500);
  assert.equal(j.level, "review");
  assert.equal(judge({ ...base, live: open(((1n << 256n) - 1n).toString()), facts: facts({ balance: "2500000000" }), spender: known }).level, "high");
});

test("what could not be read is said and never lowers a label", () => {
  const j = judge({ ...base, live: open("5"), facts: facts({ balance: "9", usd: null }), spender: { ...known, source: null } });
  assert.ok(j.reasons.some((r) => r.id === "source-unknown"));
  assert.ok(j.reasons.some((r) => r.id === "value-unpriced"));
  assert.equal(j.reachUsd, null);
});

test("without the spender or the token there is no label, unless it is high already", () => {
  const limitless = open(((1n << 256n) - 1n).toString());
  assert.equal(judge({ ...base, live: open("5"), facts: facts() }).level, "unrated");
  assert.equal(judge({ ...base, live: limitless, facts: facts(), spender: { ...known, code: null } }).level, "unrated");
  assert.equal(judge({ ...base, live: open("5"), spender: known }).level, "unrated");
  assert.equal(judge({ ...base, live: open("5"), spender: { ...known, code: "wallet" } }).level, "high");
  assert.equal(judge({ ...base, live: open("5"), facts: facts(), spender: { ...known, source: null } }).level, "review");
  assert.equal(judge({ ...base, live: open("5"), facts: facts(), spender: known }).level, "fewer");
});

test("no label calls an approval safe", () => {
  assert.ok(Object.values(LEVEL_NAME).every((n) => !/safe|clean|fine|good|\bok\b/i.test(n)));
});

const g = (o: Partial<Grant>): Grant => ({ kind: "token", contract: USDG, spender: APP, item: null, block: 1, logIndex: 0, tx: null, ...o });
test("every revoke call decodes to something that only removes rights", () => {
  const items = [
    { key: "a", grant: g({}) },
    { key: "b", grant: g({ kind: "collection" }) },
    { key: "c", grant: g({ kind: "item", item: "42" }) },
    { key: "d", grant: g({ kind: "permit2" }) },
    { key: "e", grant: g({ kind: "permit2", contract: ME }) },
  ];
  const calls = revokeCalls(items);
  assert.equal(calls.length, 4, "both Permit2 approvals share one call");
  assert.deepEqual(calls.flatMap((c) => c.closes).sort(), ["a", "b", "c", "d", "e"]);
  for (const c of calls) assert.equal(decodeCall(c, c.closes[0] === "c").onlyRemoves, true);
  assert.equal(calls[3].to, PERMIT2);
});
test("a call that grants something is recognised", () => {
  assert.equal(decodeCall({ to: USDG, data: encodeFunctionData({ abi: REVOKE_ABI, functionName: "approve", args: [APP, 1n] }) }).onlyRemoves, false);
  assert.equal(decodeCall({ to: USDG, data: encodeFunctionData({ abi: REVOKE_ABI, functionName: "setApprovalForAll", args: [APP, true] }) }).onlyRemoves, false);
  assert.equal(decodeCall({ to: USDG, data: encodeFunctionData({ abi: REVOKE_ABI, functionName: "approve", args: [APP, 0n] }) }, true).onlyRemoves, false);
});

const contact = (address: string, o: Partial<Contact> = {}): Contact => ({ address, sent: 1, received: 0, empty: 0, claimed: 0, last: 1, out: [], ...o });
test("look-alikes share both ends but are not the same address", () => {
  const real = "0xabcd00000000000000000000000000000000ef12";
  const fake = "0xabcd99999999999999999999999999999999ef12";
  assert.deepEqual(sharedEnds(real, fake), { head: 4, tail: 4 });
  assert.equal(lookAlikes(fake, [contact(real)]).length, 1);
  assert.equal(lookAlikes(real, [contact(real)]).length, 0);
  assert.equal(lookAlikes("0xabcd999999999999999999999999999999999999", [contact(real)]).length, 0, "only the start agrees");
  assert.equal(lookAlikes("0xABCD99999999999999999999999999999999EF12", [contact(real)]).length, 1, "capital letters do not hide it");
});

test("zero-amount transfers are kept apart from real ones", () => {
  const m = new Map<string, Contact>();
  const of = { token: USDG, tx: "0xaa" };
  addTransfers(m, ME, [{ ...of, from: ME, to: APP, amount: 0n, block: 3 }, { ...of, from: ME, to: APP, amount: 5n, block: 2 }, { ...of, from: APP, to: ME, amount: 1n, block: 1 }, { ...of, from: ME, to: ME, amount: 1n, block: 9 }]);
  assert.deepEqual(m.get(APP), { address: APP, sent: 1, received: 1, empty: 1, claimed: 0, last: 3, out: [{ token: USDG, tx: "0xaa", block: 2, known: true }] });
  assert.equal(m.size, 1);
  const t = (n: string) => ({ address: USDG, topics: [EVENT.transfer, `0x${"0".repeat(24)}${ME.slice(2)}`, `0x${"0".repeat(24)}${APP.slice(2)}`], data: n, blockNumber: "0x1", logIndex: "0x0", transactionHash: "0x" });
  assert.equal(transferOf(t(`0x${"0".repeat(64)}`))?.amount, 0n);
  assert.equal(transferOf(t("0x")), null);
});

test("spelling, dead ends and code", () => {
  assert.equal(spelling("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed"), "checksum-ok");
  assert.equal(spelling("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAeD"), "checksum-wrong");
  assert.equal(spelling("0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed"), "no-checksum");
  assert.equal(spelling("0x5aaeb6053f3e94c9b9a09f33669435e7ef1beae"), "not-an-address");
  assert.equal(isDeadEnd("0x0000000000000000000000000000000000000000"), true);
  assert.equal(isDeadEnd("0x000000000000000000000000000000000000dEaD"), true);
  assert.equal(isDeadEnd(APP), false);
  assert.equal(codeKind("0x"), "wallet");
  assert.equal(codeKind(`0xef0100${APP.slice(2)}`), "delegated");
  assert.equal(codeKind("0x6080"), "contract");
  assert.equal(codeKind("nonsense"), null);
});

test("an unreachable source registry means unknown, not unpublished", async () => {
  assert.equal((await publishedSource(APP, async () => { throw new Error("offline"); })).source, null);
  assert.equal((await publishedSource(APP, async () => new Response("", { status: 503 }))).source, null);
  assert.equal((await publishedSource(APP, async () => new Response("", { status: 404 }))).source, false);
  assert.equal((await publishedSource(APP, async () => Response.json({ match: "match", compilation: { name: "Router" } }))).source, true);
});

test("the look-alike check says when the index gave only a part", () => {
  assert.match(olderNote("part"), /only a part .* may be missing/);
  assert.match(olderNote("no"), /may be missing/);
  assert.notEqual(olderNote("part"), olderNote("yes"));
});

test("the calls named on the trust page are the ones that are built", () => {
  for (const kind of ["token", "item", "collection", "permit2"] as const) {
    const [call] = revokeCalls([{ key: "k", grant: g({ kind, item: kind === "item" ? "7" : null }) }]);
    const d = decodeCall(call, kind === "item");
    assert.equal(d.method, EXPECTED[kind].method);
    assert.equal(call.to === PERMIT2, EXPECTED[kind].to === "Permit2");
    const shown = d.lines.map((l) => l.value).join();
    assert.match(shown, kind === "token" ? /,0$/ : kind === "item" ? /zero address/ : kind === "collection" ? /,no$/ : /0x.*, 0x/);
  }
});

test("an approval for a contract that obeys anybody is high risk", () => {
  const j = judge({ ...base, grant: { kind: "token", spender: "0xca11bde05977b3631167028862be2a173976ca11" }, live: open("5"), facts: facts(), spender: known });
  assert.equal(j.level, "high");
  assert.match(j.reasons[0].text, /Anybody can make this contract move your tokens/);
});
test("a balance or a price that was not read gives no label", () => {
  const level = (f: ContractFacts) => judge({ ...base, live: open("5000000"), facts: f, spender: known }).level;
  assert.equal(level(facts({ balance: null })), "unrated");
  assert.equal(level(facts({ balance: "9000000", usd: null, feed: true })), "unrated");
  assert.equal(level(facts({ balance: "9000000", usd: null })), "fewer", "a token without any feed is told apart");
  assert.equal(level(facts({ balance: "0", usd: null, feed: true })), "fewer");
});
