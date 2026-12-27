import { EVENT, SPAN_ANY_CONTRACT, SPAN_ONE_CONTRACT } from "@/config/chain";
import { topicOf } from "./events";
import type { ChainNode } from "./node";
import { addTransfers, type Contact, type Transfer } from "./recipient";
import type { RawLog } from "./types";

/* Who a wallet has dealt with, from token transfer events. Plain ETH transfers leave no event, so they are not in here. */

export function transferOf(l: RawLog): Transfer | null {
  if (l.topics[0] !== EVENT.transfer || l.topics.length < 3) return null;
  const at = (t: string) => `0x${t.slice(-40)}`.toLowerCase();
  const amount = l.topics.length === 4 ? 1n : /^0x[0-9a-fA-F]{64}/.test(l.data) ? BigInt(l.data.slice(0, 66)) : null;
  return amount === null ? null : { from: at(l.topics[1]), to: at(l.topics[2]), amount, block: Number(BigInt(l.blockNumber)), token: l.address.toLowerCase(), tx: l.transactionHash };
}

export type Past = {
  contacts: Map<string, Contact>;
  /** Token contracts whose whole history for this wallet was read. */
  tokensRead: string[];
  /** Newest blocks in which every contract was read. */
  recentBlocks: number;
  steps: { done: number; total: number };
  /** Blocks with more events than the node will list. */
  full: number;
  problem: string | null;
};

/** Reads the transfers of `tokens` over the whole chain, then every contract over the newest `recent` windows. `start` holds events that are known already. */
export async function readPast(node: ChainNode, me: string, head: number, tokens: string[], recent: number, emit: (p: Past) => void, start: RawLog[] = []): Promise<Past> {
  const spans = Math.ceil((head + 1) / SPAN_ONE_CONTRACT);
  const past: Past = { contacts: new Map(), tokensRead: [], recentBlocks: 0, steps: { done: 0, total: 2 * (tokens.length * spans + recent) }, full: 0, problem: null };
  const mine = topicOf(me);
  const sides = [[EVENT.transfer, mine], [EVENT.transfer, null, mine]];
  // Self-sent transfers match both sides; the pair of block and log number keeps each event counted once.
  const seen = new Set<string>();
  const take = (logs: RawLog[]) => {
    const fresh = logs.filter((l) => {
      const id = `${Number(l.blockNumber)}:${Number(l.logIndex)}`;
      return seen.has(id) ? false : Boolean(seen.add(id));
    });
    addTransfers(past.contacts, me, fresh.map(transferOf).filter((t): t is Transfer => t !== null));
  };
  const skip = () => void past.full++;
  take(start);
  try {
    for (const address of tokens) {
      for (let hi = head; hi >= 0; hi -= SPAN_ONE_CONTRACT) {
        await Promise.all(sides.map((topics) => node.eachPart({ address, topics }, [Math.max(0, hi - SPAN_ONE_CONTRACT + 1), hi], take, skip).then(() => void past.steps.done++)));
        emit(past);
      }
      past.tokensRead.push(address);
    }
    for (let i = 0; i < recent; i++) {
      const hi = head - i * SPAN_ANY_CONTRACT;
      if (hi < 0) break;
      const lo = Math.max(0, hi - SPAN_ANY_CONTRACT + 1);
      await Promise.all(sides.map((topics) => node.eachPart({ topics }, [lo, hi], take, skip).then(() => void past.steps.done++)));
      past.recentBlocks = head - lo + 1;
      emit(past);
    }
  } catch (e) {
    past.problem = e instanceof Error ? e.message : "The chain stopped answering.";
  }
  emit(past);
  return past;
}
