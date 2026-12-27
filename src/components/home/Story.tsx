"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Ring } from "@/components/Ring";
import { ScanForm } from "@/components/ScanForm";
import { LEVEL_NAME, judge } from "@/lib/scan/risk";
import { KEYS, type KeyRing } from "@/scene/keyring-info";
import { STORY } from "@/scene/poses";

const CHAPTERS = 6;
const LAST = CHAPTERS - 1;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** How visible chapter i is at position p: full in the middle, gone half a chapter away. */
const strength = (p: number, i: number) => clamp(1.75 - Math.abs(p - i) * 3.5);

export function Story() {
  const root = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLDivElement>(null);
  const ring = useRef<KeyRing | null>(null);
  const [at, setAt] = useState(0);
  const [left, setLeft] = useState(KEYS);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const chapters = [...el.querySelectorAll<HTMLElement>("[data-chapter]")];
    let queued = 0;
    const place = () => {
      queued = 0;
      const step = (el.offsetHeight - window.innerHeight) / LAST;
      const p = clamp((window.scrollY - el.offsetTop) / step, 0, LAST);
      chapters.forEach((c, i) => {
        const s = strength(p, i);
        c.style.opacity = String(s);
        c.style.visibility = s > 0.01 ? "visible" : "hidden";
        c.style.transform = `translateY(${((i - p) * 60).toFixed(1)}px)`;
      });
      // Five keys come off while the second chapter passes, and the number beside them counts the same keys.
      const held = KEYS - 5 * clamp((p - 0.65) / 0.7);
      ring.current?.go(p);
      ring.current?.hold(held);
      setLeft(Math.ceil(held - 0.001));
      setAt(Math.round(p));
      if (word.current) word.current.style.transform = `translate3d(${(-window.scrollY * 0.42).toFixed(0)}px,-50%,0)`;
    };
    const onScroll = () => (queued ||= requestAnimationFrame(place));
    place();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(queued);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const onReady = useCallback((r: KeyRing) => {
    ring.current = r;
    window.dispatchEvent(new Event("resize"));
  }, []);
  const jump = (i: number) => {
    const el = root.current!;
    window.scrollTo({ top: el.offsetTop + ((el.offsetHeight - window.innerHeight) / LAST) * i, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return (
    <section className="story" ref={root} aria-label="What REVKEY does">
      <div className="huge" ref={word} aria-hidden="true">REVKEY REVKEY REVKEY</div>
      <div className="stage">
        <Ring poses={STORY} className="stage-gl" onReady={onReady} />

        <div className="ch ch-open" data-chapter>
          <dl className="side side-l"><p>What it reads</p><div><dt>Token amounts</dt><dd>ERC-20</dd></div><div><dt>NFT rights</dt><dd>Single or all</dd></div><div><dt>Permit2</dt><dd>With end dates</dd></div></dl>
          <dl className="side side-r"><p>What it needs</p><div><dt>To look</dt><dd>An address</dd></div><div><dt>To revoke</dt><dd>Your wallet, gas</dd></div><div><dt>Network</dt><dd>Robinhood Chain</dd></div></dl>
          <div className="ch-mid">
            <h1>Take back <span className="hot">your keys</span></h1>
            <p className="lead">Apps you tried once may still be able to move your tokens. Find them and shut them off.</p>
            <ScanForm />
          </div>
        </div>

        <div className="ch" data-chapter>
          <div className="counter" aria-hidden="true">
            <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="48" /><circle cx="50" cy="50" r="48" pathLength="100" strokeDasharray={`${(left / KEYS) * 100} 100`} /></svg>
            <b>{left}</b><span>{left === 1 ? "key" : "keys"} still out</span>
          </div>
          <div className="copy copy-r">
            <h2>Each approval <span className="hot">is a spare key</span></h2>
            <p className="lead">You hand one to an app so it can take a token. The app keeps it when you leave. Nothing on the chain reminds you to ask for it back.</p>
            <p className="tiny">The keys in this picture are an illustration, not your wallet.</p>
          </div>
        </div>

        <div className="ch" data-chapter>
          <div className="copy copy-l">
            <h2>One search. <span className="hot">All four rights.</span></h2>
            <ul className="tiles">
              <li><h3>Token amounts</h3><p>Who may take a coin or a stock token, and how much of it.</p></li>
              <li><h3>Whole collections</h3><p>Who may move every NFT you hold from one contract.</p></li>
              <li><h3>Single NFTs</h3><p>Who may move one numbered item, and only that one.</p></li>
              <li><h3>Permit2</h3><p>Rights handed on inside Uniswap&apos;s shared approval contract.</p></li>
            </ul>
          </div>
        </div>

        <div className="ch ch-close" data-chapter>
          <div className="floor">
            <div className="figures">
              <p><b>147<small>M</small></b>blocks on the chain when this was measured</p>
              <p><b>30<small>K</small></b>blocks per request when every contract is searched</p>
              <p><b>10<small>M</small></b>blocks per request when one contract is named</p>
              <p className="figures-src">Measured on the public node, 27 December 2026.</p>
            </div>
            <div>
              <h2>A half-read chain <span className="hot">proves nothing</span></h2>
              <p className="lead">So the scanner shows how much it has read, and calls a list incomplete until every block is in.</p>
            </div>
          </div>
        </div>

        <div className="ch" data-chapter><Switches /></div>

        <div className="ch ch-last" data-chapter>
          <div className="ch-mid">
            <h2>From first look <span className="hot">to last revoke</span></h2>
            <p className="lead">Scanning, labels, group revokes and recipient checks run today. Browser alerts are planned.</p>
          </div>
        </div>

        <div className="pager">
          <button type="button" aria-label="Earlier chapter" disabled={at === 0} onClick={() => jump(at - 1)}>←</button>
          <span><svg viewBox="0 0 58 58" aria-hidden="true"><circle cx="29" cy="29" r="27" /><circle cx="29" cy="29" r="27" pathLength="100" strokeDasharray={`${((at + 1) / CHAPTERS) * 100} 100`} /></svg>{at + 1}/{CHAPTERS}</span>
          <button type="button" aria-label="Later chapter" disabled={at === LAST} onClick={() => jump(at + 1)}>→</button>
        </div>
      </div>
    </section>
  );
}

/** Runs the scanner's own label rule on values the visitor picks. */
function Switches() {
  const [on, setOn] = useState({ limit: true, person: false, hidden: false });
  const out = judge({
    grant: { kind: "token" },
    live: { state: "open", amount: on.limit ? ((1n << 256n) - 1n).toString() : "1000", until: null, gate: null },
    spender: { code: on.person ? "wallet" : "contract", source: !on.hidden, sourceName: null, born: null },
    facts: { symbol: "", decimals: 18, balance: "0", supply: null, usd: null },
    setDaysAgo: null,
    bornDaysAgo: null,
  });
  const row = (key: keyof typeof on, label: string) => (
    <button type="button" className="switch" aria-pressed={on[key]} onClick={() => setOn((v) => ({ ...v, [key]: !v[key] }))}>{label}<i /></button>
  );
  return (
    <div className="copy copy-r copy-n">
      <h2>Flip a fact, <span className="hot">watch the label</span></h2>
      <p className="lead">A label is only as good as its reasons. These are three of them.</p>
      {row("limit", "Amount has no limit")}
      {row("person", "Spender is a plain wallet")}
      {row("hidden", "Source is not published")}
      <p className={`outcome outcome-${out.level}`} role="status">{LEVEL_NAME[out.level]}. {out.reasons.length ? `${out.reasons.length} ${out.reasons.length === 1 ? "reason" : "reasons"} found.` : "None of these facts apply."}</p>
      <p className="tiny">This is the scanner&apos;s own rule, run on the values you set here. “Fewer flags” promises nothing.</p>
    </div>
  );
}
