/**
 * One reading for everybody: a value is kept for `ttlMs`, and while it is being read again all callers wait for that one reading.
 * However many requests arrive at once, the source is asked once per period. `read` must not throw; a throw reaches the callers and nothing is kept.
 */
export function shared<T>(ttlMs: number, read: () => Promise<T>, now: () => number = Date.now): () => Promise<T> {
  let kept: { at: number; value: T } | null = null;
  let running: Promise<T> | null = null;
  return () => {
    if (kept && now() - kept.at <= ttlMs) return Promise.resolve(kept.value);
    running ??= read()
      .then((value) => {
        kept = { at: now(), value };
        return value;
      })
      .finally(() => {
        running = null;
      });
    return running;
  };
}
