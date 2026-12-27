import { readCappedResponse } from "@/lib/server/capped";
import { AtLimit, approvalsFromIndex, transfersFromIndex } from "@/lib/server/event-index";
import { PER_NETWORK, REQUESTS_PER_DAY, indexReader } from "@/lib/server/index-reader";
import { ok, refuse } from "@/lib/server/respond";
import { publicError } from "@/lib/server/public-error";
import { getStore } from "@/lib/server/store";
import { allowNetwork, allowPublic, badBody, readJson } from "@/lib/guard";
import { spend } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

const DAY = 86_400;

/** Whole-history event search for one wallet. The address arrives in the body, is passed to Blockscout, and is neither stored nor logged. */
export async function POST(request: Request) {
  const key = process.env.BLOCKSCOUT_API_KEY;
  const body = await readJson<{ wallet?: unknown; head?: unknown; want?: unknown }>(request);
  if (!body || typeof body.wallet !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(body.wallet) || !Number.isSafeInteger(body.head) || (body.head as number) < 0) return badBody();
  if (!key) return ok({ state: "off" });
  const store = getStore();
  // The page says "limit" and reads the chain itself; an error would look like an outage.
  if (!(await allowPublic(store, request, "index", 6, 40))) return ok({ state: "limit" });
  const get = indexReader(key, {
    network: () => allowNetwork(store, request, "index-day", PER_NETWORK, DAY),
    site: () => spend(store, "index-day", "all", 1, REQUESTS_PER_DAY, DAY),
  }, { read: readCappedResponse });
  try {
    const run = body.want === "transfers" ? transfersFromIndex : approvalsFromIndex;
    return ok(await run(get, body.wallet, body.head as number));
  } catch (e) {
    if (e instanceof AtLimit) return ok({ state: "limit" });
    publicError("index", e);
    return refuse(502, "The event index did not answer.");
  }
}
