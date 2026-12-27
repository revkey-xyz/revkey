import { decodeFunctionResult, encodeFunctionData, hexToString, parseAbi } from "viem";
import { CHAIN_INFO, GROUP_GAS, METER, METER_GAS, PERMIT2 } from "@/config/chain";
import { READER, READER_OVERRIDE } from "@/config/static-reader";
import { PRICED } from "@/config/lists.generated";
import { cleanText, knownSymbol } from "./names";
import { Busy, Down, Refused, Stopped, type ChainNode } from "./node";
import type { ContractFacts, Grant, Live } from "./types";

/* Asks the contracts themselves what an approval allows right now. Events only say where to look. */

export const ABI = parseAbi([
  "function allowance(address owner, address spender) view returns (uint256)",
  "function isApprovedForAll(address owner, address operator) view returns (bool)",
  "function getApproved(uint256 id) view returns (address)",
  "function ownerOf(uint256 id) view returns (address)",
  "function balanceOf(address owner) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)",
  "function name() view returns (string)",
  "function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)",
]);
const P2 = parseAbi(["function allowance(address owner, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)"]);
const MULTI = parseAbi(["function aggregate3((address target, bool allowFailure, bytes callData)[] calls) payable returns ((bool success, bytes returnData)[])"]);

type Hex = `0x${string}`;
export type Ask = { to: string; data: Hex };
/** null: the contract refused or has no such function. */
export type Said = Hex | null;
const h = (v: string) => v as Hex;

export const ask = {
  allowance: (token: string, owner: string, spender: string): Ask => ({ to: token, data: encodeFunctionData({ abi: ABI, functionName: "allowance", args: [h(owner), h(spender)] }) }),
  forAll: (c: string, owner: string, spender: string): Ask => ({ to: c, data: encodeFunctionData({ abi: ABI, functionName: "isApprovedForAll", args: [h(owner), h(spender)] }) }),
  approved: (c: string, id: string): Ask => ({ to: c, data: encodeFunctionData({ abi: ABI, functionName: "getApproved", args: [BigInt(id)] }) }),
  ownerOf: (c: string, id: string): Ask => ({ to: c, data: encodeFunctionData({ abi: ABI, functionName: "ownerOf", args: [BigInt(id)] }) }),
  balance: (t: string, owner: string): Ask => ({ to: t, data: encodeFunctionData({ abi: ABI, functionName: "balanceOf", args: [h(owner)] }) }),
  permit2: (token: string, owner: string, spender: string): Ask => ({ to: PERMIT2, data: encodeFunctionData({ abi: P2, functionName: "allowance", args: [h(owner), h(token), h(spender)] }) }),
  plain: (to: string, functionName: "totalSupply" | "decimals" | "symbol" | "name" | "latestRoundData"): Ask => ({ to, data: encodeFunctionData({ abi: ABI, functionName }) }),
};

/**
 * `spent`: asked alone, the contract used up everything it was given instead of answering. `lost`: asked alone, the node gave no
 * answer, although it answers other questions. `choked`: that happened CHANCES times, so the contract is no longer asked.
 */
type Heard = { said: Said; why: "spent" | "lost" | "choked" | null; /** Block the answer comes from; null when it is not known. */ at: number | null };
const METER_CALL = `0x${METER_GAS.toString(16).padStart(8, "0")}${"0".repeat(416)}01` as Hex;
/** After this many calls that burned all their gas, or that the node could not deal with, a contract's other questions are not asked. */
const CHANCES = 3;

/** arbBlockNumber() */
const WHERE = "0xa3b1b31d" as Hex;

/**
 * One request. Every contract is asked with STATICCALL (see static-reader.ts), so none can change what the ones after it say, nor
 * the block number or the gas meter. `fed` tells whether every contract in it had enough gas left to answer, `at` which block was read.
 */
async function group(node: ChainNode, part: Ask[]): Promise<{ out: Said[]; fed: boolean; at: number | null }> {
  const calls = [{ to: CHAIN_INFO, data: WHERE }, ...part, { to: METER, data: METER_CALL }].map((a) => ({ target: h(a.to), allowFailure: true, callData: a.data }));
  const data = encodeFunctionData({ abi: MULTI, functionName: "aggregate3", args: [calls] });
  const raw = await node.read<Hex>("eth_call", [{ to: READER, data, gas: `0x${GROUP_GAS.toString(16)}` }, "latest", READER_OVERRIDE]);
  let out;
  try {
    out = decodeFunctionResult({ abi: MULTI, functionName: "aggregate3", data: raw });
  } catch {
    throw new Down("The node answered with something unreadable.");
  }
  if (out.length !== calls.length) throw new Down("The node answered a different question.");
  const meter = out[out.length - 1];
  const said = out.slice(0, -1).map((r) => (r.success && r.returnData !== "0x" ? r.returnData : null));
  const at = word(said[0]);
  return { out: said.slice(1), fed: meter.success && meter.returnData.length === 130, at: at !== null && at > 0n && at < 1n << 50n ? Number(at) : null };
}

/**
 * Many reads in few requests. Throws when the chain does not answer; a missing answer means that the contract itself gave none.
 *
 * The contracts asked here can be hostile: anybody can put an approval into anybody's history. Such a contract may burn the gas
 * of its whole group, leave just too little for the next one, or return so much that the node gives up. A group whose meter did
 * not run is therefore not used at all but split, until the contract that caused it stands alone.
 */
export async function askEach(node: ChainNode, asks: Ask[], chunk = 120): Promise<Heard[]> {
  const over = (m: Map<string, number>, a: Ask) => (m.get(a.to.toLowerCase()) ?? 0) >= CHANCES;
  const count = (m: Map<string, number>, a: Ask) => m.set(a.to.toLowerCase(), (m.get(a.to.toLowerCase()) ?? 0) + 1);
  /** Set aside earlier: the contract's own silence, or a contract that keeps the node from answering. */
  const aside = (a: Ask): Heard["why"] => (over(node.greedy, a) ? "spent" : over(node.mute, a) ? "choked" : null);
  /**
   * The block for contracts that cannot be asked together with it: an empty group, read once for each call of this function. Without
   * it their silence would never count as new, and a hostile contract could keep a scan from ending.
   */
  let block: Promise<number | null> | null = null;
  const blockNow = () => (block ??= group(node, []).then((g) => (g.fed ? g.at : null), (e) => {
    if (e instanceof Stopped || e instanceof Busy) throw e;
    return null;
  }));
  const one = async (part: Ask[]): Promise<Heard[]> => {
    // A contract may have been set aside while the other half of its group was read.
    if (part.some(aside)) {
      const rest = part.filter((a) => !aside(a));
      const why = part.map(aside);
      const said = rest.length ? await one(rest) : [];
      const at = await blockNow();
      return why.map((w) => (w ? { said: null, why: w, at } : said.shift()!));
    }
    let lost = false;
    let got: Awaited<ReturnType<typeof group>> | null = null;
    try {
      got = await group(node, part);
    } catch (e) {
      if (e instanceof Stopped || e instanceof Busy) throw e;
      lost = !(e instanceof Refused);
      // Is it this group, or the node? A node that answers an empty group is fine.
      if (!(await group(node, []).then((g) => g.fed, () => false))) throw e;
    }
    if (got?.fed) return got.out.map((said) => ({ said, why: null, at: got.at }));
    if (part.length === 1) {
      if (got && got.out[0] !== null) return [{ said: got.out[0], why: null, at: got.at }];
      if (lost) {
        // The node has just answered an empty group, so this is no outage. In an outage we never get here.
        count(node.mute, part[0]);
        return [aside(part[0]) ? { said: null, why: "choked", at: await blockNow() } : { said: null, why: "lost", at: null }];
      }
      count(node.greedy, part[0]);
      return [{ said: null, why: "spent", at: got?.at ?? (await blockNow()) }];
    }
    const mid = part.length >> 1;
    return [...(await one(part.slice(0, mid))), ...(await one(part.slice(mid)))];
  };
  const out = new Array<Heard>(asks.length);
  for (let i = 0; i < asks.length; i += chunk) {
    const at = asks.slice(i, i + chunk).map((_, n) => i + n);
    // Contracts known to burn gas or to choke the node are kept out of everybody else's group.
    const fresh = at.filter((n) => !aside(asks[n]));
    for (const n of at) if (aside(asks[n])) out[n] = { said: null, why: aside(asks[n]), at: await blockNow() };
    const said = fresh.length ? await one(fresh.map((n) => asks[n])) : [];
    fresh.forEach((n, k) => (out[n] = said[k]));
  }
  return out;
}
export const askAll = async (node: ChainNode, asks: Ask[], chunk = 120): Promise<Said[]> => (await askEach(node, asks, chunk)).map((a) => a.said);

const word = (v: Said, i = 0): bigint | null => (v && v.length >= 2 + 64 * (i + 1) ? BigInt(`0x${v.slice(2 + 64 * i, 2 + 64 * (i + 1))}`) : null);
/** The first word as true or false. A bool is exactly 0 or 1; anything else is not an answer. */
const flag = (v: Said) => {
  const w = word(v);
  return w === 0n ? false : w === 1n ? true : null;
};
const addressOf = (v: Said) => {
  const w = word(v);
  return w === null || w >> 160n ? null : `0x${w.toString(16).padStart(40, "0")}`;
};

function textOf(v: Said): string {
  // A name of thousands of characters is no name, and only costs the visitor's time.
  if (!v || v.length > 2_000) return "";
  try {
    if (v.length === 66) return cleanText(hexToString(v, { size: 32 }));
    return cleanText(decodeFunctionResult({ abi: ABI, functionName: "symbol", data: v }));
  } catch {
    return "";
  }
}

const NO_ANSWER = "The contract did not answer the question.";
const CHOKED = `The node gave no answer about this contract in ${CHANCES} tries, while it answered other questions. It may still be open.`;
const SPENT = "The contract used up all the gas it was given instead of answering. Ordinary tokens do not do that.";

export const confirm = async (node: ChainNode, owner: string, grants: Grant[], now: number): Promise<Live[]> => (await confirmAt(node, owner, grants, now)).map((r) => r.live);

/** Live state of each approval, in the same order, with the block it was read at. `now` is the chain's clock in seconds. */
export async function confirmAt(node: ChainNode, owner: string, grants: Grant[], now: number): Promise<{ live: Live; at: number | null }[]> {
  const asks: Ask[] = [];
  const at: number[] = [];
  for (const g of grants) {
    at.push(asks.length);
    if (g.kind === "token") asks.push(ask.allowance(g.contract, owner, g.spender));
    if (g.kind === "collection") asks.push(ask.forAll(g.contract, owner, g.spender));
    if (g.kind === "item") asks.push(ask.approved(g.contract, g.item!), ask.ownerOf(g.contract, g.item!));
    if (g.kind === "permit2") asks.push(ask.permit2(g.contract, owner, g.spender), ask.allowance(g.contract, owner, PERMIT2));
  }
  const heard = await askEach(node, asks);
  const judge = (g: Grant, i: number): Live => {
    const a = heard[at[i]].said;
    const b = heard[at[i] + 1]?.said ?? null;
    if (heard[at[i]].why === "lost") return { state: "unknown", why: "The node gave no answer about this contract." };
    if (heard[at[i]].why === "choked") return { state: "silent", why: CHOKED };
    const REFUSED = heard[at[i]].why === "spent" ? SPENT : NO_ANSWER;
    if (g.kind === "token") {
      const amount = word(a);
      if (amount === null) return { state: "silent", why: REFUSED };
      return amount > 0n ? { state: "open", amount: amount.toString(), until: null, gate: null } : { state: "closed" };
    }
    if (g.kind === "collection") {
      const on = flag(a);
      if (on === null) return { state: "silent", why: REFUSED };
      return on ? { state: "open", amount: null, until: null, gate: null } : { state: "closed" };
    }
    if (g.kind === "item") {
      const holder = addressOf(b);
      const taker = addressOf(a);
      // A burned NFT has no owner and refuses both questions. If only one is refused we do not know.
      if (holder === null && taker === null) return { state: "silent", why: "The NFT may have been burned; the contract no longer answers for it." };
      if (holder !== null && holder !== owner.toLowerCase()) return { state: "closed" };
      if (holder === null || taker === null) return { state: "silent", why: REFUSED };
      if (BigInt(taker) === 0n) return { state: "closed" };
      // Approved for somebody, only not for the one in the event: not ours to call closed.
      return taker === g.spender ? { state: "open", amount: null, until: null, gate: null } : { state: "silent", why: `The contract names another spender than its event does: ${taker}.` };
    }
    const amount = word(a, 0);
    const until = word(a, 1);
    if (amount === null || until === null) return { state: "silent", why: REFUSED };
    if (amount === 0n || Number(until) < now) return { state: "closed" };
    const gate = word(b);
    return { state: "open", amount: amount.toString(), until: Number(until), gate: gate === null ? null : gate.toString() };
  };
  // An approval that took two answers is as old as the older one.
  const older = (a: Heard, b?: Heard) => (b && a.at !== null && b.at !== null ? Math.min(a.at, b.at) : a.at);
  return grants.map((g, i) => ({ live: judge(g, i), at: older(heard[at[i]], g.kind === "item" || g.kind === "permit2" ? heard[at[i] + 1] : undefined) }));
}

/** Name, decimals, balance, supply and price of each contract. A missing value stays null and is shown as unknown. */
export async function contractFacts(node: ChainNode, owner: string, contracts: string[], now: number): Promise<Record<string, ContractFacts>> {
  const priced = new Map(PRICED.map((p) => [p.address, p]));
  const asks: Ask[] = [];
  for (const c of contracts) asks.push(ask.plain(c, "symbol"), ask.plain(c, "decimals"), ask.balance(c, owner), ask.plain(c, "totalSupply"), ask.plain(c, "name"));
  const feeds = contracts.filter((c) => priced.has(c));
  const feedAt = asks.length;
  for (const c of feeds) asks.push(ask.plain(priced.get(c)!.feed, "latestRoundData"), ask.plain(priced.get(c)!.feed, "decimals"));
  const said = await askAll(node, asks);
  const usd = new Map<string, number>();
  feeds.forEach((c, i) => {
    const answer = word(said[feedAt + 2 * i], 1);
    const updated = word(said[feedAt + 2 * i], 3);
    const places = word(said[feedAt + 2 * i + 1]);
    // Stock feeds rest over a long weekend, so five days is the limit.
    if (answer && updated && places !== null && answer < 1n << 100n && places <= 18n && now - Number(updated) < 5 * 86_400) usd.set(c, Number(answer) / 10 ** Number(places));
  });
  return Object.fromEntries(
    contracts.map((c, i) => {
      const d = word(said[5 * i + 1]);
      const facts: ContractFacts = {
        symbol: knownSymbol(c) ?? (textOf(said[5 * i]) || textOf(said[5 * i + 4])),
        decimals: d !== null && d <= 36n ? Number(d) : null,
        balance: word(said[5 * i + 2])?.toString() ?? null,
        supply: word(said[5 * i + 3])?.toString() ?? null,
        usd: usd.get(c) ?? null,
        feed: priced.has(c),
      };
      return [c, facts];
    }),
  );
}
