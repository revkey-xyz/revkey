import { EVENT, SPAN_ANY_CONTRACT, SPAN_ONE_CONTRACT } from "@/config/chain";
import { READER, READER_CODE, READER_OVERRIDE } from "@/config/static-reader";

/*
 * Rules for the read relay, kept apart from the route so they can be tested. The browser normally asks the chain directly; the
 * relay is for networks that block the chain's public address. Only the questions this site asks pass, one per request:
 *   - grouped reads through our own read-only code, event reads that name a wallet and one of our events, balances, code, counts, blocks;
 *   - a gas estimate for a revoke. Nothing that signs or sends, and no other call.
 */
export const MAX_GAS = 60_000_000;
export const MAX_BODY = 140_000;
export const BUDGET = { units: 2_400, windowSec: 600, siteUnits: 40_000 };

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const NUMBER = /^0x[0-9a-fA-F]{1,16}$/;
const TAG = /^(latest|0x[0-9a-fA-F]{1,16})$/;
const HASH = /^0x[0-9a-fA-F]{64}$/;
const HEX = /^0x([0-9a-fA-F]{2})*$/;
const WALLET_TOPIC = /^0x0{24}[0-9a-fA-F]{40}$/;
const AGGREGATE3 = "0x82ad56cb";
/** approve, setApprovalForAll, Permit2 lockdown */
const REVOKES = ["0x095ea7b3", "0xa22cb465", "0xcc53287f"];
const EVENTS = new Set<string>(Object.values(EVENT));

export type Call = { jsonrpc?: string; id?: unknown; method: string; params?: unknown[] };
type Obj = Record<string, unknown>;
const onlyKeys = (o: unknown, keys: string[]): o is Obj => Boolean(o) && typeof o === "object" && !Array.isArray(o) && Object.keys(o as Obj).every((k) => keys.includes(k));

/** The one state override that passes: our reader's code at its own address, and nothing else. */
const isReader = (o: unknown) => onlyKeys(o, [READER]) && onlyKeys(o[READER], ["code"]) && (o[READER] as Obj).code === READER_CODE;

/** The price of a request in units and the exact parameters to forward, or the reason it is refused. */
export function check(call: Call): { units: number; params: unknown[] } | { error: string } {
  if (!call || typeof call !== "object" || Array.isArray(call) || typeof call.method !== "string") return { error: "One call per request." };
  if (call.params !== undefined && !Array.isArray(call.params)) return { error: "params must be a list." };
  const p = call.params ?? [];
  const no = (error: string) => ({ error });
  switch (call.method) {
    case "eth_blockNumber":
    case "eth_chainId":
    case "eth_gasPrice":
      return { units: 1, params: [] };
    case "eth_getBalance":
    case "eth_getCode":
    case "eth_getTransactionCount":
      return p.length === 2 && ADDRESS.test(String(p[0])) && p[1] === "latest" ? { units: 1, params: p } : no("An address and the newest block are needed.");
    case "eth_getBlockByNumber":
      return p.length === 2 && TAG.test(String(p[0])) && p[1] === false ? { units: 1, params: p } : no("Blocks are given without their transactions.");
    case "eth_getTransactionReceipt":
    case "eth_getTransactionByHash":
      return p.length === 1 && HASH.test(String(p[0])) ? { units: 1, params: p } : no("A transaction hash is needed.");
    case "eth_call": {
      const tx = p[0];
      if (p.length !== 3 || p[1] !== "latest" || !onlyKeys(tx, ["to", "data", "gas"]) || !isReader(p[2])) return no("This call shape is not relayed.");
      if (String(tx.to).toLowerCase() !== READER || !HEX.test(String(tx.data)) || !String(tx.data).startsWith(AGGREGATE3)) return no("Only grouped reads are relayed.");
      if (tx.gas !== undefined && !NUMBER.test(String(tx.gas))) return no("This call shape is not relayed.");
      return { units: 4, params: [{ to: READER, data: tx.data, gas: `0x${Math.min(MAX_GAS, Number(tx.gas ?? MAX_GAS)).toString(16)}` }, "latest", READER_OVERRIDE] };
    }
    case "eth_estimateGas": {
      const tx = p[0];
      if (p.length !== 1 || !onlyKeys(tx, ["from", "to", "data"])) return no("This call shape is not relayed.");
      const data = String(tx.data).toLowerCase();
      if (!ADDRESS.test(String(tx.from)) || !ADDRESS.test(String(tx.to)) || !HEX.test(data) || !REVOKES.some((r) => data.startsWith(r)) || data.length > 40_000) return no("Only revokes are estimated.");
      return { units: 3, params: [tx] };
    }
    case "eth_getLogs": {
      const f = p[0];
      if (p.length !== 1 || !onlyKeys(f, ["address", "topics", "fromBlock", "toBlock"])) return no("This event query is not relayed.");
      if (!NUMBER.test(String(f.fromBlock)) || !NUMBER.test(String(f.toBlock)) || !Array.isArray(f.topics) || f.topics.length < 2 || f.topics.length > 3) return no("This event query is not relayed.");
      if (f.address !== undefined && !(typeof f.address === "string" && ADDRESS.test(f.address))) return no("One contract address at most.");
      const [t0, ...who] = f.topics as unknown[];
      const events = t0 === null ? [] : Array.isArray(t0) ? t0 : [t0];
      if ((t0 === null && !f.address) || !events.every((e) => EVENTS.has(String(e)))) return no("These events are not relayed.");
      const wallets = who.filter((w) => w !== null);
      if (wallets.length !== 1 || !WALLET_TOPIC.test(String(wallets[0]))) return no("The query must name one wallet.");
      const span = Number(BigInt(String(f.toBlock)) - BigInt(String(f.fromBlock))) + 1;
      if (span < 1 || span > (f.address ? SPAN_ONE_CONTRACT : SPAN_ANY_CONTRACT)) return no("The block range is too wide.");
      return { units: 3, params: [f] };
    }
    default:
      return no("This method is not relayed.");
  }
}
