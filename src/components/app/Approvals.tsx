"use client";

import { Fragment, useEffect, useState } from "react";
import { explorerAddress, explorerTx, isAddress, shortAddress } from "@/config/brand";
import { LEVEL_NAME, usd, days, type Level } from "@/lib/scan/risk";
import { verdict } from "@/lib/scan/scan";
import { PERMIT2 } from "@/config/chain";
import { ReadCard } from "./ReadCard";
import { Revoke } from "./Revoke";
import type { Session } from "./session";
import { headline, isOthers, isSure, rowsOf, unansweredOf, untilText, type Row } from "./view";

type Filter = "all" | Level;
const SHOWN = 60;

export function Approvals({ s, own }: { s: Session; own: boolean }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [closing, setClosing] = useState<Row[] | null>(null);
  const [limit, setLimit] = useState(SHOWN);
  const rows = s.state ? rowsOf(s.state, s.contracts, s.spenders, s.signed) : [];
  const shown = rows.filter((r) => filter === "all" || r.judged.level === filter);
  const seen = shown.slice(0, limit);
  // Whatever is on the screen gets its facts, however much spam there is. Each address is asked for a few times at most.
  const { look } = s;
  useEffect(() => look(seen.map((r) => r.grant)));
  if (!s.state) return <p className="card muted" role="status">Starting the scan…</p>;
  const v = verdict(s.state);
  const chosen = rows.filter((r) => picked.has(r.key));
  // Fresh finds are asked within moments; they are listed here only when that did not work out.
  const unanswered = unansweredOf(s.state, s.contracts).filter((r) => !s.busy || s.state!.live.has(r.key));
  const h = headline(s.state);
  const whole = v.kind === "complete";
  const turn = seen.findIndex(isOthers);
  const others = shown.filter(isOthers).length;
  const toggle = (k: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (!n.delete(k)) n.add(k);
      return n;
    });
  const n = (l: Level) => rows.filter((r) => r.judged.level === l).length;
  return (
    <div className="rights">
      <div className="two two-a">
        <OneContract s={s} />
        <ReadCard s={s} />
      </div>
      <section className="card">
        <p className="brief" data-testid="brief" aria-hidden="true"><b>{h.title}</b> {v.missing.length ? "Older blocks are unread; details are below the list." : ""}</p>
        <div className="rowgap" style={{ justifyContent: "space-between" }}>
          <div className="filters" role="group" aria-label="Show">
            {([["all", whole ? `All ${rows.length}` : `Found so far${rows.length ? ` ${rows.length}` : ""}`], ...(["high", "unrated", "review", "fewer"] as Level[]).filter((l) => l !== "unrated" || n(l) || filter === l).map((l) => [l, `${LEVEL_NAME[l]}${n(l) || whole ? ` ${n(l)}` : ""}`])] as [Filter, string][]).map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} data-testid={`filter-${id}`}>{label}</button>)}
          </div>
          {seen.length > 1 ? <button type="button" className="chip" onClick={() => setPicked(chosen.length === seen.length ? new Set() : new Set(seen.map((r) => r.key)))} data-testid="pick-all">{chosen.length === seen.length ? "Clear selection" : `Select these ${seen.length}`}</button> : null}
        </div>
        {shown.length === 0 ? (
          <div className="blank" data-testid="blank">
            <h3>{rows.length ? "None with this label" : whole ? (v.silent ? "None confirmed open" : "No open approval was found") : s.busy ? "Still looking" : "Nothing found in the part that was read"}</h3>
            <p className="muted">{rows.length ? "Choose another label above." : whole ? `Every contract was searched up to the newest block when the scan began.${v.silent ? " That is not the same as nothing open: some contracts gave no answer. They are listed below as “no answer, may still be open”." : ""}` : "This is not a clean result. Blocks that were not searched may hold older approvals."}</p>
          </div>
        ) : (
          <div className="rows" data-testid="rows">
            {seen.map((r, i) => <Fragment key={r.key}>{i === turn ? <h3 className="group" data-testid="doubtful">{others.toLocaleString("en-US")} last changed by others <span>Tokens we do not recognise, and somebody else sent every transaction known for them. Anybody can add such lines, so they come last. A signed permit or a smart account looks the same, so look through them.</span></h3> : null}<GrantRow r={r} on={picked.has(r.key)} toggle={() => toggle(r.key)} close={() => setClosing([r])} /></Fragment>)}
            {shown.length > limit ? <button type="button" className="pill pill-quiet" onClick={() => setLimit(limit + SHOWN)}>Show more, {shown.length - limit} left</button> : null}
          </div>
        )}
        {s.state.builtIn.length ? (
          <details style={{ marginTop: 16 }}>
            <summary>{s.state.builtIn.length} held {s.state.builtIn.length === 1 ? "token gives" : "tokens give"} a shared contract access by design</summary>
            <p className="muted" style={{ marginTop: 8 }}>The token&apos;s own code lets a spender, usually Permit2, reach every holder&apos;s balance. You did not approve that and cannot revoke it. Apps still need a right inside Permit2, and those are in the list above.</p>
            <p className="code muted">{s.state.builtIn.slice(0, 20).map((c) => s.contracts[c]?.symbol || shortAddress(c)).join(", ")}</p>
          </details>
        ) : null}
        {unanswered.length ? <Unanswered key={s.address} rows={unanswered} close={(r) => setClosing([r])} /> : null}
      </section>
      {chosen.length ? (
        <div className="tray" data-testid="tray">
          <span>{chosen.length} selected</span>
          <span className="rowgap"><button type="button" className="textlink" onClick={() => setPicked(new Set())}>Clear</button><button type="button" className="pill" onClick={() => setClosing(chosen)} data-testid="revoke-picked">Review {chosen.length === 1 ? "revoke" : `${chosen.length} revokes`}</button></span>
        </div>
      ) : null}
      {closing ? <Revoke s={s} own={own} rows={closing} gates={gatesOf(rows, closing)} done={(closed) => setPicked((p) => new Set([...p].filter((k) => !closed.includes(k))))} close={() => setClosing(null)} /> : null}
    </div>
  );
}

/** Open token approvals to Permit2 that stand behind the Permit2 rights being closed, and are not being closed themselves. */
const gatesOf = (rows: Row[], closing: Row[]) => rows.filter((r) => r.grant.kind === "token" && r.grant.spender === PERMIT2 && !r.builtIn && !closing.some((c) => c.key === r.key) && closing.some((c) => c.grant.kind === "permit2" && c.grant.contract === r.grant.contract));

/** Approvals that an event announced and no contract has confirmed. Leaving them out would make a hostile contract invisible. */
function Unanswered({ rows, close }: { rows: Row[]; close: (r: Row) => void }) {
  const [limit, setLimit] = useState(20);
  const waiting = rows.filter((r) => r.live.state === "unknown").length;
  return (
    <details className="unanswered" open={waiting > 0} data-testid="unanswered">
      <summary>{[waiting ? `${waiting.toLocaleString("en-US")} not asked successfully yet` : "", waiting < rows.length ? `${(rows.length - waiting).toLocaleString("en-US")} with no answer, may still be open` : ""].filter(Boolean).join("; ")}</summary>
      <p className="muted">An event says that these were given once. Whether they are open now is not known, so they count neither as open nor as closed. The contract may be broken, the NFT may be gone, or it may be spam. You can still send a revoke.</p>
      <ul>
        {rows.slice(0, limit).map((r) => (
          <li key={r.key} data-testid="unanswered-row">
            <div>
              <h3>{r.title}</h3>
              <p>Contract <a className="code" href={explorerAddress(r.grant.contract)} target="_blank" rel="noreferrer">{shortAddress(r.grant.contract)}</a>, spender <a className="code" href={explorerAddress(r.grant.spender)} target="_blank" rel="noreferrer">{shortAddress(r.grant.spender)}</a></p>
              <p>{r.live.state === "silent" || r.live.state === "unknown" ? r.live.why : ""}</p>
            </div>
            <button type="button" className="pill pill-quiet pill-small" onClick={() => close(r)}>Revoke</button>
          </li>
        ))}
      </ul>
      {rows.length > limit ? <button type="button" className="pill pill-quiet" onClick={() => setLimit(limit + 60)}>Show more, {(rows.length - limit).toLocaleString("en-US")} left</button> : null}
    </details>
  );
}

function GrantRow({ r, on, toggle, close }: { r: Row; on: boolean; toggle: () => void; close: () => void }) {
  const g = r.grant;
  const name = r.known?.name ?? null;
  const gate = g.kind === "token" && g.spender === PERMIT2;
  const kind = { token: gate ? "Token approval, the gate to Permit2" : "Token approval", collection: "Collection approval", item: "NFT approval", permit2: "Through Permit2" }[g.kind];
  return (
    <article className={`grant${on ? " grant-on" : ""}`} data-testid="grant" data-key={r.key} data-level={r.judged.level}>
      <input type="checkbox" checked={on} onChange={toggle} aria-label={`Select ${r.title}`} />
      <div>
        <h3>{r.title}</h3>
        {r.named ? <p className={r.named.fake ? "fake" : undefined} data-testid="name-note">{r.named.text}</p> : null}
        <p>{kind}</p>
        <p data-testid="amount">{r.amount}{r.live.state === "open" && r.live.until ? `, ${untilText(r.live.until)}` : ""}</p>
        <p><a className="code" href={explorerAddress(g.contract)} target="_blank" rel="noreferrer">{shortAddress(g.contract)}</a></p>
      </div>
      <div>
        <h3>{name ?? (r.spender?.code === "wallet" || r.spender?.code === "delegated" ? "Somebody's wallet" : "Unnamed contract")}</h3>
        <p>{name ? <>Address printed by <a href={r.known!.source} target="_blank" rel="noreferrer">the project itself</a></> : r.spender?.sourceName ? <>Calls itself “{r.spender.sourceName}”, a name its author chose</> : r.spender ? (r.spender.code === "contract" ? "Nobody has published a name for it" : r.spender.code === null ? "Could not read what this is" : "Not an app contract") : "Reading…"}</p>
        <p><a className="code" href={explorerAddress(g.spender)} target="_blank" rel="noreferrer">{shortAddress(g.spender)}</a></p>
      </div>
      <div>
        <span className={`level level-${r.judged.level}`}>{LEVEL_NAME[r.judged.level]}</span>
        <ul>
          {r.judged.reasons.filter((x) => x.id !== "old" || !g.tx).map((x) => <li key={x.id}>{x.text}</li>)}
          {r.judged.reachUsd !== null && !r.judged.reasons.some((x) => x.id.startsWith("value")) ? <li>{r.judged.reachUsd > 0 ? `About ${usd(r.judged.reachUsd)} within reach now` : "Nothing within reach now; later deposits would be"}</li> : null}
          {gate ? <li>{r.builtIn ? "This token's own code also gives Permit2 access, so a revoke may change nothing" : "Rights inside Permit2 for this token work only while this is open. Close it and all of them stop"}</li> : null}
          {!isSure(g) && g.tx ? <li data-testid="signer">{r.signed ? "This wallet signed a transaction that set it" : r.signed === false ? "Last changed by a transaction from another address" : "Not checked yet who sent its transactions"}</li> : null}
          <li>{g.tx ? <>Last set <a href={explorerTx(g.tx)} target="_blank" rel="noreferrer">{r.setDaysAgo === null ? `in block ${g.block!.toLocaleString("en-US")}` : days(r.setDaysAgo)}</a></> : "Found by asking the contract; the date has not been read"}</li>
        </ul>
      </div>
      <button type="button" className="pill pill-quiet pill-small" onClick={close} data-testid="revoke-one">Revoke</button>
    </article>
  );
}

function OneContract({ s }: { s: Session }) {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <section className="card">
      <h2>Know the token already?</h2>
      <p className="muted">Give its contract address and its whole history with this wallet is read in one go, listed or not.</p>
      <form
        className="field" noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          const v = text.trim().toLowerCase();
          if (!isAddress(v)) return setNote("That is not a whole contract address. It starts with 0x and has 42 characters.");
          setBusy(true);
          setNote("Reading its history…");
          try {
            const before = s.state!.grants.size;
            await s.addContract(v);
            setNote(`Read from the first block to the newest. ${s.state!.grants.size - before} new ${s.state!.grants.size - before === 1 ? "approval event" : "approval events"} found.`);
          } catch {
            setNote("The chain did not answer, so nothing is known about this contract yet. Try again.");
          }
          setBusy(false);
        }}
      >
        <input aria-label="Contract address" placeholder="Token or NFT contract, 0x…" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} autoComplete="off" data-testid="one-contract" />
        <button type="submit" className="pill pill-quiet" disabled={busy || !s.state}>Read it</button>
      </form>
      {note ? <p role="status" className="muted" style={{ marginTop: 10 }}>{note}</p> : null}
      <div className="duo" style={{ marginTop: 26 }}>
        <div><h3>Start with “{LEVEL_NAME.high}”</h3><p>Several facts speak against these. Each line names them.</p></div>
        <div><h3>“{LEVEL_NAME.fewer}” promises nothing</h3><p>It only means that none of our facts applied.</p></div>
      </div>
    </section>
  );
}
