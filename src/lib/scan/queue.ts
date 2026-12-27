import { isKnownToken } from "./names";
import type { Call } from "./revoke";
import { PERMIT2 } from "@/config/chain";

/*
 * Working through several revokes. The contracts in the list can be hostile: spam puts them there. One that refuses, lies or
 * burns gas must only ever fail for itself, so the queue marks it and goes on. It ends early only when the visitor or the wallet
 * stops it, or when a transaction was sent and nobody can say what became of it.
 */
export type State = "waiting" | "wallet" | "sent" | "closed" | "still open" | "no answer" | "unknown" | "refused" | "failed";
export type Step = { state: State; tx?: string; note?: string };
export const WORD: Record<State, string> = {
  waiting: "Not sent", wallet: "Check your wallet", sent: "Sent, waiting for the chain", closed: "Closed, confirmed by the contract", "still open": "Still open",
  "no answer": "Sent, but the contract does not say", unknown: "Outcome not known yet", refused: "Refused by its contract", failed: "Not done",
};

/** What the contracts say about the approvals of one call afterwards. */
export type Answer = "closed" | "still open" | "no answer" | "unknown";
export type Tools = {
  send: (call: Call) => Promise<string>;
  receipt: (tx: string) => Promise<{ ok: boolean } | null>;
  ask: (keys: string[]) => Promise<Answer>;
  mark: (i: number, step: Step) => void;
  /** Whether the chain still answers. Tells a contract that chokes the node from a chain that cannot be reached. */
  alive: () => Promise<boolean>;
  /** Sorts an error of `send`: the contract refused, the visitor or wallet ended it, or something else went wrong. */
  sort: (e: unknown) => "refused" | "stop" | "other";
};

const CHOKES = "The chain gives no answer about this contract, although it answers otherwise.";
const FAILED = "The transaction was included but failed.";

/** Known tokens and Permit2 first, so that nothing doubtful stands in front of what matters most. */
export const calmFirst = (calls: Call[]) => {
  const rank = (c: Call) => (c.to === PERMIT2 || isKnownToken(c.to) ? 0 : 1);
  return [...calls].sort((a, b) => rank(a) - rank(b));
};

/** Sends one after another. Returns why it ended early, or null when every call had its turn. */
export async function inTurn(calls: Call[], skip: (i: number) => boolean, t: Tools): Promise<string | null> {
  for (let i = 0; i < calls.length; i++) {
    if (skip(i)) continue;
    const rest = i + 1 < calls.length ? " The ones after it were not sent." : "";
    t.mark(i, { state: "wallet" });
    let tx: string;
    try {
      tx = await t.send(calls[i]);
    } catch (e) {
      const kind = t.sort(e);
      const up = kind !== "other" || (await t.alive());
      t.mark(i, { state: kind === "refused" ? "refused" : "failed", note: kind === "other" && up ? `${(e as Error).message} ${CHOKES}` : (e as Error).message });
      if (kind === "stop") return `Stopped at call ${i + 1}.${rest}`;
      // A contract that says no, or that no node can deal with, is no reason to stop. A chain out of reach is.
      if (!up) return `Stopped at call ${i + 1}, because the chain cannot be reached.${rest}`;
      continue;
    }
    t.mark(i, { state: "sent", tx });
    const receipt = await t.receipt(tx);
    if (!receipt) {
      t.mark(i, { state: "unknown", tx, note: "The chain has not reported this transaction yet. Look at it in the explorer before sending it again." });
      return `Stopped at call ${i + 1}, because its outcome is not known.${rest}`;
    }
    t.mark(i, await outcome(calls[i], tx, receipt.ok, t));
  }
  return null;
}

/** The receipt is not the proof: the contract's own answer is. */
export async function outcome(call: Call, tx: string | undefined, ok: boolean, t: Pick<Tools, "ask">, found = true): Promise<Step> {
  const state = await t.ask(call.closes).catch(() => "unknown" as const);
  // A wallet can name a transaction that does not exist. Then nothing "went through", and the contract is not to blame.
  if (!found && state !== "closed") return { state, note: "Your wallet reported a transaction, but no such transaction was found on the chain, so it was probably not sent." };
  const note = !ok && state !== "closed" ? FAILED : state === "still open" && !tx ? "Your wallet named no transaction for this one, so it was probably not sent." : state === "still open" ? "The transaction went through, yet the contract keeps the right open. Its own code decides that, and nothing here can change it." : state === "unknown" ? "The chain did not answer the question whether the right is gone." : undefined;
  return { state, tx, note };
}

/** Tries every call before a group is formed. One call that must fail would take all the others down with it. */
export async function fitForGroup(calls: Call[], skip: (i: number) => boolean, attempt: (call: Call) => Promise<void>, t: Pick<Tools, "mark" | "sort" | "alive">): Promise<{ fit: number[]; stop: string | null }> {
  const fit: number[] = [];
  for (let i = 0; i < calls.length; i++) {
    if (skip(i)) continue;
    try {
      await attempt(calls[i]);
      fit.push(i);
    } catch (e) {
      const kind = t.sort(e);
      if (kind === "stop") return { fit: [], stop: (e as Error).message };
      if (kind === "other" && !(await t.alive())) return { fit: [], stop: "The chain did not answer, so nothing was sent." };
      t.mark(i, kind === "refused" ? { state: "refused", note: `${(e as Error).message} Left out of the group.` } : { state: "failed", note: "It could not be tried beforehand, so it was left out of the group." });
    }
  }
  return { fit, stop: null };
}

/** "4 closed, 1 refused by its contract". */
export function tally(steps: (Step | undefined)[]): string {
  const say: [State[], string][] = [[["closed"], "closed"], [["refused"], "refused by its contract"], [["still open"], "still open"], [["no answer"], "sent without an answer from the contract"], [["unknown"], "not known yet"], [["failed"], "not done"], [["waiting", "wallet", "sent"], "not sent"]];
  return say.map(([of, words]) => [steps.filter((s) => of.includes(s?.state ?? "waiting")).length, words] as const).filter(([n]) => n > 0).map(([n, w]) => `${n} ${w}`).join(", ");
}
