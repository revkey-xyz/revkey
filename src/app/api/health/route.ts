import { ok } from "@/lib/server/respond";
import { rpc } from "@/lib/feeds/rpc";
import { getStore } from "@/lib/server/store";
import { shared } from "@/lib/shared";

export const dynamic = "force-dynamic";

/* Read once per period for all callers together, so the host's own check is never refused. */
const readChain = shared(15_000, async () => {
  try {
    return { ok: true, block: Number(BigInt(await rpc<string>("eth_blockNumber", []))) as number | null };
  } catch {
    return { ok: false, block: null };
  }
});

/** The page server is healthy even while the chain is not reachable; the body says which. */
export async function GET() {
  return ok({ ok: true, chain: await readChain(), eventIndex: process.env.BLOCKSCOUT_API_KEY ? "configured" : "not configured", counters: getStore() ? "shared store" : "memory of this process" });
}
