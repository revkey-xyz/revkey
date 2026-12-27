import assert from "node:assert/strict";
import { test } from "node:test";
import { ME } from "@/lib/scan/mock-chain";
import { EVENT } from "@/config/chain";
import { AtLimit, ROOM, approvalsFromIndex, type Room } from "./event-index";
import { MOST_ANSWER, PER_NETWORK, PER_SEARCH, REQUESTS_PER_DAY, indexReader } from "./index-reader";

/** An index in which every range has too many events, so that a search never ends by itself. */
const row = (block: number, i: number, topic0: string, address: string) => ({ address, topics: [topic0, `0x${ME.slice(2).padStart(64, "0")}`, `0x${"2".repeat(64)}`], data: "0x", blockNumber: `0x${block.toString(16)}`, logIndex: `0x${i.toString(16)}`, transactionHash: `0x${"a".repeat(64)}` });
function flood() {
  let n = 0;
  const fetcher = (async (url: string) => {
    n++;
    const u = new URL(url);
    if (u.pathname.endsWith("indexing-status")) return Response.json({ finished_indexing_blocks: true });
    if (u.searchParams.get("action") === "eth_block_number") return Response.json({ result: "0xf4240" });
    const from = Number(u.searchParams.get("fromBlock"));
    return Response.json({ status: "1", message: "OK", result: Array.from({ length: 1_000 }, (_, i) => row(from, i, u.searchParams.get("topic0")!, u.searchParams.get("address") ?? ME)) });
  }) as unknown as typeof fetch;
  return { fetcher, count: () => n };
}
const read = (res: Response) => res.text();
const yes = async () => true;

test("one search cannot send more than its share upstream", async () => {
  const f = flood();
  await approvalsFromIndex(indexReader("k", { network: yes, site: yes }, { fetcher: f.fetcher, read }), ME, 1_000_000).catch((e) => assert.ok(e instanceof AtLimit));
  assert.ok(f.count() <= PER_SEARCH, `${f.count()} requests`);
});
test("one network runs into its own limit before the site's allowance is gone", async () => {
  const f = flood();
  const used: Record<string, number> = {};
  let site = 0;
  const from = (net: string) => indexReader("k", { network: async () => (used[net] = (used[net] ?? 0) + 1) <= PER_NETWORK, site: async () => ++site <= REQUESTS_PER_DAY }, { fetcher: f.fetcher, read });
  for (let i = 0; i < 60; i++) await approvalsFromIndex(from("greedy"), ME, 1_000_000).catch(() => {});
  assert.equal(site, PER_NETWORK, "refused requests cost the others nothing");
  await assert.rejects(from("greedy")("https://x/a"), AtLimit);
  assert.ok(await from("other")("https://x/4663/api/v2/main-page/indexing-status"));
});
test("a retry is paid for as well", async () => {
  let site = 0;
  const get = indexReader("k", { network: yes, site: async () => ++site > 0 }, { fetcher: (async () => new Response("", { status: 429 })) as unknown as typeof fetch, read, sleep: async () => {} });
  await assert.rejects(get("https://x/a"), /429/);
  assert.equal(site, 2);
});
test("one search keeps a limited number of events in all, and calls the result partial", async () => {
  const f = flood();
  const r = await approvalsFromIndex(indexReader("k", { network: yes, site: yes }, { fetcher: f.fetcher, read }), ME, 1_000_000);
  assert.ok(r.state === "ok");
  assert.ok(r.logs.length > 0 && r.logs.length <= ROOM.events, `${r.logs.length} events`);
  assert.equal(r.partial, true);
  assert.ok(JSON.stringify(r).length < 5_000_000);
});
test("one search takes a limited number of characters in all", async () => {
  let n = 0;
  const get = indexReader("k", { network: yes, site: yes }, { fetcher: (async () => (n++, new Response(""))) as unknown as typeof fetch, read: async () => null });
  for (let i = 0; i < 20; i++) await get("https://x/a").catch(() => {});
  assert.equal(n, Math.ceil(ROOM.text / MOST_ANSWER));
  await assert.rejects(get("https://x/a"), AtLimit);
});
test("answers without end for one kind leave the others their part, token approvals at least half", async () => {
  const asked: Record<string, number> = {};
  const took: Record<string, number> = {};
  const loud = new Set<string>([EVENT.permit2Lockdown, EVENT.permit2Permit, EVENT.permit2Approval, EVENT.approvalForAll]);
  const fetcher = (async (url: string) => {
    const u = new URL(url);
    if (u.pathname.endsWith("indexing-status")) return Response.json({ finished_indexing_blocks: true });
    if (u.searchParams.get("action") === "eth_block_number") return Response.json({ result: "0xf4240" });
    const kind = u.searchParams.get("topic0")!;
    asked[kind] = (asked[kind] ?? 0) + 1;
    if (loud.has(kind)) return new Response("x".repeat(100), { headers: { kind } });
    return Response.json({ status: "1", message: "OK", result: [row(500, 1, kind, `0x${"3".repeat(40)}`)] });
  }) as unknown as typeof fetch;
  const reader = async (res: Response, max: number) => {
    const kind = res.headers.get("kind");
    if (!kind) return res.text();
    took[kind] = (took[kind] ?? 0) + max;
    return null;
  };
  const r = await approvalsFromIndex(indexReader("k", { network: yes, site: yes }, { fetcher, read: reader }), ME, 1_000_000);
  assert.ok(r.state === "ok");
  assert.equal(r.partial, true);
  assert.equal(r.logs.length, 1, "the token approval was read after all the noise");
  assert.ok(Object.values(took).reduce((a, b) => a + b, 0) <= ROOM.text / 2, JSON.stringify(took));
  assert.ok([...loud].reduce((n, k) => n + (asked[k] ?? 0), 0) <= ROOM.requests / 2 + 4, JSON.stringify(asked));
});
test("a search that runs out of time keeps what it has", async () => {
  let t = 0;
  const f = flood();
  const r = await approvalsFromIndex(indexReader("k", { network: yes, site: yes }, { fetcher: f.fetcher, read, now: () => (t += 4_000) }), ME, 1_000_000);
  assert.ok(r.state === "ok" && r.partial && r.logs.length > 0);
});
test("a kind of event stops when its own room is gone", async () => {
  const room: Room = { events: 1, text: 10, requests: 5 };
  const get = indexReader("k", { network: yes, site: yes }, { fetcher: (async () => new Response("[1,2,3,4,5]")) as unknown as typeof fetch, read });
  await get("https://x/a", room);
  await assert.rejects(get("https://x/a", room), AtLimit);
});
