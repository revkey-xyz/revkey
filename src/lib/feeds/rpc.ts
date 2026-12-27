import "server-only";
import { readCappedResponse } from "@/lib/server/capped";
import { endpoints } from "@/lib/feeds/endpoints";
import { GENERIC_REFUSAL, TOO_LONG, upstreamError } from "@/lib/feeds/rpc-errors";

/*
 * JSON-RPC reads from the server against Robinhood Chain. The configured endpoint is tried first,
 * then the public fallbacks. Reads only: nothing here signs or sends a transaction.
 *
 * Error rule (the browser sees these through /api/rpc): only a real revert (code 3 or a "revert" message) is passed on, with its
 * revert data (fixed message, validated hex). Any other upstream error is reported with a fixed message, never the node's own
 * words, which can carry the provider URL or key. See rpc-errors.ts.
 */

export class RpcError extends Error {
  constructor(message: string, readonly revert = false, readonly data: string | null = null, readonly status = 0, readonly final = false) {
    super(message);
  }
}

const isLocal = (url: string) => /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/.test(url);
const timeoutFor = (url: string, live: number) => (isLocal(url) ? 45_000 : live);
const BUSY_RETRIES = [500, 1500, 3500];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const MAX_RESPONSE_BYTES = 8_000_000;
const preferred = { state: 0, history: 0 };
/** Upstream calls one request may cause, over all endpoints and retries together. */
export const MAX_ATTEMPTS = 6;
type Attempts = { left: number };

/**
 * A JSON-RPC answer whose error is a rate limit (code 429 or "too many requests"). A revert never is: its text is written by
 * whoever wrote the contract, and "rate limit" in it must not make this server ask again and again.
 */
export function isBusyBody(body: unknown): boolean {
  const e = (body as { error?: { code?: number; message?: unknown; data?: unknown } } | null)?.error;
  if (!e) return false;
  const text = typeof e.message === "string" ? e.message : "";
  const reverted = e.code === 3 || (typeof e.data === "string" && e.data.startsWith("0x")) || /^\s*execution reverted/i.test(text);
  return !reverted && (e.code === 429 || /too many requests|rate limit/i.test(text));
}

async function post(url: string, body: unknown, maxBytes = MAX_RESPONSE_BYTES) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutFor(url, 9_000));
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store", signal: ctrl.signal });
    if (!res.ok || !res.body) {
      if (res.body) await res.body.cancel().catch(() => undefined);
      throw new RpcError(`RPC HTTP ${res.status}`, false, null, res.status);
    }
    const text = await readCappedResponse(res, maxBytes);
    if (text === null) {
      ctrl.abort();
      throw new RpcError(TOO_LONG, false, null, 0, true);
    }
    const parsed = JSON.parse(text);
    if (isBusyBody(parsed)) throw new RpcError("RPC 429", false, null, 429);
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

/** Retries a busy endpoint, but always keeps one attempt for each endpoint that has not been asked yet (`after`). */
async function postPatient(url: string, body: unknown, attempts: Attempts, after: number, maxBytes?: number) {
  for (let k = 0; ; k++) {
    if (attempts.left <= 0) throw new RpcError(GENERIC_REFUSAL);
    attempts.left--;
    try {
      return await post(url, body, maxBytes);
    } catch (e) {
      if (!(e instanceof RpcError && e.status === 429) || k >= BUSY_RETRIES.length || attempts.left <= after) throw e;
      await sleep(BUSY_RETRIES[k] + Math.floor(Math.random() * 200));
    }
  }
}

export async function rpc<T>(method: string, params: unknown[], maxBytes?: number): Promise<T> {
  const list = endpoints(method === "eth_getLogs" ? "history" : "state");
  const kind = method === "eth_getLogs" ? "history" : "state";
  const attempts: Attempts = { left: MAX_ATTEMPTS };
  let last: unknown;
  let busy = false;
  for (let n = 0; n < list.length; n++) {
    const i = (preferred[kind] + n) % list.length;
    try {
      const body = (await postPatient(list[i], { jsonrpc: "2.0", id: 1, method, params }, attempts, list.length - n - 1, maxBytes)) as {
        result?: T;
        error?: { message?: string; code?: number; data?: unknown };
      };
      if (body.error) throw upstreamError(body.error, RpcError, method);
      preferred[kind] = i;
      return body.result as T;
    } catch (error) {
      if (error instanceof RpcError && (error.revert || error.final)) throw error;
      busy ||= error instanceof RpcError && error.status === 429;
      last = error;
    }
  }
  if (busy) throw new RpcError("RPC 429", false, null, 429);
  throw last instanceof RpcError && last.message === GENERIC_REFUSAL ? last : new RpcError(GENERIC_REFUSAL);
}

