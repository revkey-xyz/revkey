#!/usr/bin/env node
// Writes src/config/lists.generated.ts: the tokens the quick pass looks at first, and the spenders it can name.
//   1. samples Approval events over evenly spaced windows of the chain and ranks the contracts that emit them;
//   2. reads symbol, decimals and the price feed's own description from the chain for every priced token, and the beacon that
//      proves an official stock token (a ticker proves nothing: anyone can deploy one);
//   3. keeps a spender name only when the address is printed in the protocol's own documentation, with the link, and has code.
// The lists only decide what is read first. The full pass reads every contract, listed or not.  Run: npm run lists
import { readFileSync, writeFileSync } from "node:fs";
import { decodeAbiParameters, encodeFunctionData, keccak256, parseAbi } from "viem";
import { rpc } from "./rhrpc.mjs";

const APPROVAL = "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925";
const FOR_ALL = "0x17307eab39ab6107e8899845ad3d59bd9653f200f220920489ca2b5937696c31";
const BEACON_SLOT = "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50";
const STOCK_BEACON = "0xe10b6f6b275de231345c20d14ab812db62151b00";
const STOCK_PROXY = "0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630";
const uniswap = "https://developers.uniswap.org/deployments";
const SPENDERS = [
  ["0x000000000022d473030f116ddee9f6b43ac78ba3", "Permit2", uniswap],
  ["0x8876789976decbfcbbbe364623c63652db8c0904", "Uniswap Universal Router", uniswap],
  ["0x204faca1764b154221e35c0d20abb3c525710498", "Uniswap Universal Router 2.1.2", uniswap],
  ["0x58daec3116aae6d93017baaea7749052e8a04fa7", "Uniswap v4 PositionManager", uniswap],
  ["0xb477751b76cf82d00a686a1232f5fcd772414af3", "LI.FI Diamond", "https://github.com/lifinance/contracts/blob/main/deployments/robinhood.json"],
  ["0x5567954cd026cebfe486062cb75848e0f1c12e58", "Relay ApprovalProxy", "https://api.relay.link/chains"],
  ["0xccc88a9d1b4ed6b0eaba998850414b24f1c315be", "Relay ApprovalProxy v3", "https://api.relay.link/chains"],
  ["0x9d53d5e3bd5e8d4cbfa6db1ca238aea02e651010", "Morpho", "https://docs.morpho.org/get-started/resources/addresses/"],
];
const abi = parseAbi(["function symbol() view returns (string)", "function decimals() view returns (uint8)", "function description() view returns (string)", "function supportsInterface(bytes4) view returns (bool)"]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function read(method, params) {
  for (let k = 0; ; k++) {
    try {
      return await rpc(method, params);
    } catch (e) {
      if (!/429|too many requests/i.test(e.message) || k > 60) throw e;
      await wait(800 + Math.random() * 900);
    }
  }
}
const call = async (to, functionName, type, args) => {
  try {
    return decodeAbiParameters([{ type }], await read("eth_call", [{ to, data: encodeFunctionData({ abi, functionName, args }) }, "latest"]))[0];
  } catch (e) {
    if (/429/.test(e.message)) throw e;
    return null;
  }
};
const hx = (n) => `0x${n.toString(16)}`;
const seeds = JSON.parse(readFileSync(new URL("./seeds.json", import.meta.url), "utf8"));
const head = Number(await read("eth_blockNumber", []));
const fungible = new Map(), collections = new Map(), takers = new Map();
const WINDOWS = 24, SIZE = 1200;
let events = 0;
for (let i = 0; i < WINDOWS; i++) {
  const to = head - Math.floor((i * (head - 2_000_000)) / WINDOWS);
  const logs = [];
  // Small pieces: the node gives up on long unfiltered searches.
  for (let a = to - SIZE + 1; a <= to; a += 300) {
    try {
      logs.push(...(await read("eth_getLogs", [{ fromBlock: hx(a), toBlock: hx(Math.min(to, a + 299)), topics: [[APPROVAL, FOR_ALL]] }])));
    } catch (e) {
      console.log("skipped a sample:", e.message.slice(0, 100));
    }
  }
  events += logs.length;
  for (const l of logs) {
    const into = l.topics[0] === FOR_ALL || l.topics.length === 4 ? collections : fungible;
    if (l.topics[2] && BigInt(l.topics[2]) > 0n) { const t = `0x${l.topics[2].slice(26)}`; takers.set(t, (takers.get(t) ?? 0) + 1); }
    into.set(l.address.toLowerCase(), (into.get(l.address.toLowerCase()) ?? 0) + 1);
  }
}
const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0]);

const priced = [];
for (const [address, feed] of seeds.priced) {
  const symbol = await call(address, "symbol", "string");
  const decimals = await call(address, "decimals", "uint8");
  const about = await call(feed, "description", "string");
  const slot = await read("eth_getStorageAt", [address, BEACON_SLOT, "latest"]);
  const code = await read("eth_getCode", [address, "latest"]);
  const stock = slot.toLowerCase().endsWith(STOCK_BEACON.slice(2)) && keccak256(code) === STOCK_PROXY;
  const named = about && symbol && (about.includes(symbol) || (symbol === "WETH" && about.startsWith("ETH")));
  if (!symbol || decimals === null || !named || !/USD$/.test(about)) { console.log("left out", address, symbol, about); continue; }
  priced.push({ address, symbol, decimals: Number(decimals), stock, feed, feedName: about });
}
const known = new Set(priced.map((t) => t.address));
const others = [...new Set([...top(fungible, 160), ...seeds.tokens])].filter((a) => !known.has(a)).slice(0, 180);
const spenders = [];
for (const [address, name, source] of SPENDERS) {
  const code = await read("eth_getCode", [address, "latest"]);
  if (code === "0x") { console.log("no code", name); continue; }
  spenders.push({ address, name, source });
}
const j = (v) => JSON.stringify(v, null, 1);
writeFileSync(new URL("../src/config/lists.generated.ts", import.meta.url), `// Written by scripts/build-lists.mjs. Do not edit by hand: run npm run lists.
export const LISTS_META = ${JSON.stringify({ readAt: new Date().toISOString(), block: head, windows: WINDOWS, blocksPerWindow: SIZE, events })} as const;
export type PricedToken = { address: string; symbol: string; decimals: number; stock: boolean; feed: string; feedName: string };
/** Tokens with a Chainlink USD feed. Symbol, decimals and feed description were read from the chain. */
export const PRICED: PricedToken[] = ${j(priced)};
/** Other tokens seen often in approvals. Their names are read live, because anyone can choose a name. */
export const COMMON_TOKENS: string[] = ${j(others)};
/** NFT and multi-token contracts seen often in approvals. */
export const COMMON_COLLECTIONS: string[] = ${j(top(collections, 40))};
export type KnownSpender = { address: string; name: string; source: string };
/** Named only because the protocol's own documentation prints the address. A name is not a recommendation. */
export const KNOWN_SPENDERS: KnownSpender[] = ${j(spenders)};
/** Contracts most often approved in the sampled windows, for the quick pass. */
export const COMMON_SPENDERS: string[] = ${j(top(takers, 60))};
`);
console.log("priced", priced.length, "common", others.length, "collections", collections.size, "events", events);
