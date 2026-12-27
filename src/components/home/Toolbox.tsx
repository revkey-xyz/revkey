"use client";

import { useRef, useState } from "react";
import { Icon, type IconName } from "@/components/Icons";

type Tool = { id: string; icon: IconName; tab: string; title: string; text: string; facts: [string, string][] };
const TOOLS: Tool[] = [
  { id: "find", icon: "find", tab: "Find", title: "List every right you gave away", text: "Paste an address. No wallet, no account, no signature.", facts: [["Source", "Approval events on the chain say where to look."], ["Proof", "Each contract is then asked what it allows right now."], ["Gaps", "Blocks that were not read are counted and shown."]] },
  { id: "label", icon: "label", tab: "Label", title: "Know which ones to worry about", text: "A label comes with the facts that caused it, in plain words.", facts: [["Who", "A contract, or somebody's personal wallet."], ["How much", "A set amount, no limit, or a whole collection."], ["At stake", "What the spender could take at this moment."]] },
  { id: "revoke", icon: "revoke", tab: "Revoke", title: "Close one approval", text: "The call is decoded for you before your wallet opens.", facts: [["Effect", "The amount goes to zero, or the right to no."], ["Cost", "Network gas only. REVKEY adds no fee."], ["After", "The contract is asked again to confirm it."]] },
  { id: "group", icon: "group", tab: "Group", title: "Close many in one go", text: "Pick as many as you like from the list.", facts: [["One step", "Used when your wallet says it can bundle calls."], ["In a row", "Otherwise you sign them one after another."], ["Permit2", "Its approvals share one call."]] },
  { id: "recipient", icon: "recipient", tab: "Recipient", title: "Look twice before you send", text: "Compare an address with the ones you really used.", facts: [["Twins", "Finds past addresses with the same first and last characters."], ["Traps", "Spots zero-value transfers sent to confuse you."], ["Dead ends", "Warns about token contracts and burn addresses."]] },
  { id: "alert", icon: "alert", tab: "Alert", title: "Hear about new approvals", text: "Planned. This part does not work yet.", facts: [["Where", "A notification from your own browser."], ["When", "After a new approval appears for a wallet you watch."], ["Status", "Not built. It comes after the scanner has settled."]] },
];

export function Toolbox() {
  const [at, setAt] = useState(0);
  const [fading, setFading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pick = (i: number) => {
    if (i === at) return;
    setFading(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => (setAt(i), setFading(false)), 200);
  };
  const t = TOOLS[at];
  return (
    <section className="solid toolbox" aria-label="Tools">
      <div className="wrap">
        <div className="box">
          <div className="box-tabs" role="tablist" aria-label="Tools">
            {TOOLS.map((x, i) => (
              <button
                key={x.id} type="button" role="tab" id={`tool-${x.id}`} aria-selected={i === at} aria-controls="tool-body" tabIndex={i === at ? 0 : -1} onClick={() => pick(i)}
                onKeyDown={(e) => {
                  const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                  if (!d) return;
                  const n = (i + d + TOOLS.length) % TOOLS.length;
                  pick(n);
                  document.getElementById(`tool-${TOOLS[n].id}`)?.focus();
                }}
              ><Icon name={x.icon} />{x.tab}</button>
            ))}
          </div>
          <div className={`box-body${fading ? " fading" : ""}`} role="tabpanel" id="tool-body" aria-labelledby={`tool-${t.id}`}>
            <div className="box-head"><div><h2>{t.title}</h2><p>{t.text}</p></div><span className="box-icon"><Icon name={t.icon} size={34} /></span></div>
            {t.facts.map(([a, b]) => <div key={a}><h3>{a}</h3><p>{b}</p></div>)}
          </div>
        </div>
      </div>
    </section>
  );
}
