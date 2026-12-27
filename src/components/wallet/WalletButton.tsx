"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { BRAND, CHAIN as chain, explorerAddress, shortAddress } from "@/config/brand";
import { useWallet, type DiscoveredWallet } from "@/components/wallet/WalletProvider";
import { WALLET_CATALOG, catalogIcon } from "@/config/wallets";
import { Icon } from "@/components/Icons";
import { useFocusTrap } from "@/components/useFocusTrap";

/** Where "Open app" in the account menu goes. */
const APP_HOME = "/app";

/* One wallet dialog for the whole site; every connect button opens it through this context. */

const ModalContext = createContext<{ open: () => void } | null>(null);

export function WalletModalProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const value = useCallback(() => setOpen(true), []);
  return (
    <ModalContext.Provider value={{ open: value }}>
      {children}
      {open ? <WalletDialog onClose={() => setOpen(false)} /> : null}
    </ModalContext.Provider>
  );
}

export function useWalletModal() {
  const context = useContext(ModalContext);
  if (!context) throw new Error("useWalletModal must be used inside WalletModalProvider");
  return context;
}

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

const Glyph = ({ src }: { src: string | null }) =>
   
  src ? <img src={src} alt="" width={36} height={36} /> : <Icon name="wallet" />;

const Group = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <h3>{label}</h3>
    {children}
  </div>
);

function WalletDialog({ onClose }: { onClose: () => void }) {
  const { wallets, connect, connecting, error, clearError } = useWallet();
  const [pending, setPending] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    onClose();
    clearError();
  }, [onClose, clearError]);

  // Focus moves into the dialog, Tab cycles inside it, Escape closes it, and focus returns to the Connect button.
  useFocusTrap(box, true, close);

  useEffect(() => {
    // Late-loading extensions announce on request, so ask again on open.
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const installed = [...wallets].sort((a, b) => Number(Boolean(a.unsupported)) - Number(Boolean(b.unsupported)));
  const detected = new Set(wallets.map((w) => w.rdns));
  const more = WALLET_CATALOG.filter((c) => !c.rdns.some((r) => detected.has(r)));
  const mobile = isMobile();
  // Deep links carry only this page's origin and path: never the query or hash (they can hold anything a link put there),
  // and nothing at all when the page is not served over http(s).
  const here = /^https?:$/.test(window.location.protocol) ? `${window.location.origin}${window.location.pathname}` : "";

  async function pick(wallet: DiscoveredWallet) {
    setPending(wallet.rdns);
    const ok = await connect(wallet);
    setPending(null);
    if (ok) onClose();
  }

  // Portalled to <body>, so no parent can clip it.
  return createPortal(
    <div className="backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="wallet-title" className="wallet-box" data-testid="wallet-dialog" tabIndex={-1}>
        <header>
          <div>
            <h2 id="wallet-title">Connect wallet</h2>
            <p>A scan needs no wallet. Connect only to revoke: it shares your address and its network. {BRAND.name} has no field for a phrase or a private key.</p>
          </div>
          <button type="button" aria-label="Close" onClick={close} className="round"><Icon name="close" /></button>
        </header>
        <div className="wallet-list">
          {installed.length ? (
            <Group label="Detected in this browser">
              {installed.map((w) => (
                <button key={w.rdns} type="button" disabled={connecting || Boolean(w.unsupported)} onClick={() => pick(w)} className="wallet-row" data-testid={`wallet-${w.rdns}`}>
                  <Glyph src={w.icon || catalogIcon(w.rdns)} />
                  <span>{w.name}<small>{w.unsupported ? `Not supported: ${w.unsupported}` : "Ready"}</small></span>
                  {pending === w.rdns ? <em>Check your wallet</em> : null}
                </button>
              ))}
            </Group>
          ) : null}
          {more.length ? (
            <Group label={mobile ? "Open this site inside a wallet app" : `Wallets that can reach ${chain.name}`}>
              {more.map((w) => {
                const deep = mobile && w.deepLink && here ? w.deepLink(here) : null;
                return (
                  <a key={w.id} href={deep ?? w.install} target="_blank" rel="noreferrer" className="wallet-row">
                    <Glyph src={`/wallets/${w.id}.webp`} />
                    <span>{w.name}</span>
                    <em>{deep ? "Open" : "Install"}</em>
                  </a>
                );
              })}
            </Group>
          ) : null}
          {error ? <p role="alert" className="warning">{error}</p> : null}
        </div>
        <footer><span className="lamp" aria-hidden="true" /> {chain.name}, chain id {chain.id}, added to your wallet on connect</footer>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- in the bar ---------- */

export function NavWallet() {
  const { address } = useWallet();
  const { open } = useWalletModal();
  if (address) return <AccountMenu />;
  return (
    <button type="button" onClick={open} className="pill pill-light" data-testid="nav-connect">Connect wallet</button>
  );
}

function AccountMenu() {
  const { address, walletName, chainId, balance, onChain, switchNetwork, switching, disconnect, error } = useWallet();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [place, setPlace] = useState<React.CSSProperties | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const WIDTH = 290;
    const position = () => {
      const rect = root.current?.getBoundingClientRect();
      if (!rect) return;
      // In the lower half of the screen (the phone menu) it opens upwards.
      const down = rect.bottom < window.innerHeight / 2;
      setPlace({ ...(down ? { top: rect.bottom + 10 } : { bottom: window.innerHeight - rect.top + 10 }), left: Math.max(8, Math.min(rect.right - WIDTH, window.innerWidth - WIDTH - 8)) });
    };
    position();
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !menu.current?.contains(target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
    };
  }, [open]);

  if (!address) return null;
  const wrong = chainId !== null && !onChain;
  return (
    <div ref={root}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="account-key" title={wrong ? `Wallet is on chain ${chainId}, not ${chain.name}` : `Connected on ${chain.name}`} data-testid="account-chip">
        <span className={`lamp${wrong ? " lamp-off" : ""}`} data-testid="account-dot" />
        {shortAddress(address, 5, 4)}
      </button>
      {open && place
        ? createPortal(
            <div ref={menu} role="menu" style={place} className="account-box" data-testid="account-menu">
              <div>
                <p className="aside">{walletName ?? "Wallet"}, {shortAddress(address, 10, 8)}</p>
                <p className="account-sum" data-testid="account-balance">{balance === null ? "…" : `${balance} ${chain.nativeSymbol}`}</p>
                <p data-testid="account-network"><span className={`lamp${wrong ? " lamp-off" : ""}`} /> {chainId === null ? "Reading network" : onChain ? chain.name : `Chain ${chainId}`}</p>
                {wrong ? (
                  <button type="button" role="menuitem" disabled={switching} onClick={switchNetwork} className="pill" data-testid="account-switch">
                    {switching ? "Confirm in your wallet" : `Switch to ${chain.name}`}
                  </button>
                ) : null}
                {wrong && error ? <p className="warning aside">{error}</p> : null}
              </div>
              <nav>
                <Link role="menuitem" href={APP_HOME} onClick={() => setOpen(false)} data-testid="account-open-app">Open app</Link>
                <button
                  type="button"
                  role="menuitem"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(address);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    } catch {
                      // Clipboard refused; the address stays readable above.
                    }
                  }}
                >
                  {copied ? "Copied" : "Copy address"}
                </button>
                <a role="menuitem" href={explorerAddress(address)} target="_blank" rel="noreferrer">View on explorer</a>
                <button type="button" role="menuitem" onClick={() => (setOpen(false), disconnect())} data-testid="account-disconnect">Disconnect</button>
              </nav>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
