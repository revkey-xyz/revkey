/*
 * Read endpoints for Robinhood Chain: the configured RPC (ROBINHOOD_RPC_URL / NEXT_PUBLIC_ROBINHOOD_RPC_URL) first, then the
 * public ones. A local chain is used alone, never mixed with mainnet answers.
 */
const OFFICIAL = "https://rpc.mainnet.chain.robinhood.com";
/** Answers about the present only: it refuses old events, so it is never asked for them. */
const PRESENT_ONLY = "https://robinhood-rpc.publicnode.com";
const isLocal = (url: string) => /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/.test(url);

export function endpoints(kind: "state" | "history" = "state"): string[] {
  const own = process.env.ROBINHOOD_RPC_URL || process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL;
  if (own && isLocal(own)) return [own];
  return [own, OFFICIAL, kind === "state" ? PRESENT_ONLY : undefined].filter((u, i, all): u is string => Boolean(u) && all.indexOf(u) === i);
}
