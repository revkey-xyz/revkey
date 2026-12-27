import { CHAIN } from "@/config/brand";
import { Refused, rpc } from "@/lib/rpc";
import { buildTxFees, gasShortfall, type TxFees } from "@/lib/txfees";

/** The wallet cannot pay for this. That holds for the next call as well. */
export class TooPoor extends Error {}
/** Far above what a revoke needs, also when posting data to Ethereum is dear. Only a hostile contract asks for more. */
export const MOST_GAS = 3_000_000n;

/*
 * Gas and fees for a revoke. When the contract or the node refuses the estimate, the reason is shown and the wallet never opens.
 */
export async function prepareTx(tx: { from: string; to: string; data: string }): Promise<TxFees> {
  const estimate = await rpc<string>("eth_estimateGas", [tx]);
  if (BigInt(estimate) > MOST_GAS) throw new Refused(`Its contract asks for ${BigInt(estimate).toLocaleString("en-US")} gas, which no revoke needs.`);
  const block = await rpc<{ baseFeePerGas?: string } | null>("eth_getBlockByNumber", ["latest", false]);
  const fees = buildTxFees(estimate, block?.baseFeePerGas ?? (await rpc<string>("eth_gasPrice")));
  const balance = await rpc<string>("eth_getBalance", [tx.from, "latest"]).catch(() => null);
  const short = balance === null ? null : gasShortfall(balance, fees, CHAIN.name);
  if (short) throw new TooPoor(short);
  return fees;
}

export type Receipt = { status: string; blockNumber: string; transactionHash: string };
/** Waits for a transaction to be included. Null when it is not there after `seconds`: that means unknown, not failed. */
export async function waitReceipt(hash: string, seconds = 90): Promise<Receipt | null> {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; ) {
    const r = await rpc<Receipt | null>("eth_getTransactionReceipt", [hash]).catch(() => null);
    if (r?.blockNumber) return r;
    await new Promise((x) => setTimeout(x, 1_200));
  }
  return null;
}
