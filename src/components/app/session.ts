"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CHAIN, LOCAL_CHAIN, isAddress } from "@/config/brand";
import { KNOWN_EVENT } from "@/config/known-event";
import { storageKey } from "@/config/storage";
import { useLocalStore } from "@/components/wallet/useLocalStore";
import { spenderFacts } from "@/lib/scan/facts";
import { nextLookups, nextSenders } from "./view";
import { contractFacts } from "@/lib/scan/live";
import { ChainNode } from "@/lib/scan/node";
import { confirmPending, newState, pack, readContract, scan, standing, unpack, type IndexAnswer, type ScanState } from "@/lib/scan/scan";
import type { ContractFacts, Grant, SpenderFacts } from "@/lib/scan/types";

/* Everything the scanner remembers stays in this browser: progress per wallet and the log of revokes. */
export const logKey = storageKey("log");
const progressKey = (owner: string) => storageKey("scan", owner);
export type Entry = { at: number; owner: string; what: string; tx: string; result: "closed" | "still open" | "unknown" | "sent, not confirmed here"; /** Finds the line again once the outcome is known. */ ref?: string };

const noSenders = () => ({ had: new Set<string>(), todo: [] as string[], fresh: {} as Record<string, boolean>, busy: false });

/** Direct to the chain first. The relay of this site is the way out for networks that block the chain's address. */
export function makeNode(signal?: AbortSignal) {
  if (LOCAL_CHAIN) return new ChainNode({ history: [CHAIN.rpc], state: [CHAIN.rpc], signal });
  return new ChainNode({ history: [CHAIN.rpc, "/api/rpc"], state: [CHAIN.rpc, CHAIN.fallbackRpc, "/api/rpc"], signal });
}

export async function askIndex(wallet: string, head: number, want: "approvals" | "transfers"): Promise<IndexAnswer> {
  if (LOCAL_CHAIN) return { state: "off" };
  const res = await fetch("/api/index", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet, head, want }), signal: AbortSignal.timeout(60_000) });
  if (!res.ok) return { state: "failed" };
  return (await res.json()) as IndexAnswer;
}

export type Tab = "summary" | "approvals" | "recipient" | "log";
const TABS: Tab[] = ["summary", "approvals", "recipient", "log"];
/** The address lives after the #, which browsers keep to themselves. */
export function readHash(): { tab: Tab; address: string | null } {
  const q = new URLSearchParams(window.location.hash.slice(1));
  const a = q.get("a") ?? "";
  const tab = q.get("tab") as Tab;
  return { tab: TABS.includes(tab) ? tab : "summary", address: isAddress(a) ? a.toLowerCase() : null };
}

export type Session = ReturnType<typeof useSession>;

export function useSession() {
  const [tab, setTab] = useState<Tab>("summary");
  const [address, setAddress] = useState<string | null>(null);
  const [state, setState] = useState<ScanState | null>(null);
  const [contracts, setContracts] = useState<Record<string, ContractFacts>>({});
  const [spenders, setSpenders] = useState<Record<string, SpenderFacts>>({});
  const [busy, setBusy] = useState(false);
  /** False when this browser could not store the progress, so the place would be lost. */
  const [kept, setKept] = useState(true);
  const [log, setLog] = useLocalStore<Entry[]>(logKey, []);
  const run = useRef<AbortController | null>(null);
  const current = useRef<string | null>(null);
  const latest = useRef<{ state: ScanState | null; full: boolean; busy: boolean }>({ state: null, full: false, busy: false });
  const blank = () => ({ contracts: new Set<string>(), spenders: new Set<string>(), spentOn: { contracts: new Map<string, number>(), spenders: new Map<string, number>() }, tries: new Map<string, number>() });
  const asked = useRef(blank());
  const [signed, setSigned] = useState<Record<string, boolean>>({});
  const sent = useRef(noSenders());
  /** Ends reads of single contracts when the address changes. */
  const side = useRef(new AbortController());
  /** Shows a state after a wait, but only when the page is still about that very scan. Another address may have been opened meanwhile. */
  const show = useCallback((at: ScanState) => {
    if (latest.current.state === at && current.current === at.owner) setState({ ...at });
  }, []);

  const start = useCallback(
    async (owner: string, full = false, keep: ScanState | null = null) => {
      run.current?.abort();
      const stop = new AbortController();
      run.current = stop;
      const mine = () => run.current === stop;
      let stored: string | null = null;
      try {
        stored = LOCAL_CHAIN ? null : window.localStorage.getItem(progressKey(owner));
      } catch {
        // Storage is blocked: the scan starts from nothing.
      }
      const s = keep?.owner === owner ? keep : (stored ? unpack(stored, owner) : newState(owner));
      setBusy(true);
      // Balances and prices are read again with every scan. Until they are, a line has no lower label than it deserves.
      asked.current = { ...blank(), spenders: asked.current.spenders, spentOn: { ...asked.current.spentOn, contracts: new Map() } };
      setContracts({});
      latest.current = { state: s, full, busy: true };
      const node = makeNode(stop.signal);
      let saved = 0;
      const save = () => {
        if (LOCAL_CHAIN) return;
        try {
          window.localStorage.setItem(progressKey(owner), pack(s));
          if (mine()) setKept(true);
        } catch {
          // Full or blocked storage only means the next visit starts over. The page says so.
          if (mine()) setKept(false);
        }
      };
      let drawn = 0;
      await scan(
        s,
        {
          node, known: LOCAL_CHAIN ? undefined : KNOWN_EVENT, noPairs: LOCAL_CHAIN, index: (w, h) => askIndex(w, h, "approvals"),
          emit: () => {
            if (!mine()) return;
            const now = Date.now();
            if (now - saved > 5_000) (save(), (saved = now));
            if (now - drawn < 120 && s.phase === "walk") return;
            drawn = now;
            setState({ ...s });
          },
        },
        { full, skipLists: full && keep !== null && keep.permit2.length > 0 },
      );
      if (!mine()) return;
      save();
      setState({ ...s });
      setBusy(false);
      latest.current.busy = false;
    },
    [],
  );

  const stop = useCallback(() => run.current?.abort(), []);
  /** Pauses a running scan, because both would share one visitor's allowance at the node. The result starts it again. */
  const hold = useCallback(() => {
    const { state: at, full, busy: on } = latest.current;
    if (!on || !at) return null;
    run.current?.abort();
    return () => void (current.current === at.owner && !latest.current.busy && start(at.owner, full, at));
  }, [start]);
  const open = useCallback(
    (a: string | null, to?: Tab) => {
      run.current?.abort();
      run.current = null;
      side.current.abort();
      side.current = new AbortController();
      latest.current = { state: null, full: false, busy: false };
      asked.current = blank();
      sent.current = noSenders();
      setSigned({});
      setContracts({});
      setBusy(false);
      setAddress(a);
      setState(null);
      if (to) setTab(to);
      if (a) void start(a);
    },
    [start],
  );

  // The hash says what to show, on load and on back or forward.
  useEffect(() => {
    const read = () => {
      const h = readHash();
      setTab(h.tab);
      if (h.address === current.current) return;
      current.current = h.address;
      open(h.address);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, [open]);
  useEffect(() => () => run.current?.abort(), []);

  const go = useCallback((next: { tab?: Tab; address?: string | null }) => {
    const now = readHash();
    const a = next.address === undefined ? now.address : next.address;
    window.location.hash = new URLSearchParams({ tab: next.tab ?? now.tab, ...(a ? { a } : {}) }).toString();
  }, []);

  const lookUp = useCallback((owner: string, now: number, newContracts: string[], newSpenders: string[]) => {
    if (!newContracts.length && !newSpenders.length) return;
    const mine = asked.current;
    newContracts.forEach((c) => mine.contracts.add(c));
    newSpenders.forEach((c) => mine.spenders.add(c));
    /** What could not be read may be asked for again, a few times. */
    const again = (list: Set<string>, a: string) => {
      const n = (mine.tries.get(a) ?? 0) + 1;
      mine.tries.set(a, n);
      if (n < 3) list.delete(a);
    };
    const node = makeNode();
    if (newContracts.length)
      contractFacts(node, owner, newContracts, now)
        .then((f) => current.current === owner && asked.current === mine && setContracts((v) => ({ ...v, ...f })))
        .catch(() => newContracts.forEach((c) => again(mine.contracts, c)));
    void (async () => {
      // A few at a time, to stay friendly to the source registry.
      for (let i = 0; i < newSpenders.length; i += 4) {
        const part = newSpenders.slice(i, i + 4);
        const got = await Promise.all(part.map((a) => spenderFacts(node, a, !LOCAL_CHAIN)));
        part.forEach((a, n) => got[n].code === null && again(mine.spenders, a));
        setSpenders((v) => ({ ...v, ...Object.fromEntries(part.map((a, n) => [a, got[n]])) }));
      }
    })();
  }, []);

  // Facts about contracts and spenders are read once an approval turns out to be open.
  useEffect(() => {
    if (!state) return;
    const open = [...state.grants].filter(([k]) => state.live.get(k)?.state === "open").map(([, g]) => g);
    const { contracts: hadContracts, spenders: hadSpenders, spentOn } = asked.current;
    lookUp(state.owner, state.now, nextLookups(open, (g) => g.contract, hadContracts, spentOn.contracts), nextLookups(open, (g) => g.spender, hadSpenders, spentOn.spenders));
  }, [state, lookUp]);

  // Who sent the transaction behind an approval of a token we do not know. Anybody can write such an approval into the list.
  useEffect(() => {
    if (!state) return;
    const mine = sent.current;
    mine.todo = nextSenders([...state.grants].filter(([k]) => state.live.get(k)?.state === "open").map(([, g]) => g), mine.had);
    if (mine.busy || !mine.todo.length) return;
    mine.busy = true;
    const node = makeNode(side.current.signal);
    const work = async () => {
      for (let tx = mine.todo.shift(); tx && sent.current === mine; tx = mine.todo.shift()) {
        const hash = tx;
        if (mine.had.has(hash)) continue;
        mine.had.add(hash);
        const t = await node.read<{ hash?: string; from?: string }>("eth_getTransactionByHash", [hash]).catch(() => null);
        if (t?.hash?.toLowerCase() === hash.toLowerCase() && t.from && sent.current === mine) mine.fresh[hash] = t.from.toLowerCase() === state.owner;
      }
    };
    const tell = () => {
      if (sent.current !== mine || !Object.keys(mine.fresh).length) return;
      const news = mine.fresh;
      mine.fresh = {};
      setSigned((v) => ({ ...v, ...news }));
    };
    // The list moves at most once a second, not with every answer.
    const beat = window.setInterval(tell, 1_000);
    void Promise.all([work(), work(), work()]).finally(() => {
      window.clearInterval(beat);
      tell();
      mine.busy = false;
    });
  }, [state]);

  /** Reads what is missing about lines that are on the screen, outside of any budget. */
  const look = useCallback(
    (shown: Grant[]) => {
      if (!state) return;
      const missing = (of: (g: Grant) => string, had: Set<string>) => [...new Set(shown.map(of))].filter((a) => !had.has(a));
      lookUp(state.owner, state.now, missing((g) => g.contract, asked.current.contracts), missing((g) => g.spender, asked.current.spenders));
    },
    [state, lookUp],
  );

  /** Asks the contracts again about approvals of this wallet, after a revoke. Null: the page moved on to another address. */
  const recheck = useCallback(
    async (owner: string, keys: string[]) => {
      const here = () => current.current === owner;
      const at = latest.current.state;
      if (!here() || at?.owner !== owner) return null;
      await confirmPending(at, makeNode(), keys);
      if (!here()) return null;
      show(at);
      return Object.fromEntries(keys.map((k) => [k, standing(at, k).state]));
    },
    [show],
  );

  /** Reads one contract completely, listed or not. */
  const addContract = useCallback(
    async (contract: string) => {
      const at = latest.current.state;
      if (!at) return;
      const node = makeNode(side.current.signal);
      await readContract(at, node, contract);
      await confirmPending(at, node);
      show(at);
    },
    [show],
  );

  const erase = useCallback(() => {
    run.current?.abort();
    try {
      for (const k of Object.keys(window.localStorage)) if (k.startsWith(`${storageKey("scan")}.`)) window.localStorage.removeItem(k);
    } catch {
      // Nothing was stored.
    }
    setLog(null);
    go({ address: null, tab: "summary" });
  }, [go, setLog]);

  // A last guard: whatever happened, a result is only shown under the address it belongs to.
  return { tab, address, state: state?.owner === address ? state : null, contracts, spenders, signed, busy, kept, log, setLog, start, stop, hold, go, recheck, addContract, look, erase };
}
