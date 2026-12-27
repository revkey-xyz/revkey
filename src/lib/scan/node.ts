import type { Range, RawLog } from "./types";

/*
 * Reads from the chain, in the browser. The one rule of this file: a read that did not work is an error, never an empty answer.
 *   Busy      the node asked us to slow down and kept doing so
 *   TooMany   the answer would be too long; ask for fewer blocks
 *   Down      no endpoint gave a usable answer
 *   Slow      no answer within the time limit
 *   Refused   the contract itself refused the call (a revert), or used up all the gas of the group it was asked in
 */
export class Busy extends Error {}
export class TooMany extends Error {}
export class Down extends Error {}
/** No answer at all: offline, blocked, or a refusal the browser may not look into. */
export class Unreachable extends Down {}
export class Slow extends Down {}
export class Refused extends Error {}
export class Stopped extends Error {}

export const TOO_MANY = /exceeds? (the )?(limit|max)|more than \d+ (logs|results)|too many (logs|results)|too large|response size|timed? ?out/i;
const BUSY = /too many requests|rate limit/i;
/** What nodes say when the called contracts, not the node, are the reason that a call has no answer. */
export const SPENT = /out of gas|gas (limit|allowance)? ?exceed|exceeds? (the )?(gas|block gas)|gas uint64 overflow|execution (aborted|timeout)|stack (limit|overflow)|too large|response size/i;

type Body = { result?: unknown; error?: { code?: number; message?: string; data?: unknown } | string };
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
export type NodeOptions = {
  /** Endpoints that keep the whole event history, best first. */
  history: string[];
  /** Endpoints for reads of the present state. */
  state: string[];
  fetcher?: Fetcher;
  sleep?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
  /** How often a busy endpoint is asked again. */
  patience?: number;
};

export class ChainNode {
  /** Requests answered, and since when, for an honest estimate of the time left. */
  answered = 0;
  slowed = 0;
  /** Contracts that used up a whole group's gas on their own, and how often. They are not given many chances. */
  readonly greedy = new Map<string, number>();
  /** Contracts about which the node gave no answer while it answered other questions, and how often. */
  readonly mute = new Map<string, number>();
  private quietUntil = 0;
  /** Milliseconds between two requests. Zero until the node first turns one away, then found by trying. */
  private gap = 0;
  private nextTurn = 0;
  private gapSet = 0;
  private readonly heard = new Set<string>();
  private best = { history: 0, state: 0 };
  constructor(private readonly o: NodeOptions) {}

  private sleep(ms: number) {
    return this.o.sleep ? this.o.sleep(ms) : new Promise<void>((r) => setTimeout(r, ms));
  }

  /** A pause that a stop does not have to wait for in tests. */
  rest(ms: number) {
    return this.sleep(ms);
  }

  /** Asking slower after the first refusal finishes sooner than asking at full speed and being refused again and again. */
  private async turn() {
    if (!this.gap) return;
    const now = Date.now();
    const at = Math.max(now, this.nextTurn);
    this.nextTurn = at + this.gap;
    if (at > now) await this.sleep(at - now);
  }
  private slower() {
    this.slowed++;
    // Requests that were already on their way are refused together: that counts once.
    if (Date.now() - this.gapSet < 2_000) return;
    this.gapSet = Date.now();
    this.gap = Math.min(2_500, Math.max(300, this.gap * 1.5));
  }

  private async once(url: string, method: string, params: unknown[]): Promise<unknown> {
    let res: Response;
    // A group of calls has a gas limit and is done in well under a second; an event search may take long.
    const timeout = AbortSignal.timeout(method === "eth_call" ? 12_000 : 30_000);
    try {
      res = await (this.o.fetcher ?? fetch)(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        cache: "no-store",
        signal: this.o.signal ? AbortSignal.any([this.o.signal, timeout]) : timeout,
      });
    } catch {
      if (this.o.signal?.aborted) throw new Stopped("Stopped.");
      if (timeout.aborted) throw new Slow("The node took too long.");
      throw new Unreachable("The chain could not be reached.");
    }
    if (res.status === 429) throw new Busy("The node is busy.");
    let body: Body;
    try {
      body = (await res.json()) as Body;
    } catch {
      if (this.o.signal?.aborted) throw new Stopped("Stopped.");
      if (timeout.aborted) throw new Slow("The node took too long.");
      throw new Down(`The node answered with something unreadable (HTTP ${res.status}).`);
    }
    if (!body || typeof body !== "object") throw new Down("The node gave an empty answer.");
    const e = typeof body.error === "string" ? { message: body.error } : body.error;
    if (e) {
      const text = String(e.message ?? "");
      if (e.code === 3 || /execution reverted/i.test(text)) throw new Refused("The contract refused the call.");
      if (method === "eth_call" && SPENT.test(text)) throw new Refused("The call used more than the node allows.");
      if (e.code === 429 || BUSY.test(text)) throw new Busy("The node is busy.");
      if (method === "eth_getLogs" && TOO_MANY.test(text)) throw new TooMany(text.slice(0, 160));
      throw new Down(`The node refused the read: ${text.slice(0, 160) || "no reason given"}`);
    }
    if (body.result === undefined || body.result === null) throw new Down("The node gave no result.");
    this.answered++;
    return body.result;
  }

  async read<T>(method: string, params: unknown[], kind: "history" | "state" = "state"): Promise<T> {
    const urls = this.o[kind];
    const patience = this.o.patience ?? 14;
    let last: Error = new Down("No endpoint is set.");
    for (let n = 0; n < urls.length; n++) {
      const i = (this.best[kind] + n) % urls.length;
      let hiccups = 0;
      for (let k = 0; k <= patience; k++) {
        if (this.o.signal?.aborted) throw new Stopped("Stopped.");
        const wait = this.quietUntil - Date.now();
        if (wait > 0) await this.sleep(wait);
        await this.turn();
        try {
          const out = (await this.once(urls[i], method, params)) as T;
          this.best[kind] = i;
          this.heard.add(urls[i]);
          if (this.gap) this.gap = Math.max(200, this.gap * 0.99);
          return out;
        } catch (e) {
          if (e instanceof Refused || e instanceof TooMany || e instanceof Stopped) throw e;
          last = e as Error;
          // Behind its shield the public node sometimes turns requests away without the headers a browser needs to read the reason.
          // From an endpoint that answered before, that is a request to slow down, not an outage.
          if (e instanceof Busy || (e instanceof Unreachable && this.heard.has(urls[i]) && k < 7)) {
            this.slower();
            // Everyone using this node waits, a little longer each time, with some spread.
            const pause = Math.min(6_000, 500 * 1.35 ** k) * (0.8 + Math.random() * 0.4);
            this.quietUntil = Math.max(this.quietUntil, Date.now() + pause);
            await this.sleep(pause * Math.random());
          } else if (e instanceof Slow || ++hiccups >= 2) break;
          else await this.sleep(400);
        }
      }
    }
    throw last;
  }

  async head(): Promise<number> {
    const hex = await this.read<string>("eth_blockNumber", []);
    if (!/^0x[0-9a-f]+$/i.test(hex)) throw new Down("The node gave no block number.");
    return Number(BigInt(hex));
  }

  /** Events for one range. Throws when the answer is not a list of events that fit the question. */
  async logs(filter: { address?: string; topics: (string | string[] | null)[] }, [from, to]: Range): Promise<RawLog[]> {
    const list = await this.read<RawLog[]>("eth_getLogs", [{ ...filter, fromBlock: `0x${from.toString(16)}`, toBlock: `0x${to.toString(16)}` }], "history");
    if (!Array.isArray(list)) throw new Down("The node did not answer with a list of events.");
    for (const l of list) {
      const n = Number(BigInt(l.blockNumber));
      const fits = filter.topics.every((t, i) => t === null || (Array.isArray(t) ? t : [t]).includes(l.topics[i]?.toLowerCase()));
      if (!(n >= from && n <= to) || !fits || (filter.address && l.address.toLowerCase() !== filter.address.toLowerCase())) throw new Down("The node answered a different question.");
    }
    return list;
  }

  /** A block that is too full for one answer, one kind of event at a time. Null when even that is too much. */
  private async oneBlock(filter: { address?: string; topics: (string | string[] | null)[] }, block: number): Promise<RawLog[] | null> {
    const [first, ...rest] = filter.topics;
    if (!Array.isArray(first) || first.length < 2) return null;
    const logs: RawLog[] = [];
    try {
      for (const t of first) logs.push(...(await this.logs({ ...filter, topics: [t, ...rest] }, [block, block])));
      return logs;
    } catch (e) {
      if (e instanceof TooMany) return null;
      throw e;
    }
  }

  /**
   * Reads a whole range, cutting it in halves while the answer is too long. `done` runs after each part that was really read.
   * Anybody can fill one block with more events than a node will list. `skip` is told about such a block, and the reading goes on;
   * without it the block is an error.
   */
  async eachPart(filter: { address?: string; topics: (string | string[] | null)[] }, range: Range, done: (logs: RawLog[], part: Range) => void, skip?: (block: number) => void): Promise<void> {
    const todo: Range[] = [range];
    while (todo.length) {
      const [a, b] = todo.pop()!;
      try {
        done(await this.logs(filter, [a, b]), [a, b]);
      } catch (e) {
        // No answer in time over many blocks is mostly too much work for one request.
        if (!(e instanceof TooMany) && !(e instanceof Slow && b - a >= 500)) throw e;
        if (a === b) {
          const logs = await this.oneBlock(filter, a);
          if (logs) done(logs, [a, a]);
          else if (skip) skip(a);
          else throw e;
          continue;
        }
        const middle = a + Math.floor((b - a) / 2);
        todo.push([a, middle], [middle + 1, b]);
      }
    }
  }
}
