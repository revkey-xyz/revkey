import { OPEN_CALLERS } from "@/config/chain";
import type { ContractFacts, Grant, Live, SpenderFacts } from "./types";

/*
 * Labels are built only from facts that can be read, and every label lists the facts behind it.
 * There is no label that says an approval is fine: "Fewer flags" means that fewer of these facts were found, nothing more.
 */
export type Level = "high" | "unrated" | "review" | "fewer";
export type ReasonId = "plain-wallet" | "open-caller" | "value-unread" | "no-limit" | "whole-collection" | "source-hidden" | "source-unknown" | "spender-unread" | "token-unread" | "new-contract" | "old" | "value-high" | "value-some" | "value-unpriced" | "blocked-now";
export type Reason = { id: ReasonId; text: string; weight: 0 | 1 | 2 | 3 };

export const LIMITS = { oldDays: 90, newDays: 14, someUsd: 100, highUsd: 1_000 } as const;
export const LEVEL_NAME: Record<Level, string> = { high: "High risk", unrated: "Not rated yet", review: "Needs a look", fewer: "Fewer flags" };

/** The rules as shown on the method page. */
export const RULES: { fact: string; effect: string }[] = [
  { fact: "Spender is a plain wallet", effect: "High risk on its own. Apps use contracts; a person holding this right can act at will" },
  { fact: "Spender obeys anybody", effect: "High risk on its own. Shared callers such as Multicall3 carry out whatever a stranger asks, also with your approval" },
  { fact: "No limit", effect: "Counts 1. The amount is 2^128 units or more, or at least the whole supply" },
  { fact: "Whole collection", effect: "Counts 1. Lets the spender take every NFT of that contract you hold, now and later" },
  { fact: "Source not published", effect: "Counts 1. Sourcify has no source for the spender" },
  { fact: "Spender, token, balance or price not read", effect: "“Not rated yet”, unless other facts already make it high risk" },
  { fact: "Source could not be checked", effect: "Never “Fewer flags”" },
  { fact: `Deployed in the last ${LIMITS.newDays} days`, effect: "Counts 1. Only when the registry knows the deployment block" },
  { fact: `Set more than ${LIMITS.oldDays} days ago`, effect: "Counts 1. The date is when it was last set; use since then is not visible in this scan" },
  { fact: `$${LIMITS.highUsd.toLocaleString("en-US")} or more within reach`, effect: "Counts 2. Balance or approved amount, whichever is smaller, at the Chainlink price" },
  { fact: `$${LIMITS.someUsd} or more within reach`, effect: "Counts 1" },
];

export type Judged = { level: Level; reasons: Reason[]; reachUsd: number | null };

export const min = (...v: bigint[]) => v.reduce((a, b) => (b < a ? b : a));

/** Units the spender could move right now, or null when the balance is not known. */
export function withinReach(live: Live, facts: ContractFacts | undefined): bigint | null {
  if (live.state !== "open" || live.amount === null || !facts || facts.balance === null) return null;
  const parts = [BigInt(live.amount), BigInt(facts.balance)];
  if (live.gate !== null) parts.push(BigInt(live.gate));
  return min(...parts);
}

export function isNoLimit(amount: string | null, supply: string | null): boolean {
  if (amount === null) return false;
  const a = BigInt(amount);
  return a >= 1n << 128n || (supply !== null && BigInt(supply) > 0n && a >= BigInt(supply));
}

export function judge(input: { grant: Pick<Grant, "kind"> & { spender?: string }; live: Live; facts?: ContractFacts; spender?: SpenderFacts; setDaysAgo: number | null; bornDaysAgo: number | null }): Judged {
  const { grant, live, facts, spender } = input;
  const reasons: Reason[] = [];
  const add = (id: ReasonId, weight: Reason["weight"], text: string) => reasons.push({ id, weight, text });
  const units = withinReach(live, facts);
  const reachUsd = units !== null && facts?.usd != null && facts.decimals !== null ? (Number(units) / 10 ** facts.decimals) * facts.usd : null;

  if (grant.spender && OPEN_CALLERS.has(grant.spender)) add("open-caller", 3, "Anybody can make this contract move your tokens");
  if (spender?.code === "wallet") add("plain-wallet", 3, "The spender is a plain wallet, not an app contract");
  if (spender?.code === "delegated") add("plain-wallet", 3, "The spender is an upgraded wallet of a person");
  if (live.state === "open" && !spender?.code) add("spender-unread", 0, "Whether the spender is a contract or a person has not been read");
  if (live.state === "open" && isNoLimit(live.amount, facts?.supply ?? null)) add("no-limit", 1, "No limit on the amount");
  if (grant.kind === "collection") add("whole-collection", 1, "Covers every NFT of this contract you hold");
  if (spender?.code === "contract" && spender.source === false) add("source-hidden", 1, "The spender has not published its source");
  if (spender?.code === "contract" && spender.source === null) add("source-unknown", 0, "Could not check whether the source is published");
  if (input.bornDaysAgo !== null && input.bornDaysAgo < LIMITS.newDays) add("new-contract", 1, `The spender was deployed ${days(input.bornDaysAgo)}`);
  if (input.setDaysAgo !== null && input.setDaysAgo > LIMITS.oldDays) add("old", 1, `Set ${days(input.setDaysAgo)}`);
  if (reachUsd !== null && reachUsd >= LIMITS.highUsd) add("value-high", 2, `About ${usd(reachUsd)} within reach now`);
  else if (reachUsd !== null && reachUsd >= LIMITS.someUsd) add("value-some", 1, `About ${usd(reachUsd)} within reach now`);
  else if (reachUsd === null && !facts?.feed && facts?.balance && BigInt(facts.balance) > 0n) add("value-unpriced", 0, "You hold this now; there is no price feed to value it");
  if (live.state === "open" && live.gate === "0") add("blocked-now", 0, "Dormant: Permit2 has no approval for this token now, so this one cannot be used until it gets one");

  if (live.state === "open" && !facts) add("token-unread", 0, "The token itself has not been read");

  // Money within reach that could not be worked out: the balance, or the price of a token that has one.
  const blind = live.state === "open" && (grant.kind === "token" || grant.kind === "permit2") && facts !== undefined && (units === null || (Boolean(facts.feed) && units > 0n && reachUsd === null));
  if (blind) add("value-unread", 0, units === null ? "Your balance could not be read" : "The price could not be read just now");

  const total = reasons.reduce((n, r) => n + r.weight, 0);
  reasons.sort((a, b) => b.weight - a.weight);
  // What was not read can only make a label worse, so without it there is no lower label. Enough bad facts are enough, though.
  const unread = live.state === "open" && (!spender?.code || !facts || blind);
  const level = total >= 3 ? "high" : unread ? "unrated" : total >= 1 || reasons.some((r) => r.id === "source-unknown") ? "review" : "fewer";
  return { level, reasons, reachUsd };
}

export const usd = (n: number) => (n > 0 && n < 0.01 ? "<$0.01" : `$${n.toLocaleString("en-US", { maximumFractionDigits: n < 100 ? 2 : 0 })}`);
/** Dates come from a few known blocks, so they are close but not exact. */
export const days = (n: number) => (n < 1 ? "within the last day" : n < 1.5 ? "about 1 day ago" : `about ${Math.round(n)} days ago`);
