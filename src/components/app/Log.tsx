"use client";

import { explorerTx, shortAddress } from "@/config/brand";
import type { Session } from "./session";

export function Log({ s }: { s: Session }) {
  return (
    <section className="card">
      <h2>Kept in this browser only</h2>
      <p className="muted">Each line says what the contract answered right after the revoke.</p>
      {s.log.length === 0 ? <div className="blank"><h3>No revokes yet</h3><p className="muted">They appear here after you send one from this browser.</p></div> : (
        <div className="facts-list">
          {s.log.map((e) => <div key={e.ref ?? `${e.at}-${e.tx}`} className={e.result === "closed" ? "" : "mark-look"} data-testid="log-line"><h3>{e.what}: {e.result}</h3><p>{new Date(e.at).toLocaleString("en-GB")}, wallet {shortAddress(e.owner)}{e.tx ? <>, <a href={explorerTx(e.tx)} target="_blank" rel="noreferrer">transaction</a></> : null}</p></div>)}
        </div>
      )}
    </section>
  );
}
