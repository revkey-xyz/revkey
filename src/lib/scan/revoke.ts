import { decodeFunctionData, encodeFunctionData, getAddress, parseAbi } from "viem";
import { PERMIT2 } from "@/config/chain";
import type { Grant } from "./types";

/*
 * Turning approvals off. Every call only ever lowers a right: an amount of zero, "false", or no spender. The text shown before
 * signing is decoded from the finished call data, not from what we meant to build, so a mistake here would be visible.
 */
export const REVOKE_ABI = parseAbi([
  "function approve(address spender, uint256 amount)",
  "function setApprovalForAll(address operator, bool approved)",
  "function lockdown((address token, address spender)[] approvals)",
]);
export type Call = { to: string; data: `0x${string}`; /** Keys of the approvals this call closes. */ closes: string[] };
type Item = { key: string; grant: Grant };
const a = (v: string) => getAddress(v);
const ZERO = "0x0000000000000000000000000000000000000000";

/** The calls that close these approvals. Permit2 approvals share one call, whatever their number. */
export function revokeCalls(items: Item[]): Call[] {
  const calls: Call[] = [];
  const locks = items.filter((i) => i.grant.kind === "permit2");
  for (const { key, grant: g } of items) {
    if (g.kind === "token") calls.push({ to: g.contract, data: encodeFunctionData({ abi: REVOKE_ABI, functionName: "approve", args: [a(g.spender), 0n] }), closes: [key] });
    if (g.kind === "collection") calls.push({ to: g.contract, data: encodeFunctionData({ abi: REVOKE_ABI, functionName: "setApprovalForAll", args: [a(g.spender), false] }), closes: [key] });
    if (g.kind === "item") calls.push({ to: g.contract, data: encodeFunctionData({ abi: REVOKE_ABI, functionName: "approve", args: [ZERO, BigInt(g.item!)] }), closes: [key] });
  }
  if (locks.length) {
    const data = encodeFunctionData({ abi: REVOKE_ABI, functionName: "lockdown", args: [locks.map((l) => ({ token: a(l.grant.contract), spender: a(l.grant.spender) }))] });
    calls.push({ to: PERMIT2, data, closes: locks.map((l) => l.key) });
  }
  return calls;
}

/** What a wallet should show for each kind of approval. The trust page prints this. */
export const EXPECTED: Record<Grant["kind"], { what: string; method: string; to: string; shows: string }> = {
  token: { what: "A token", method: "approve", to: "The token", shows: "The spender, and the amount 0" },
  item: { what: "One NFT", method: "approve", to: "The NFT contract", shows: "The zero address (0x0000…0000) as the spender, and the number of the NFT. That number is not an amount" },
  collection: { what: "A whole collection", method: "setApprovalForAll", to: "The NFT contract", shows: "The operator, and false" },
  permit2: { what: "Rights inside Permit2", method: "lockdown", to: "Permit2", shows: "Pairs of token and spender. No amount appears, because this call can only take rights away" },
};

export type Decoded = { method: string; to: string; lines: { label: string; value: string }[]; /** True only when the call can do nothing but remove rights. */ onlyRemoves: boolean };

/** Reads the finished call data back. `isItem` tells an NFT approve from a token approve, which look the same on the wire. */
export function decodeCall(call: { to: string; data: `0x${string}` }, isItem = false): Decoded {
  const { functionName, args } = decodeFunctionData({ abi: REVOKE_ABI, data: call.data });
  const to = a(call.to);
  if (functionName === "approve") {
    const [who, n] = args;
    if (isItem) return { method: "approve", to, onlyRemoves: who === ZERO, lines: [{ label: "NFT number", value: n.toString() }, { label: "New spender", value: who === ZERO ? "nobody (zero address)" : who }] };
    return { method: "approve", to, onlyRemoves: n === 0n, lines: [{ label: "Spender", value: who }, { label: "New amount", value: n.toString() }] };
  }
  if (functionName === "setApprovalForAll") return { method: "setApprovalForAll", to, onlyRemoves: args[1] === false, lines: [{ label: "Operator", value: args[0] }, { label: "Allowed from now on", value: args[1] ? "yes" : "no" }] };
  return { method: "lockdown", to, onlyRemoves: to === a(PERMIT2), lines: args[0].map((p, i) => ({ label: `Pair ${i + 1}: token, spender`, value: `${p.token}, ${p.spender}` })) };
}
