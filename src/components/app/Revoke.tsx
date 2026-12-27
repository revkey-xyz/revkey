"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icons";
import { useFocusTrap } from "@/components/useFocusTrap";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { WalletStop, useWallet } from "@/components/wallet/WalletProvider";
import { CHAIN, explorerTx } from "@/config/brand";
import { PERMIT2 } from "@/config/chain";
import { TooPoor, waitReceipt } from "@/lib/prepare";
import { Refused, rpc } from "@/lib/rpc";
import { WORD, calmFirst, fitForGroup, inTurn, outcome, tally, type Answer, type Step } from "@/lib/scan/queue";
import { decodeCall, revokeCalls } from "@/lib/scan/revoke";
import type { Entry, Session } from "./session";
import type { Row } from "./view";

type Mode = "asking" | "supported" | "ready" | "no" | "declined" | "broken";
const sort = (e: unknown) => (e instanceof Refused ? "refused" : e instanceof WalletStop || e instanceof TooPoor ? "stop" : "other");
const HOW = { no: `Your wallet did not offer to bundle calls on ${CHAIN.name}.`, declined: "You declined to send them as one.", broken: "Sending them as one did not work." };
const alive = () => rpc("eth_blockNumber").then(() => true, () => false);
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Shows the exact calls, sends them after a click, and then asks the contracts whether the rights are really gone. */
export function Revoke({ s, own, rows, gates, done, close }: { s: Session; own: boolean; rows: Row[]; gates: Row[]; done: (closed: string[]) => void; close: () => void }) {
  const wallet = useWallet();
  const modal = useWalletModal();
  const box = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>("asking");
  const [steps, setSteps] = useState<Record<number, Step>>({});
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  // The list is fixed when the window opens, so a scan in the background cannot change what is about to be signed.
  const [fixed, setFixed] = useState(rows);
  // An unused Permit2 signature outlives lockdown. Only the token's own approval to Permit2 stops it, so that is offered here.
  const [first] = useState({ rows, gates });
  const permit2 = fixed.some((r) => r.grant.kind === "permit2");
  const withGates = first.gates.length > 0 && first.gates.every((g) => fixed.includes(g));
  // Per token: its approval to Permit2 is closed already, or gets closed here. Some tokens have it in their code, and nobody can close it.
  const inner = fixed.filter((r) => r.grant.kind === "permit2");
  const bySelf = inner.some((r) => s.state?.builtIn.includes(r.grant.contract));
  const covered = !bySelf && inner.every((r) => (r.live.state === "open" && r.live.gate === "0") || fixed.some((g) => g.grant.kind === "token" && g.grant.spender === PERMIT2 && g.grant.contract === r.grant.contract));
  const gateNames = [...new Set(first.gates.map((g) => g.title))].join(", ");
  // So is the wallet it belongs to. The page can move to another address, or the wallet to another account, while a queue runs.
  const [owner] = useState(s.address!);
  const now = useRef({ open: false, account: "" });
  useEffect(() => {
    now.current.account = wallet.address?.toLowerCase() ?? "";
  }, [wallet.address]);
  useEffect(() => {
    const at = now.current;
    at.open = true;
    return () => {
      at.open = false;
    };
  }, []);
  const here = () => now.current.open && now.current.account === owner;
  const stay = () => {
    if (!here()) throw new WalletStop("The page or the wallet moved on to another address. Nothing more was sent.");
  };
  const calls = useMemo(() => calmFirst(revokeCalls(fixed.map((r) => ({ key: r.key, grant: r.grant })))), [fixed]);
  const decoded = useMemo(() => calls.map((c) => decodeCall(c, c.closes[0].startsWith("item:"))), [calls]);
  const shut = useCallback(() => !running && close(), [running, close]);
  useFocusTrap(box, true, shut);

  const able = own && wallet.onChain;
  const { oneStep } = wallet;
  useEffect(() => {
    let live = true;
    if (able && calls.length > 1) void oneStep().then((m) => live && setMode(m));
    return () => {
      live = false;
    };
  }, [able, calls.length, oneStep]);
  const together = calls.length > 1 && (mode === "supported" || mode === "ready");

  const mark = (i: number, step: Step) => setSteps((v) => ({ ...v, [i]: step }));
  const isClosed = (i: number) => steps[i]?.state === "closed";
  const ask = async (keys: string[]): Promise<Answer> => {
    for (let k = 0; ; k++) {
      const got = now.current.open ? await s.recheck(owner, keys) : null;
      if (!got || !now.current.open) return "unknown";
      const states = keys.map((x) => got[x]);
      if (states.every((x) => x === "closed")) return "closed";
      // The node that answers may be a moment behind the one that included the transaction.
      if (k < 3 && !states.includes("silent")) await pause(1_200);
      else return states.includes("open") ? "still open" : states.includes("silent") ? "no answer" : "unknown";
    }
  };
  /** Marks a call and keeps the log in step: a line from the moment something was sent, under the wallet that sent it. */
  const finish = (i: number, step: Step, ref = step.tx) => {
    mark(i, step);
    if (!ref) return;
    const result = step.state === "closed" || step.state === "still open" ? step.state : "sent, not confirmed here";
    s.setLog((l) => {
      const old = (l ?? []).find((e) => e.ref === ref);
      const line: Entry = { at: old?.at ?? Date.now(), owner, what: titles(i).slice(0, 160), tx: step.tx ?? old?.tx ?? "", result, ref };
      return old ? l!.map((e) => (e === old ? line : e)) : [line, ...(l ?? [])].slice(0, 200);
    });
    if (result === "closed") done(calls[i].closes);
  };
  const titles = (i: number) => fixed.filter((r) => calls[i].closes.includes(r.key)).map((r) => r.title).join(", ");

  async function oneByOne() {
    const end = await inTurn(calls, isClosed, { send: async (c) => (stay(), wallet.sendTransaction(c, here)), receipt: async (tx) => waitReceipt(tx).then((r) => (r ? { ok: Number(r.status) === 1 } : null)), ask, mark: finish, sort, alive });
    if (end) setError(end);
  }

  /** What the chain itself knows about the transactions a wallet names. */
  const lookFor = async (hashes: string[]) => new Map(await Promise.all([...new Set(hashes)].map(async (h) => [h, await waitReceipt(h, 12)] as const)));

  async function atOnce() {
    const { fit, stop: end } = await fitForGroup(calls, isClosed, async (c) => (stay(), wallet.tryCall(c)), { mark, sort, alive });
    if (end) return setError(end);
    if (!fit.length) return setError("Every contract refused its call, so nothing was sent.");
    const all = (step: Step) => fit.forEach((i) => mark(i, step));
    all({ state: "wallet" });
    let id: string;
    try {
      stay();
      id = await wallet.sendTogether(fit.map((i) => calls[i]));
    } catch (e) {
      const declined = e instanceof WalletStop && e.declined;
      all({ state: "waiting" });
      setMode(declined ? "declined" : "broken");
      setError(declined ? "You declined, so nothing was sent. You can still send them one after another." : `${(e as Error).message} You can still send them one after another.`);
      return;
    }
    const ref = (i: number) => `${id}#${i}`;
    fit.forEach((i) => finish(i, { state: "sent" }, ref(i)));
    for (let k = 0; k < 80; k++) {
      const r = await wallet.togetherResult(id).catch(() => null);
      if (r) {
        let good = true;
        const onChain = await lookFor(r.hashes);
        for (const [n, i] of fit.entries()) {
          const tx = r.hashes.length === 1 ? r.hashes[0] : r.hashes.length === fit.length ? r.hashes[n] : undefined;
          const receipt = tx ? onChain.get(tx) : null;
          const step = await outcome(calls[i], tx, receipt ? Number(receipt.status) === 1 : r.done, { ask }, !tx || Boolean(receipt));
          finish(i, step, ref(i));
          good &&= step.state === "closed";
        }
        if (!good) {
          // Whatever broke the group would break it again, so the rest goes one after another.
          setMode("broken");
          setError(`Not everything was closed. ${r.done && (r.atomic === false || r.hashes.length > 1) ? "Your wallet did not send them as one, although it said it would." : r.note} You can send the rest one after another.`.replace(/\s+/g, " "));
        }
        return;
      }
      await pause(1_500);
    }
    all({ state: "unknown", note: "The wallet has not reported an outcome." });
    setError("The outcome is not known yet. Look at your wallet's activity before trying again.");
  }

  async function send() {
    // A last look at the finished bytes: nothing that could give a right leaves this page.
    if (!decoded.every((d) => d.onlyRemoves)) return setError("One of these calls would do more than revoke, so nothing was sent.");
    setError("");
    setRunning(true);
    try {
      if (together) await atOnce();
      else await oneByOne();
    } finally {
      wallet.refreshBalance();
      setRunning(false);
    }
  }

  const finished = calls.every((_, i) => isClosed(i));
  const tried = !running && Object.values(steps).some((x) => x.state !== "waiting");
  const stop = !wallet.address ? "connect" : !own ? "other" : !wallet.onChain ? "network" : null;
  return (
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && shut()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="rv-title" className="wallet-box wide-box" tabIndex={-1} data-testid="revoke-box">
        <header>
          <div>
            <h2 id="rv-title">{finished ? "Done" : `Review ${calls.length === 1 ? "this call" : `these ${calls.length} calls`}`}</h2>
            <p>{finished ? permit2 && !covered ? "Each contract was asked again and says these rights are closed now. A signature you gave earlier can still open a Permit2 right again; see below." : "Each contract was asked again and says these rights are gone." : "Read from the finished call data. Your wallet should show the same contract and values; if it does not, reject it."}</p>
          </div>
          <button type="button" className="round" aria-label="Close" disabled={running} onClick={shut}><Icon name="close" /></button>
        </header>
        <div className="wallet-list">
          <ol className="calls">
            {decoded.map((d, i) => {
              const st = steps[i];
              return (
                <li key={i} data-testid="call" data-state={st?.state ?? "waiting"}>
                  <div><h3 style={{ padding: 0, color: "#fff", fontSize: 16 }}>{titles(i)}</h3><span className="muted">{WORD[st?.state ?? "waiting"]}</span></div>
                  <dl><div><dt>Contract</dt><dd>{d.to}</dd></div><div><dt>Function</dt><dd>{d.method}</dd></div>{d.lines.map((l) => <div key={l.label}><dt>{l.label}</dt><dd>{l.value}</dd></div>)}</dl>
                  {st?.note ? <p className="caution">{st.note}</p> : null}
                  {st?.tx ? <p><a href={explorerTx(st.tx)} target="_blank" rel="noreferrer">See the transaction</a></p> : null}
                  <details><summary>Raw call data</summary><p className="code" data-testid="raw">{calls[i].data}</p></details>
                </li>
              );
            })}
          </ol>
          {permit2 ? (
            <div className="caution" data-testid="old-signature">
              <p>{covered ? "A Permit2 signature you gave earlier and that nobody has used yet can open such a right again. While the token's own approval to Permit2 is closed, it cannot move that token." : `A Permit2 signature you gave earlier and that nobody has used yet can open this right again, also after this revoke. ${bySelf ? "This token's own code gives Permit2 access, so that cannot be closed here." : "Only closing the token's own approval to Permit2 stops that."}`}</p>
              {first.gates.length && !finished ? <label className="also"><input type="checkbox" checked={withGates} disabled={running || Object.keys(steps).length > 0} onChange={(e) => setFixed(e.target.checked ? [...first.rows, ...first.gates] : first.rows)} data-testid="also-gate" /> Also close the approval of {gateNames} to Permit2. Apps that use Permit2 will ask for it again.</label> : null}
              {first.gates.length && finished && !withGates ? <button type="button" className="pill pill-quiet pill-small" onClick={() => (setSteps({}), setError(""), setFixed(first.gates))} data-testid="then-gate">Close the approval of {gateNames} to Permit2 too</button> : null}
            </div>
          ) : null}
          {!finished ? (
            <div className="muted">
              {calls.length > 1 ? <p data-testid="how">{stop ? "How they are sent depends on your wallet." : mode === "asking" ? "Asking your wallet whether it can bundle calls…" : together ? `Your wallet says it can send these as one: all of them happen, or none.${mode === "ready" ? " It may first ask to upgrade your account; you may decline." : ""}` : `${HOW[mode as "no"]} You will sign ${calls.length} transactions, one after another, and may stop at any point.`}</p> : null}
              <p style={{ marginTop: 8 }}>Revoking stops future use. It cannot bring back tokens that were already taken. If somebody has your recovery phrase, ending approvals changes nothing: send the remaining tokens to a fresh wallet.</p>
            </div>
          ) : null}
          {tried && !finished && calls.length > 1 ? <p data-testid="tally"><b>{tally(calls.map((_, i) => steps[i]))}</b></p> : null}
          {error ? <p role="alert" className="oops" data-testid="revoke-error">{error}</p> : null}
          {stop === "other" ? <p className="caution" data-testid="not-owner">Only the wallet that gave these rights can end them. The connected account is a different one.</p> : null}
          <div className="rowgap">
            {finished ? <button type="button" className="pill pill-light" onClick={close}>Back to the list</button> : null}
            {!finished && stop === "connect" ? <button type="button" className="pill pill-light" onClick={modal.open}>Connect wallet</button> : null}
            {!finished && stop === "network" ? <button type="button" className="pill pill-light" disabled={wallet.switching} onClick={wallet.switchNetwork}>Switch to {CHAIN.name}</button> : null}
            {!finished && !stop ? <button type="button" className="pill pill-light" disabled={running || (calls.length > 1 && mode === "asking")} onClick={send} data-testid="send">{running ? "Working…" : together ? (tried ? "Try the rest as one" : "Send as one") : calls.length > 1 ? (tried ? "Try the rest one by one" : "Send one after another") : tried ? "Try again" : "Open my wallet"}</button> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
