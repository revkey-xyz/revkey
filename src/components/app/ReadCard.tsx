"use client";

import { verdict } from "@/lib/scan/scan";
import type { Session } from "./session";
import { PHASE, headline } from "./view";

/** How much was read, in words that never turn an unfinished search into a result. */
export function ReadCard({ s, dial = false }: { s: Session; dial?: boolean }) {
  const st = s.state!;
  const v = verdict(st);
  const h = headline(st);
  const arc = Math.PI * 80;
  return (
    <section className="card card-deep" aria-live="polite" data-testid="read-card" data-verdict={v.kind} data-phase={st.phase} data-busy={s.busy}>
      <h2>{s.busy ? `${PHASE[st.phase]}${st.phase === "lists" && st.ahead.total ? `, ${st.ahead.done} of ${st.ahead.total}` : ""}` : "Search status"}</h2>
      {dial ? (
        <div className="dial">
          <svg viewBox="0 0 200 116" aria-hidden="true"><path d="M20 100a80 80 0 0 1 160 0" stroke="#ffffff2b" /><path d="M20 100a80 80 0 0 1 160 0" stroke="#d6b3ff" strokeDasharray={`${(arc * v.percent) / 100} 999`} opacity={v.percent ? 1 : 0} /></svg>
          <b>{v.percent}%</b>
        </div>
      ) : <div className="progress"><i style={{ width: `${v.percent}%` }} /></div>}
      <p className="verdict" data-testid="verdict">{h.title}</p>
      <div data-testid="verdict-text">{h.read ? <p className="muted">{h.read}</p> : null}{h.left ? <p className="muted" style={{ marginTop: 6 }}>{h.left}</p> : null}</div>
      {st.index.state === "used" ? <p className="muted">Blockscout&apos;s event index{st.index.upTo ? ` was asked up to block ${st.index.upTo.toLocaleString("en-US")}` : " was asked"}, and every approval it named is on the list. Its answer speeds up the first results. Only blocks read from the chain itself count as searched.</p> : null}
      {st.late ? <p className="caution" data-testid="late">The node answers with an old copy of the chain. Do not rely on this list; try again later.</p> : null}
      {st.problems.map((p) => <p key={p} className="caution">{p}</p>)}
      {s.kept ? null : <p className="caution">This browser could not store the progress, often because the list is very long. Keep this tab open, or the search starts over.</p>}
      {v.missing.length && st.head ? (
        <details>
          <summary>Blocks not searched yet</summary>
          <p className="muted">{v.missing.slice(0, 6).map(([a, b]) => `${a.toLocaleString("en-US")} to ${b.toLocaleString("en-US")}`).join("; ")}{v.missing.length > 6 ? ` and ${v.missing.length - 6} more ranges` : ""}</p>
        </details>
      ) : null}
      <div className="rowgap" style={{ marginTop: 14 }}>
        {s.busy ? <button type="button" className="pill pill-quiet pill-small" onClick={s.stop} data-testid="stop">Pause</button> : null}
        {!s.busy && v.missing.length ? <button type="button" className="pill pill-light pill-small" onClick={() => s.start(st.owner, true, st)} data-testid="read-all">Search the whole chain</button> : null}
        {!s.busy && !v.missing.length && v.kind === "incomplete" ? <button type="button" className="pill pill-light pill-small" onClick={() => s.start(st.owner, false, st)}>Ask again</button> : null}
      </div>
      {!s.busy && v.missing.length ? <p className="tiny">The time depends on how fast the public node answers you. Pause whenever you like{s.kept ? "; this browser remembers the place" : ""}.</p> : null}
    </section>
  );
}
