import { AtLimit, ROOM, TooLarge, type Get, type Room } from "./event-index";

/*
 * What asking the event index may cost. The free plan gives 100,000 credits a day and 5 requests per second, and each request costs
 * 20 credits (documentation read on 27 December 2026). The day's allowance is shared by everybody, so no network may take more
 * than a tenth of it and no single search more than PER_SEARCH.
 */
export const REQUESTS_PER_DAY = 4_500;
export const PER_NETWORK = 450;
export const PER_SEARCH = 40;

/** Bytes of one answer. */
export const MOST_ANSWER = 3_000_000;

export type Allowance = {
  /** True while this visitor's network is within its share. Asked first, so that refused requests cost the others nothing. */
  network: () => Promise<boolean>;
  /** True while the site is within its allowance for the day. */
  site: () => Promise<boolean>;
};
type Options = { fetcher?: typeof fetch; read: (res: Response, max: number) => Promise<string | null>; sleep?: (ms: number) => Promise<void>; now?: () => number; ms?: number };

/** One reader per search. Every upstream request is paid for, retries included. */
export function indexReader(key: string, may: Allowance, o: Options): Get {
  const now = o.now ?? Date.now;
  const end = now() + (o.ms ?? 45_000);
  let used = 0;
  let text = 0;
  const once = async (url: string, room?: Room) => {
    // What was read in time still counts, so this is a limit and not a failure.
    if (now() > end) throw new AtLimit("index: took too long");
    if (room && (room.text <= 0 || --room.requests < 0)) throw new AtLimit("index: this kind has had its part");
    if (text >= ROOM.text || ++used > PER_SEARCH || !(await may.network()) || !(await may.site())) throw new AtLimit("index: limit reached");
    return (o.fetcher ?? fetch)(url, { cache: "no-store", signal: AbortSignal.timeout(20_000), headers: { accept: "application/json", authorization: `Bearer ${key}` } });
  };
  return async (url, room) => {
    let res = await once(url, room);
    if (res.status === 429) {
      // Too many visitors within the same second.
      await res.body?.cancel().catch(() => undefined);
      await (o.sleep ? o.sleep(1_100) : new Promise((r) => setTimeout(r, 1_100)));
      res = await once(url, room);
    }
    if (!res.ok) throw new Error(`index: HTTP ${res.status}`);
    const most = Math.min(MOST_ANSWER, room?.text ?? MOST_ANSWER);
    const body = await o.read(res, most);
    // An answer that was cut off for its length has cost as much as the longest one.
    const size = body === null ? most : body.length;
    text += size;
    if (room) room.text -= size;
    if (body === null) throw new TooLarge("index: too large");
    return JSON.parse(body);
  };
}
