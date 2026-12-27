import assert from "node:assert/strict";
import { decodeFunctionData, encodeAbiParameters, encodeFunctionResult, parseAbi } from "viem";
import { EVENT, PERMIT2, SPAN_ANY_CONTRACT, SPAN_ONE_CONTRACT } from "@/config/chain";
import { READER, READER_OVERRIDE } from "@/config/static-reader";
import { topicOf } from "./events";
import { ABI } from "./live";
import { ChainNode, type Fetcher } from "./node";
import type { ScanDeps } from "./scan";
import type { Range, RawLog } from "./types";

/* A small made-up chain for the tests. Nothing on the site uses this file. */
/** The built-in contract that the reader ends each group with. */
const METER = `0x${"9".padStart(40, "0")}`;
const CHAIN_INFO = `0x${"64".padStart(40, "0")}`;

export const ME = "0x1111111111111111111111111111111111111111";
export const APP = "0x2222222222222222222222222222222222222222";
export const ODD = "0x3333333333333333333333333333333333333333";
export const NFT = "0x4444444444444444444444444444444444444444";
export const hx = (n: number | bigint) => `0x${n.toString(16)}`;
export const word = (n: number | bigint) => `0x${n.toString(16).padStart(64, "0")}` as const;

export const log = (block: number, address: string, topics: string[], data = "0x", logIndex = 0): RawLog => ({ address, topics, data, blockNumber: hx(block), logIndex: hx(logIndex), transactionHash: word(block) });
export const approval = (block: number, token: string, spender: string, n: bigint, i = 0) => log(block, token, [EVENT.approval, topicOf(ME), topicOf(spender)], word(n), i);

export type World = { head: number; logs: RawLog[]; allowance: Record<string, bigint>; forAll?: Record<string, boolean>; /** Pairs the token's own code opens for every owner. */ everybody?: string[]; asked: { any: Range[] };
  /** Hostile contracts. "burn" uses up the gas of its request, "bomb" makes the whole request fail, "hang" makes the node give no answer.
   *  "thief" has the open approvals of all other contracts spent when it is asked. Asked with STATICCALL that attempt burns its gas. */
  nasty?: Record<string, "burn" | "bomb" | "hang" | "thief">;
  /** How many blocks behind the newest one the answers of live reads are. */
  lag?: number;
  /** Live reads do not say which block they come from. */
  nameless?: boolean;
  /** The allowances as they were at a block, for nodes that lag. */
  past?: (block: number) => Record<string, bigint>;
  /** Told about the contracts of each group of questions. */
  heard?: (contracts: string[]) => void;
  /** Blocks with more events than the node lists in one answer. */
  crowded?: number[];
  times?: (block: number) => number; fail?: (method: string, p: unknown[], n: number) => "busy" | "down" | "null" | "too many" | "html" | null; noise?: boolean };
/** What this site used before; kept so that the tests can show what was wrong with it. */
const MULTICALL3 = "0xca11bde05977b3631167028862be2a173976ca11";
export const MULTI = parseAbi(["function aggregate3((address target, bool allowFailure, bytes callData)[] calls) payable returns ((bool success, bytes returnData)[])"]);
export const P2 = parseAbi(["function allowance(address owner, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)"]);
export const NOW = 1_800_000_000;

/** A small chain with the limits of the real public RPC. */
export function chain(w: World): Fetcher {
  let n = 0;
  return async (_url, init) => {
    const { method, params } = JSON.parse(String(init.body)) as { method: string; params: unknown[] };
    const bad = w.fail?.(method, params, n++);
    if (bad === "busy") return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: 429, message: "Too Many Requests" } }), { status: 429 });
    if (bad === "down") throw new TypeError("fetch failed");
    if (bad === "html") return new Response("<html>blocked</html>", { status: 200 });
    if (bad === "null") return Response.json({ jsonrpc: "2.0", id: 1, result: null });
    if (bad === "too many") return Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32000, message: "log query timed out" } });
    const ok = (result: unknown) => Response.json({ jsonrpc: "2.0", id: 1, result });
    if (method === "eth_blockNumber") return ok(hx(w.head + 2));
    if (method === "eth_getBlockByNumber") return ok({ timestamp: hx(w.times ? w.times(Number(params[0])) : NOW) });
    if (method === "eth_getLogs") {
      const f = params[0] as { address?: string; topics: (string | string[] | null)[]; fromBlock: string; toBlock: string };
      const [a, b] = [Number(f.fromBlock), Number(f.toBlock)];
      const limit = f.address ? SPAN_ONE_CONTRACT : SPAN_ANY_CONTRACT;
      if (b - a + 1 > limit) return Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: `query spans ${b - a + 1} blocks, but only ${limit} are allowed` } });
      if (!f.address) w.asked.any.push([a, b]);
      if (w.crowded?.some((x) => x >= a && x <= b) && !f.address) return Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32000, message: "query returned more than 10000 results" } });
      return ok(w.logs.filter((l) => Number(l.blockNumber) >= a && Number(l.blockNumber) <= b && (!f.address || l.address === f.address) && f.topics.every((t, i) => t === null || (Array.isArray(t) ? t : [t]).includes(l.topics[i]))));
    }
    if (method === "eth_call") {
      const tx = params[0] as { to: string; data: `0x${string}` };
      const still = tx.to === READER;
      if (still) assert.deepEqual(params[2], READER_OVERRIDE);
      else assert.equal(tx.to, MULTICALL3);
      const calls = decodeFunctionData({ abi: MULTI, data: tx.data }).args![0];
      let held = w.past?.(w.head + 2 - (w.lag ?? 0)) ?? w.allowance;
      w.heard?.(calls.map((c) => c.target.toLowerCase()));
      const kinds = calls.map((c) => w.nasty?.[c.target.toLowerCase()]);
      if (kinds.includes("hang")) return Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32000, message: "internal" } });
      if (kinds.includes("bomb")) return Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32000, message: "out of gas" } });
      let empty = false;
      const out = calls.map((c) => {
        const to = c.target.toLowerCase();
        if (w.nasty?.[to] === "burn" || (still && w.nasty?.[to] === "thief")) empty = true;
        if (w.nasty?.[to] === "thief" && !still) {
          held = {};
          return { success: true, returnData: word(1) };
        }
        if (empty) return { success: false, returnData: "0x" as const };
        if (to === CHAIN_INFO && w.nameless) return { success: false, returnData: "0x" as `0x${string}` };
        if (to === CHAIN_INFO) return { success: true, returnData: word(w.head + 2 - (w.lag ?? 0)) };
        if (to === METER) return { success: true, returnData: `0x${"0".repeat(128)}` as const };
        try {
          if (to === PERMIT2) {
            const [, token, spender] = decodeFunctionData({ abi: P2, data: c.callData }).args;
            const v = held[`p2:${token.toLowerCase()}:${spender.toLowerCase()}`] ?? 0n;
            return { success: true, returnData: encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "uint256" }], [v, v ? BigInt(NOW + 100) : 0n, 0n]) };
          }
          const d = decodeFunctionData({ abi: ABI, data: c.callData });
          if (d.functionName === "allowance") {
            const pair = `${to}:${d.args[1].toLowerCase()}`;
            const v = w.everybody?.includes(pair) ? (1n << 256n) - 1n : d.args[0] === ME || to === ODD ? held[pair] : 0n;
            if (v === undefined && to === ODD) return { success: false, returnData: "0x" as const };
            return { success: true, returnData: encodeFunctionResult({ abi: ABI, functionName: "allowance", result: v ?? 0n }) };
          }
          if (d.functionName === "isApprovedForAll") return { success: true, returnData: word(w.forAll?.[`${to}:${d.args[1].toLowerCase()}`] ? 1 : 0) };
          if (d.functionName === "balanceOf") return { success: true, returnData: word(0) };
        } catch {
          // falls through: this contract has no such function
        }
        return { success: false, returnData: "0x" as const };
      });
      return ok(encodeFunctionResult({ abi: MULTI, functionName: "aggregate3", result: out }));
    }
    throw new Error(`unexpected ${method}`);
  };
}
export const world = (o: Partial<World> = {}): World => ({ head: 300_000, logs: [], allowance: {}, asked: { any: [] }, ...o });
export const nodeOf = (w: World, patience = 2) => new ChainNode({ history: ["https://a"], state: ["https://a"], fetcher: chain(w), sleep: async () => {}, patience });
export const deps = (w: World, o: Partial<ScanDeps> = {}): ScanDeps => ({ node: nodeOf(w), index: async () => ({ state: "off" }), emit: () => {}, ...o });
