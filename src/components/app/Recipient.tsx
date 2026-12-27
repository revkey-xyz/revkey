"use client";

import { useEffect, useRef, useState } from "react";
import { useWallet } from "@/components/wallet/WalletProvider";
import { explorerAddress, isAddress, shortAddress } from "@/config/brand";
import { USDG, WETH } from "@/config/chain";
import { codeKind } from "@/lib/scan/facts";
import { readPast, type Past } from "@/lib/scan/history";
import { contractFacts } from "@/lib/scan/live";
import { isDeadEnd, lookAlikes, olderNote, proveSent, spelling, type IndexUse, type LookAlike, type Proof } from "@/lib/scan/recipient";
import type { SpenderFacts } from "@/lib/scan/types";
import { askIndex, makeNode, type Session } from "./session";
import { units } from "./view";

/** Newest windows in which every token is read, after the whole history of the two main tokens. */
const RECENT = 12;
/** Resembling addresses shown at most. */
const TWINS = 5;
type Known = { code: SpenderFacts["code"]; token: string | null; sentTotal: number | null; eth: bigint | null };
type Check = { target: string; typed: string; me: string | null; known: Known | null; past: Past | null; asked: IndexUse; proofs: Record<string, Proof> | null; running: boolean };
type Mark = "stop" | "look" | "wait" | "note";

export function Recipient({ s }: { s: Session }) {
  const wallet = useWallet();
  const mine = s.address ?? wallet.address?.toLowerCase() ?? "";
  const [me, setMe] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [check, setCheck] = useState<Check | null>(null);
  const run = useRef<AbortController | null>(null);
  /** Starts the approval scan again that was paused for a comparison. */
  const resume = useRef<(() => void) | null>(null);
  const goOn = () => {
    resume.current?.();
    resume.current = null;
  };
  useEffect(
    () => () => {
      run.current?.abort();
      goOn();
    },
    [],
  );
  const from = me ?? mine;
  /** A result belongs to the two addresses it was made for, so it goes as soon as one of them changes. */
  const forget = () => {
    run.current?.abort();
    run.current = null;
    setCheck(null);
    setError("");
    goOn();
  };

  async function start() {
    const typed = text.trim();
    const k = spelling(typed);
    if (k === "not-an-address") return setError("The recipient is not a whole address. It starts with 0x and has 42 characters.");
    if (from.trim() && !isAddress(from.trim())) return setError("Your own wallet address is not complete. Correct it, or leave it empty.");
    setError("");
    run.current?.abort();
    const stop = new AbortController();
    run.current = stop;
    const target = typed.toLowerCase();
    const owner = from.trim() ? from.trim().toLowerCase() : null;
    const node = makeNode(stop.signal);
    const live = () => run.current === stop && !stop.signal.aborted;
    const put = (part: Partial<Check>) => live() && setCheck((c) => (c ? { ...c, ...part } : c));
    resume.current ??= s.hold();
    setCheck({ target, typed, me: owner, known: null, past: null, asked: "no", proofs: null, running: true });

    const facts = (async () => {
      const [code, sent, eth] = await Promise.all([
        node.read<string>("eth_getCode", [target, "latest"]).then(codeKind).catch(() => null),
        node.read<string>("eth_getTransactionCount", [target, "latest"]).then(Number).catch(() => null),
        node.read<string>("eth_getBalance", [target, "latest"]).then(BigInt).catch(() => null),
      ]);
      let token: string | null = null;
      if (code === "contract") {
        const f = await contractFacts(node, owner ?? target, [target], Math.floor(Date.now() / 1000)).catch(() => ({}) as Awaited<ReturnType<typeof contractFacts>>);
        token = f[target]?.symbol || null;
      }
      put({ known: { code, token, sentTotal: sent, eth } });
    })();

    const history = (async () => {
      if (!owner) return;
      const head = await node.read<string>("eth_blockNumber", []).then(Number).catch(() => 0);
      const none: Past = { contacts: new Map(), tokensRead: [], recentBlocks: 0, steps: { done: 0, total: 1 }, full: 0, problem: null };
      if (!head) return void put({ past: { ...none, problem: "The chain did not answer." } });
      const index = await askIndex(owner, head, "transfers").catch(() => ({ state: "failed" as const }));
      // The index adds addresses to compare with. It never replaces what is read from the chain, because it may leave some out.
      const past = await readPast(node, owner, head, [USDG, WETH], RECENT, (p) => put({ past: { ...p } }), index.state === "ok" ? index.logs : []);
      put({ past: { ...past }, asked: index.state !== "ok" ? "no" : index.partial ? "part" : "yes" });
      // Who sent the tokens is read from the transactions, for this address and the ones it resembles.
      const proofs: Record<string, Proof> = {};
      for (const c of [past.contacts.get(target), ...lookAlikes(target, [...past.contacts.values()]).slice(0, TWINS)]) if (c) proofs[c.address] = await proveSent(node, owner, c);
      put({ proofs });
    })();
    await Promise.allSettled([facts, history]);
    put({ running: false });
    if (live()) goOn();
  }

  return (
    <div className="two two-b" style={{ marginTop: 0 }}>
      <section className="card">
        <h2>Compare before you send</h2>
        <p className="muted">Thieves create addresses that begin and end like one you use, then place them in your history with a tiny or empty transfer.</p>
        <form className="stack" noValidate onSubmit={(e) => (e.preventDefault(), void start())}>
          <label>Address you want to send to<input value={text} onChange={(e) => (setText(e.target.value), forget())} placeholder="0x…" spellCheck={false} autoComplete="off" data-testid="to" /></label>
          <label>Your wallet, whose history is compared<input value={from} onChange={(e) => (setMe(e.target.value), forget())} placeholder="0x…, optional" spellCheck={false} autoComplete="off" data-testid="from" /></label>
          <button type="submit" className="pill pill-light" data-testid="check">{check?.running ? "Start again" : "Compare"}</button>
        </form>
        {error ? <p role="alert" className="oops">{error}</p> : null}
        <p className="tiny">This page never sends anything. It only reads. A running approval scan waits until the comparison is done.</p>
      </section>
      <section className="card" aria-live="polite" data-testid="recipient-result" data-running={check?.running ?? false}>
        <h2>What the chain says</h2>
        {check ? <p className="muted" data-testid="about">About <span className="code" style={{ overflowWrap: "anywhere" }}>{check.typed}</span>{check.me ? <>, compared with the history of <span className="code" style={{ overflowWrap: "anywhere" }}>{check.me}</span></> : null}</p> : null}
        {check ? <Result c={check} /> : <div className="blank"><h3>No address yet</h3><p className="muted">The facts appear here, each one separately. None of them is a promise that an address is right.</p></div>}
      </section>
    </div>
  );
}

function Result({ c }: { c: Check }) {
  const contacts = c.past ? [...c.past.contacts.values()] : [];
  const used = c.past?.contacts.get(c.target) ?? null;
  const twins = lookAlikes(c.target, contacts);
  const lines: { mark: Mark; title: string; text: React.ReactNode; id: string }[] = [];
  const s = spelling(c.typed);
  if (s === "checksum-wrong") lines.push({ id: "spelling", mark: "stop", title: "Probably mistyped", text: "The capital letters do not match the address. Copy it again from its source." });
  else if (s === "no-checksum") lines.push({ id: "spelling", mark: "note", title: "No built-in typing check", text: "This address has no mixed capitals, so a wrong character cannot be noticed from its spelling." });
  if (isDeadEnd(c.target)) lines.push({ id: "dead-end", mark: "stop", title: "Nobody can send from here", text: "This is a burn or built-in address. Tokens sent to it are gone." });
  if (c.me === c.target) lines.push({ id: "self", mark: "note", title: "This is your own wallet", text: "Sender and recipient are the same address." });
  const proof = used ? (c.proofs?.[c.target] ?? null) : null;
  twins.slice(0, TWINS).forEach((t) => lines.push({ id: "twin", mark: "stop", title: "Resembles another address in your history", text: <Twin target={c.target} t={t} mine={proof?.mine ?? 0} proof={c.proofs?.[t.address] ?? null} /> }));
  if (c.known) {
    const k = c.known;
    if (k.token) lines.push({ id: "token", mark: "stop", title: `This is a token contract (${k.token})`, text: "Tokens sent to a token contract are usually stuck forever. You probably want a person's address." });
    else if (k.code === "contract") lines.push({ id: "contract", mark: "look", title: "This is a contract", text: "Only send if its app told you to send here directly. Many contracts cannot return tokens." });
    else if (k.code === null) lines.push({ id: "code", mark: "wait", title: "Contract or wallet: not known", text: "The chain did not answer this question." });
    else lines.push({ id: "wallet", mark: "note", title: k.code === "delegated" ? "A wallet with an upgraded account" : "A plain wallet", text: `${k.sentTotal === null ? "Its activity could not be read" : k.sentTotal === 0 ? "It has never sent a transaction on Robinhood Chain" : `It has sent ${k.sentTotal.toLocaleString("en-US")} ${k.sentTotal === 1 ? "transaction" : "transactions"} on Robinhood Chain`}${k.eth === null ? "." : `, and holds ${units(k.eth, 18)} ETH.`}` });
  } else lines.push({ id: "wait", mark: "wait", title: "Reading what this address is", text: "One moment." });
  if (!c.me) lines.push({ id: "no-history", mark: "wait", title: "Not compared with your history", text: "Add your own wallet to look for resembling addresses." });
  else if (used && used.out.length && !proof) lines.push(c.running ? { id: "proving", mark: "wait", title: "In your history; checking who sent it", text: "An event alone is not proof, so the transactions behind it are read." } : { id: "unproven", mark: "look", title: "In your history, but who sent it could not be checked", text: "The chain did not show the transactions. Treat this address as new." });
  else if (proof && proof.mine > 0) lines.push({ id: "used", mark: "note", title: `You sent tokens here ${proof.more ? "at least " : ""}${proof.mine === 1 ? "once" : `${proof.mine} times`}`, text: "Checked in the transactions themselves: your wallet signed them." });
  else if (proof && proof.unread) lines.push({ id: "unproven", mark: "look", title: "In your history, but who sent it could not be checked", text: "The chain did not show every transaction. Treat this address as new." });
  else if (proof && proof.others) lines.push({ id: "by-others", mark: "look", title: "Tokens went here, but your wallet did not send the transaction", text: "An app that holds one of your approvals may have moved them, or a service that sends for you. If you do not recognise it, check your approvals." });
  else if (used && used.claimed) lines.push({ id: "claimed", mark: "look", title: "Only a token we do not know links you to this address", text: "Its contract reports a transfer between you. Anybody can write that, so it does not show that you ever used this address." });
  else if (used) lines.push({ id: "only-in", mark: "look", title: "In your history, but you never sent tokens here", text: `${used.received} received, ${used.empty} with an amount of zero. Anybody can put themselves in your history this way.` });
  else if (c.past && !c.running) lines.push({ id: "new", mark: "look", title: "Not found in the history that was read", text: "Confirm the address with its owner over another channel, and send a small amount first." });
  return (
    <div className="facts-list">
      {lines.map((l, i) => <div key={`${l.id}-${i}`} className={`mark-${l.mark}`} data-testid={`fact-${l.id}`}><h3>{l.title}</h3><p>{l.text}</p></div>)}
      {c.me && c.past ? (
        <div className="mark-wait" data-testid="fact-range">
          <h3>{c.running ? `Reading your history, ${Math.round((c.past.steps.done / Math.max(1, c.past.steps.total)) * 100)}%` : "What was compared"}</h3>
          <p>
            {`${contacts.length.toLocaleString("en-US")} ${contacts.length === 1 ? "address" : "addresses"} from ${c.past.tokensRead.length ? `all ${c.past.tokensRead.map((t) => (t === USDG ? "USDG" : "WETH")).join(" and ")} transfers` : "the transfers read so far"}${c.past.recentBlocks ? `, plus every token in the newest ${c.past.recentBlocks.toLocaleString("en-US")} blocks` : ""}. ${olderNote(c.asked)}`} Plain ETH transfers leave no event and are not included.
            {c.past.full ? ` ${c.past.full} ${c.past.full === 1 ? "block holds" : "blocks hold"} more events than the node will list and ${c.past.full === 1 ? "was" : "were"} not read.` : ""}
            {c.past.problem ? " The chain stopped answering part of the way, so this comparison is incomplete." : ""}
          </p>
        </div>
      ) : null}
    </div>
  );
}

function Twin({ target, t, mine, proof }: { target: string; t: LookAlike; mine: number; proof: Proof | null }) {
  const show = (a: string) => <span className="compare-ends"><mark>{a.slice(0, 2 + t.head)}</mark>{a.slice(2 + t.head, 42 - t.tail)}<mark>{a.slice(42 - t.tail)}</mark></span>;
  return (
    <>
      The first {t.head} and last {t.tail} characters are the same, the middle is not.<br />
      This one: {show(target)}<br />
      In your history: {show(t.address)}<br />
      {proof?.mine && !mine ? `You sent to the other one ${proof.more ? "at least " : ""}${proof.mine === 1 ? "once" : `${proof.mine} times`}. We found no transaction of yours to this one.` : !t.sent && t.claimed ? "The other one only appears in a token we do not know." : !t.sent && t.empty > 0 ? "The other one only appears through transfers of zero." : "Check which of the two you mean."} <a href={explorerAddress(t.address)} target="_blank" rel="noreferrer">{shortAddress(t.address)}</a>
    </>
  );
}
