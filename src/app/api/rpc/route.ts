import { NextResponse } from "next/server";
import { RpcError, rpc } from "@/lib/feeds/rpc";
import { NO_GAS, TOO_LONG } from "@/lib/feeds/rpc-errors";
import { readCapped } from "@/lib/guard";
import { clientIp } from "@/lib/netkey";
import { spend } from "@/lib/ratelimit";
import { BUDGET, MAX_BODY, check, type Call } from "@/lib/relay";
import { publicError } from "@/lib/server/public-error";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
const say = (status: number, body: unknown) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

/** Read relay for visitors whose network blocks the chain's public address. The body is never stored and never logged. */
export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return say(413, { error: "Request too large." });
  const text = await readCapped(request, MAX_BODY).catch(() => "");
  if (text === null) return say(413, { error: "Request too large." });
  let call: Call;
  try {
    call = JSON.parse(text) as Call;
  } catch {
    return say(400, { error: "Invalid JSON." });
  }
  const checked = check(call);
  if ("error" in checked) return say(400, { error: checked.error });
  const store = getStore();
  if (!(await spend(store, "rpc", clientIp(request), checked.units, BUDGET.units, BUDGET.windowSec, { aggregate: true }))) return say(429, { error: "Too many requests." });
  if (!(await spend(store, "rpc-site", "all", checked.units, BUDGET.siteUnits, BUDGET.windowSec))) return say(429, { error: "Too many requests." });
  const id = typeof call.id === "number" ? call.id : 1;
  try {
    return say(200, { jsonrpc: "2.0", id, result: await rpc<unknown>(call.method, checked.params) });
  } catch (e) {
    if (e instanceof RpcError && e.revert) return say(200, { jsonrpc: "2.0", id, error: { code: 3, message: "execution reverted" } });
    if (e instanceof RpcError && e.message === TOO_LONG) return say(200, { jsonrpc: "2.0", id, error: { code: -32005, message: TOO_LONG } });
    if (e instanceof RpcError && e.message === NO_GAS) return say(200, { jsonrpc: "2.0", id, error: { code: -32000, message: NO_GAS } });
    if (e instanceof RpcError && e.status === 429) return say(429, { error: "Too many requests." });
    publicError("relay", e);
    return say(502, { error: "The chain did not answer." });
  }
}
