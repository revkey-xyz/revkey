import assert from "node:assert/strict";
import { test } from "node:test";
import { USDG } from "@/config/chain";
import { topicOf } from "./events";
import { ME } from "./mock-chain";
import { Down, type ChainNode } from "./node";
import { addTransfers, lookAlikes, proveSent, type Contact, type Transfer } from "./recipient";

const REAL = "0xabcd00000000000000000000000000000000ef12";
const FAKE = "0xabcd99999999999999999999999999999999ef12";
const SPAM = "0x6666666666666666666666666666666666666666";
const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;
const sent = (to: string, token: string, n: number): Transfer => ({ from: ME, to, amount: 5n, block: n, token, tx: hash(n) });
type Tx = { from: string; to: string; input: string };
const node = (txs: Record<string, Tx>) => ({ read: async (_m: string, [h]: unknown[]) => {
  if (!txs[h as string]) throw new Down("The node gave no result.");
  return { hash: h, ...txs[h as string] };
} }) as unknown as Pick<ChainNode, "read">;
const transferCall = (to: string) => `0xa9059cbb${topicOf(to).slice(2)}${"0".repeat(63)}5`;
const history = (list: Transfer[]) => {
  const m = new Map<string, Contact>();
  addTransfers(m, ME, list);
  return m;
};

test("a made-up token cannot claim that you sent something", async () => {
  const c = history(Array.from({ length: 52 }, (_, i) => sent(FAKE, SPAM, i + 1))).get(FAKE)!;
  assert.equal(c.sent, 0);
  assert.equal(c.claimed, 52);
  // The spammer signed the transactions.
  const theirs = node(Object.fromEntries(Array.from({ length: 52 }, (_, i) => [hash(i + 1), { from: SPAM, to: SPAM, input: "0x12345678" }])));
  assert.deepEqual(await proveSent(theirs, ME, c), { mine: 0, more: false, others: 0, unread: 0 });
  // Even inside a transaction the visitor signed for another reason, the event of an unknown token proves nothing.
  const lured = node(Object.fromEntries(Array.from({ length: 52 }, (_, i) => [hash(i + 1), { from: ME, to: SPAM, input: "0x4e71d92d" }])));
  assert.equal((await proveSent(lured, ME, c)).mine, 0);
});
test("your own transfers count, in known tokens and by a plain transfer call", async () => {
  const m = history([sent(REAL, USDG, 1), sent(REAL, SPAM, 2)]);
  const p = await proveSent(node({ [hash(1)]: { from: ME, to: USDG, input: transferCall(REAL) }, [hash(2)]: { from: ME, to: SPAM, input: transferCall(REAL) } }), ME, m.get(REAL));
  assert.equal(p.mine, 2);
  // A plain transfer to somebody else does not count for this address.
  assert.equal((await proveSent(node({ [hash(2)]: { from: ME, to: SPAM, input: transferCall(FAKE) } }), ME, history([sent(REAL, SPAM, 2)]).get(REAL))).mine, 0);
});
test("a known token moved by somebody else is not called yours, and unread is not called anything", async () => {
  const c = history([sent(REAL, USDG, 1)]).get(REAL);
  assert.deepEqual(await proveSent(node({ [hash(1)]: { from: SPAM, to: SPAM, input: "0x" } }), ME, c), { mine: 0, more: false, others: 1, unread: 0 });
  assert.deepEqual(await proveSent(node({}), ME, c), { mine: 0, more: false, others: 0, unread: 1 });
});
test("spam cannot push the address you really used out of view", async () => {
  const twins = Array.from({ length: 200 }, (_, i) => `0xabcd0000${i.toString(16).padStart(28, "7")}ef12`);
  const m = history([sent(REAL, USDG, 1), ...twins.flatMap((t, i) => [sent(t, SPAM, 1_000 + i), sent(t, SPAM, 5_000 + i)]), ...Array.from({ length: 300 }, (_, i) => sent(REAL, SPAM, 9_000 + i))]);
  assert.equal(lookAlikes(FAKE, [...m.values()])[0].address, REAL);
  assert.ok(m.get(REAL)!.out.some((o) => o.token === USDG), "the real transfer is still there to be checked");
});
