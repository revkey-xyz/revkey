import { cleanText } from "./names";
import type { ChainNode } from "./node";
import type { SpenderFacts } from "./types";

/* What can be learned about a spender: is it a contract, and has anybody published its source. */

const SOURCIFY = "https://sourcify.dev/server/v2/contract/4663/";

export function codeKind(code: string): SpenderFacts["code"] {
  if (!/^0x([0-9a-f]{2})*$/i.test(code)) return null;
  if (code === "0x") return "wallet";
  return /^0xef0100[0-9a-f]{40}$/i.test(code) ? "delegated" : "contract";
}

/** Sourcify sees the spender's address (public data) and the visitor's network address, never the scanned wallet. */
export async function publishedSource(address: string, fetcher: typeof fetch = fetch): Promise<Pick<SpenderFacts, "source" | "sourceName" | "born">> {
  const none = { sourceName: null, born: null };
  try {
    const res = await fetcher(`${SOURCIFY}${address}?fields=compilation.name,deployment.blockNumber`, { signal: AbortSignal.timeout(12_000), referrerPolicy: "no-referrer" });
    if (res.status === 404) return { source: false, ...none };
    if (!res.ok) return { source: null, ...none };
    const j = (await res.json()) as { match?: string | null; compilation?: { name?: string }; deployment?: { blockNumber?: string | number | null } };
    if (!j.match) return { source: null, ...none };
    const born = Number(j.deployment?.blockNumber ?? NaN);
    return { source: true, sourceName: cleanText(String(j.compilation?.name ?? ""), 40) || null, born: Number.isSafeInteger(born) && born > 0 ? born : null };
  } catch {
    return { source: null, ...none };
  }
}

export async function spenderFacts(node: ChainNode, address: string, withSource = true): Promise<SpenderFacts> {
  const code = await node.read<string>("eth_getCode", [address, "latest"]).then(codeKind).catch(() => null);
  if (code !== "contract" || !withSource) return { code, source: null, sourceName: null, born: null };
  return { code, ...(await publishedSource(address)) };
}
