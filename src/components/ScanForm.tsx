"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { EXAMPLE } from "@/config/examples";
import { spelling } from "@/lib/scan/recipient";

/** Opens the scanner for an address. The address travels in the part after #, which browsers never send to a server. */
export function ScanForm() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const go = (address: string) => router.push(`/app#tab=approvals&a=${address}`);
  return (
    <form
      className="ask"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const v = text.trim();
        const s = spelling(v);
        if (s === "not-an-address") return setError("That is not a whole address. It starts with 0x and has 42 characters.");
        if (s === "checksum-wrong") return setError("The capital letters in this address do not add up, so a character is probably wrong.");
        go(v);
      }}
    >
      <div className="ask-row">
        <input aria-label="Wallet address" placeholder="Wallet address, 0x…" value={text} onChange={(e) => (setText(e.target.value), setError(""))} spellCheck={false} autoComplete="off" autoCapitalize="off" aria-invalid={Boolean(error)} data-testid="home-address" />
        <button type="submit" className="pill pill-light">Scan</button>
      </div>
      {error ? <p role="alert" className="ask-note">{error}</p> : <p className="ask-note">No wallet needed. <button type="button" className="textlink" onClick={() => go(EXAMPLE.address)}>See an example</button></p>}
    </form>
  );
}
