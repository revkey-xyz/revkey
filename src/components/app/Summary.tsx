"use client";

import { SPAN_ANY_CONTRACT } from "@/config/chain";
import { LEVEL_NAME, usd } from "@/lib/scan/risk";
import { verdict } from "@/lib/scan/scan";
import { ReadCard } from "./ReadCard";
import type { Session } from "./session";
import { rowsOf } from "./view";

const FACTS: { ids: string[]; label: string }[] = [
  { ids: ["plain-wallet"], label: "Plain wallet" }, { ids: ["no-limit"], label: "No limit" }, { ids: ["whole-collection"], label: "Whole collection" },
  { ids: ["source-hidden"], label: "Source hidden" }, { ids: ["old"], label: "Old" }, { ids: ["value-high", "value-some"], label: "Over $100" },
];

export function Summary({ s }: { s: Session }) {
  if (!s.state) return <p className="card muted" role="status">Starting the scan…</p>;
  const v = verdict(s.state);
  const rows = rowsOf(s.state, s.contracts, s.spenders);
  const unrated = rows.filter((r) => r.judged.level === "unrated").length;
  const high = rows.filter((r) => r.judged.level === "high");
  // The same balance can be open to several spenders, so each contract counts once, at its largest reach.
  const most = new Map<string, number>();
  let unpriced = 0;
  for (const r of rows) {
    if (r.judged.reachUsd !== null) most.set(r.grant.contract, Math.max(most.get(r.grant.contract) ?? 0, r.judged.reachUsd));
    else if (r.judged.reasons.some((x) => x.id === "value-unpriced")) unpriced++;
  }
  const reach = [...most.values()].reduce((a, b) => a + b, 0);
  const whole = v.kind === "complete";
  const unread = rows.some((r) => !r.facts || !r.spender?.code);
  const part = v.percent > 0 ? `${v.percent}% of the blocks` : "the part read so far";
  // A zero from part of the chain looks like good news, so it is not shown as a number.
  const count = (n: number) => (n > 0 || whole ? n.toLocaleString("en-US") : "–");
  const seen = (n: number) => (whole ? "in the whole chain" : n > 0 ? "found so far" : `none found in ${part}`);
  const counts = FACTS.map((f) => ({ ...f, n: rows.filter((r) => r.judged.reasons.some((x) => f.ids.includes(x.id))).length }));
  const top = Math.max(1, ...counts.map((c) => c.n));
  const show = () => s.go({ tab: "approvals" });
  return (
    <>
      <div className="quad">
        <div><h2>Chain searched</h2><b>{v.percent}%</b><p>{whole ? "nothing left to read" : v.missing.length ? `${v.missing.reduce((n, [a, b]) => n + Math.ceil((b - a + 1) / SPAN_ANY_CONTRACT), 0).toLocaleString("en-US")} requests to go` : "some answers are missing"}</p><button type="button" onClick={show}>See what is missing</button></div>
        <div><h2>Open approvals</h2><b data-testid="sum-open">{count(v.open)}</b><p>{seen(v.open)}</p><button type="button" onClick={show}>See the list</button></div>
        <div><h2>{LEVEL_NAME.high}</h2><b data-testid="sum-high">{count(high.length)}</b><p>{high.length ? (unrated ? `start with these; ${unrated.toLocaleString("en-US")} not rated yet` : "start with these") : unread && rows.length ? "labels are still being read" : seen(0)}</p><button type="button" onClick={show}>See the reasons</button></div>
        <div><h2>Within reach now</h2><b data-testid="sum-reach">{reach > 0 ? usd(reach) : whole && rows.length && !unpriced && !unread ? "$0" : "–"}</b><p>{unpriced ? `${unpriced} ${reach > 0 ? "more " : ""}without a price` : !rows.length ? "no approval to measure" : whole ? "at Chainlink prices" : "at least, from the approvals found so far"}</p><button type="button" onClick={show}>See which tokens</button></div>
      </div>
      <div className="two two-a">
        <section className="card">
          <h2>What was found, by fact</h2>
          <p className="muted">How many open approvals each fact applies to. One approval can count in several columns.{whole ? "" : ` A dash means none so far, from ${part}.`}</p>
          <div className="columns">
            {counts.map((c) => <div key={c.label}><b>{count(c.n)}</b><i style={{ height: `${(c.n / top) * 130}px` }} /><span>{c.label}</span></div>)}
          </div>
        </section>
        <ReadCard s={s} dial />
      </div>
      <div className="two two-b">
        <section className="card">
          <h2>Next steps</h2>
          <div className="facts-list">
            {high.length ? <div className="mark-stop"><h3>Close the high-risk ones first</h3><p>{high.length === 1 ? "One approval has strong reasons against it" : `${high.length} approvals have strong reasons against them`}. Read why, then revoke what you do not recognise.</p></div> : null}
            {v.kind === "incomplete" ? <div className="mark-wait"><h3>Finish the search</h3><p>Part of the chain has not been read. An old approval may still turn up there.</p></div> : null}
            <div><h3>Check the address before a large transfer</h3><p>The recipient tab compares it with the ones you used before.</p></div>
          </div>
        </section>
        <section className="card">
          <h2>What this page cannot see</h2>
          <div className="facts-list">
            <div><h3>Signatures that were never used</h3><p>A permit you signed off the chain shows up only after somebody submits it.</p></div>
            <div><h3>Whether an app still uses it</h3><p>The date shows when an approval was last set, not when it was last used.</p></div>
            <div><h3>Contracts with their own rules</h3><p>Rights that are not written as a standard approval event stay invisible.</p></div>
          </div>
        </section>
      </div>
    </>
  );
}
