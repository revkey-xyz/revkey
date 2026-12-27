import { CHAIN, LOCAL_CHAIN } from "@/config/brand";

/* Reads of the present state from the browser: the chain's public address first, the site's relay when a network blocks it. */
const ENDPOINTS = LOCAL_CHAIN ? [CHAIN.rpc, "/api/rpc"] : [CHAIN.rpc, CHAIN.fallbackRpc, "/api/rpc"];

/** What nodes and our relay say when the called contract used up the gas: the contract is the reason, not the node. */
const SPENT = /out of gas|gas required exceeds|gas (limit|allowance)? ?exceed|gas uint64 overflow|execution (aborted|timeout)/i;
/** The contract itself refused the call, or cannot carry it out. */
export class Refused extends Error {}

export async function rpc<T>(method: string, params: unknown[] = []): Promise<T> {
  let last: Error = new Error("The chain could not be reached.");
  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), cache: "no-store", signal: AbortSignal.timeout(20_000) });
      const body = (await res.json()) as { result?: T; error?: { message?: string; code?: number } | string };
      if (typeof body.error === "string") throw new Error(body.error);
      if (body.error) throw body.error.code === 3 || /execution reverted/i.test(body.error.message ?? "") || SPENT.test(body.error.message ?? "") ? new Refused("Its contract refuses the call.") : new Error(body.error.message ?? "The chain refused the read.");
      // A receipt that does not exist yet is null, and that is an answer.
      return body.result as T;
    } catch (e) {
      if (e instanceof Refused) throw e;
      last = e as Error;
    }
  }
  throw last;
}

/** Formats a hex wei amount as ETH with a few decimals. */
export function formatEth(hexWei: string, digits = 5) {
  const wei = BigInt(hexWei);
  const fraction = (wei % 10n ** 18n).toString().padStart(18, "0").slice(0, digits).replace(/0+$/, "");
  const whole = wei / 10n ** 18n;
  if (wei > 0n && whole === 0n && !fraction) return `<0.${"0".repeat(digits - 1)}1`;
  return fraction ? `${whole}.${fraction}` : whole.toString();
}
