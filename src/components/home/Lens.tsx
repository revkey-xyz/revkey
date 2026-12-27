"use client";

import { useEffect, useRef, useState } from "react";

/* An approval request exactly as a wallet receives it, written for this page. The spender is a made-up address. */
const LINES = [
  "eth_sendTransaction",
  "to      USDG token contract",
  "value   0",
  "data    0x095ea7b3",
  "        000000000000000000000000",
  "        5c1e77aa04b2d9930f1b6e48",
  "        c2d7a90b3f6614ee",
  "        ffffffffffffffffffffffff",
  "        ffffffffffffffffffffffff",
  "        ffffffffffffffff",
];
const NOTES = [
  { line: 3, title: "It is an approval", text: "095ea7b3 is the short code for approve. Nothing moves yet; a right is created." },
  { line: 5, title: "Somebody receives it", text: "These 40 characters are the spender. Your wallet may show no name for them." },
  { line: 8, title: "The amount is every f", text: "The largest number there is. In practice: no limit, now or later." },
  { line: 9, title: "No end date follows", text: "A plain token approval never runs out. It ends when you revoke it." },
];
const LINE = 36;
const TOP = 54;

export function Lens() {
  const pane = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(0);
  const touched = useRef(false);

  const move = (x: number, y: number) => {
    pane.current?.style.setProperty("--x", `${x}px`);
    pane.current?.style.setProperty("--y", `${y}px`);
  };
  const show = (i: number) => (setOn(i), move(250, TOP + LINE * (NOTES[i].line + 0.5)));
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Until somebody touches it, the lens walks through the four notes by itself.
    let i = 0;
    const t = setInterval(() => !touched.current && !document.hidden && show((i = (i + 1) % NOTES.length)), 3_200);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- show only touches a ref and a setter
  }, []);

  const text = LINES.join("\n");
  return (
    <section className="solid lens" aria-labelledby="lens-title">
      <div className="wrap mid">
        <h2 id="lens-title">Read the request <span className="hot">your wallet shortens</span></h2>
        <p className="lead">An approval looks like noise when you sign it. Move the lens over one and see its four parts.</p>
        <div className="pane">
          <div className="notes">
            {NOTES.map((n, i) => <button key={n.title} type="button" className={i === on ? "on" : ""} onMouseEnter={() => ((touched.current = true), show(i))} onFocus={() => ((touched.current = true), show(i))} onClick={() => ((touched.current = true), show(i))}><b>{n.title}</b><span>{n.text}</span></button>)}
          </div>
          <div
            className="glass" ref={pane}
            onPointerMove={(e) => {
              touched.current = true;
              const b = e.currentTarget.getBoundingClientRect();
              const y = e.clientY - b.top;
              move(e.clientX - b.left, y);
              const line = (y - TOP) / LINE - 0.5;
              setOn(NOTES.reduce((best, n, i) => (Math.abs(n.line - line) < Math.abs(NOTES[best].line - line) ? i : best), 0));
            }}
          >
            <pre>{text}</pre>
            <pre className="lit" aria-hidden="true">{text}</pre>
            <span className="loupe" aria-hidden="true" />
          </div>
        </div>
        <p className="tiny">An example request, made for this page. Nobody can sign it from here.</p>
      </div>
    </section>
  );
}
