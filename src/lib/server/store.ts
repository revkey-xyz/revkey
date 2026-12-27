import "server-only";

/*
 * Counters for rate limits, kept in a Redis-compatible REST store:
 *   KV_REST_API_URL + KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)
 * Every key starts with "revkey:" (or STORE_KEY_PREFIX). Nothing else is ever written: no pasted address, no result, no wallet.
 * Without a store the counters live in the memory of this process (see ratelimit.ts).
 */
export type Store = { incrByEx: (key: string, by: number, ttl: number) => Promise<number> };

function rest(url: string, token: string, prefix: string): Store {
  return {
    async incrByEx(key, by, ttl) {
      const res = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify([["INCRBY", prefix + key, String(by)], ["EXPIRE", prefix + key, String(ttl), "NX"]]),
        cache: "no-store",
        signal: AbortSignal.timeout(5_000),
      });
      if (!res.ok) throw new Error(`Store ${res.status}`);
      const out = (await res.json()) as { result?: unknown; error?: string }[];
      if (out[0]?.error || typeof out[0]?.result !== "number") throw new Error("Store refused");
      return out[0].result;
    },
  };
}

const g = globalThis as typeof globalThis & { __revkeyStore?: Store | null };

export function getStore(): Store | null {
  if (g.__revkeyStore !== undefined) return g.__revkeyStore;
  const e = process.env;
  const url = e.KV_REST_API_URL || e.UPSTASH_REDIS_REST_URL;
  const token = e.KV_REST_API_TOKEN || e.UPSTASH_REDIS_REST_TOKEN;
  return (g.__revkeyStore = url && token ? rest(url, token, e.STORE_KEY_PREFIX || "revkey:") : null);
}
