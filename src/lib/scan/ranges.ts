import type { Range } from "./types";

/* Block ranges that were really read. Always sorted, never touching, both ends included. */

export function addRange(list: Range[], add: Range): Range[] {
  if (!(add[0] <= add[1])) return list;
  const out: Range[] = [];
  let [lo, hi] = add;
  for (const [a, b] of list) {
    if (b < lo - 1 || a > hi + 1) out.push([a, b]);
    else [lo, hi] = [Math.min(lo, a), Math.max(hi, b)];
  }
  out.push([lo, hi]);
  return out.sort((x, y) => x[0] - y[0]);
}

/** What is missing from [from, to], newest first. */
export function gaps(list: Range[], from: number, to: number): Range[] {
  const out: Range[] = [];
  let at = from;
  for (const [a, b] of list) {
    if (b < at) continue;
    if (a > to) break;
    if (a > at) out.push([at, a - 1]);
    at = Math.max(at, b + 1);
  }
  if (at <= to) out.push([at, to]);
  return out.reverse();
}

export const size = (list: Range[]) => list.reduce((n, [a, b]) => n + b - a + 1, 0);

/** Share of [0, head] that was read. Rounded down, so 100 is only shown when nothing is missing. */
export function percentRead(list: Range[], head: number): number {
  const missing = size(gaps(list, 0, head));
  if (missing === 0) return 100;
  return Math.min(99.9, Math.floor(((head + 1 - missing) / (head + 1)) * 1000) / 10);
}

/** The newest part of the first gap, at most `span` blocks. */
export function nextWindow(list: Range[], head: number, span: number): Range | null {
  const gap = gaps(list, 0, head)[0];
  return gap ? [Math.max(gap[0], gap[1] - span + 1), gap[1]] : null;
}
