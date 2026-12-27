"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon, Mark } from "@/components/Icons";
import { Ring } from "@/components/Ring";
import { NavWallet, useWalletModal } from "@/components/wallet/WalletButton";
import { useWallet } from "@/components/wallet/WalletProvider";
import { BRAND, explorerAddress, shortAddress } from "@/config/brand";
import { EXAMPLE } from "@/config/examples";
import { spelling } from "@/lib/scan/recipient";
import { PANEL } from "@/scene/poses";
import { Approvals } from "./Approvals";
import { Log } from "./Log";
import { Recipient } from "./Recipient";
import { useSession, type Session, type Tab } from "./session";
import { Summary } from "./Summary";

const TABS: { id: Tab; label: string }[] = [{ id: "summary", label: "Summary" }, { id: "approvals", label: "Rights" }, { id: "recipient", label: "Recipient" }, { id: "log", label: "Log" }];
const TITLE: Record<Tab, string> = { summary: "Summary", approvals: "Rights you gave", recipient: "Recipient check", log: "Your revokes" };

export function Desk() {
  const s = useSession();
  const wallet = useWallet();
  const needsAddress = !s.address && (s.tab === "summary" || s.tab === "approvals");
  const own = wallet.address?.toLowerCase() === s.address && s.address !== null;
  return (
    <div className="desk">
      <header className="desk-bar">
        <Link href="/" aria-label={`${BRAND.name} home`}><span className="logo"><Mark size={40} /> <span>revkey</span></span><small>Approval control</small></Link>
        <div className="desk-tabs" role="tablist" aria-label="Scanner">
          {TABS.map((t) => <button key={t.id} type="button" role="tab" aria-selected={s.tab === t.id} onClick={() => s.go({ tab: t.id })} data-testid={`tab-${t.id}`}>{t.label}</button>)}
        </div>
        <NavWallet />
      </header>
      <aside className={`rail${s.address ? "" : " rail-idle"}`} aria-label="Tools">
        <button type="button" className="round" title="Scan again" aria-label="Scan again" disabled={!s.address || s.busy} onClick={() => s.address && s.start(s.address, false, s.state)}><Icon name="again" size={20} /></button>
        <button type="button" className="round" title="Erase what this browser remembers" aria-label="Erase what this browser remembers" onClick={() => window.confirm("Erase scan progress and the log from this browser?") && s.erase()}><Icon name="bin" size={20} /></button>
      </aside>
      <main className="desk-body">
        <div className="desk-title">
          <h1>{TITLE[s.tab]}</h1>
          {s.address ? (
            <div className="whose">
              <a className="chip" href={explorerAddress(s.address)} target="_blank" rel="noreferrer" title={s.address} data-testid="whose">{own ? <span className="lamp" /> : null}{shortAddress(s.address)} {own ? "your wallet" : s.address === EXAMPLE.address ? EXAMPLE.label.toLowerCase() : "view only"}</a>
              {wallet.address && !own ? <button type="button" className="chip" onClick={() => s.go({ address: wallet.address!.toLowerCase() })} data-testid="use-mine">Scan my wallet</button> : null}
              <button type="button" className="chip" onClick={() => s.go({ address: null })}>Change address</button>
            </div>
          ) : null}
        </div>
        {needsAddress ? <Welcome s={s} /> : null}
        {!needsAddress && s.tab === "summary" ? <Summary key={s.address} s={s} /> : null}
        {!needsAddress && s.tab === "approvals" ? <Approvals key={s.address} s={s} own={own} /> : null}
        {s.tab === "recipient" ? <Recipient s={s} /> : null}
        {s.tab === "log" ? <Log s={s} /> : null}
      </main>
    </div>
  );
}

function Welcome({ s }: { s: Session }) {
  const { address } = useWallet();
  const { open } = useWalletModal();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const go = (a: string) => s.go({ address: a.toLowerCase(), tab: "approvals" });
  return (
    <section className="card welcome">
      <div className="welcome-art"><Ring poses={PANEL} className="" /></div>
      <div>
        <h2>Which apps still hold a key to your tokens?</h2>
        <p className="muted">Paste any address to look, or connect if you also want to revoke. Your wallet only opens after you have read the exact call.</p>
        <div className="rowgap">
          <button type="button" className="pill pill-light" onClick={() => (address ? go(address) : open())} data-testid="welcome-connect">{address ? "Scan my wallet" : "Connect wallet"}</button>
          <button type="button" className="pill pill-quiet" onClick={() => go(EXAMPLE.address)} data-testid="example">{EXAMPLE.label}</button>
        </div>
        <form
          className="field" noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const v = text.trim();
            const k = spelling(v);
            if (k === "not-an-address") return setError("That is not a whole address. It starts with 0x and has 42 characters.");
            if (k === "checksum-wrong") return setError("The capital letters in this address do not add up, so a character is probably wrong.");
            go(v);
          }}
        >
          <input aria-label="Wallet address" placeholder="0x…" value={text} onChange={(e) => (setText(e.target.value), setError(""))} spellCheck={false} autoComplete="off" data-testid="app-address" />
          <button type="submit" className="pill pill-quiet">Scan</button>
        </form>
        {error ? <p role="alert" className="oops">{error}</p> : null}
        <p className="tiny">{EXAMPLE.note}</p>
      </div>
    </section>
  );
}
