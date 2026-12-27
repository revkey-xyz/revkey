"use client";

import { useState } from "react";
import { BRAND } from "@/config/brand";

export function TokenAddress() {
  const [done, setDone] = useState<"" | "Copied" | "Select it by hand">("");
  return (
    <div className="card">
      <p className="code" style={{ fontSize: 16 }} data-testid="ca">{BRAND.ca}</p>
      <button type="button" className="pill pill-small" style={{ marginTop: 14 }} onClick={() => navigator.clipboard.writeText(BRAND.ca).then(() => setDone("Copied"), () => setDone("Select it by hand"))}>{done || "Copy address"}</button>
    </div>
  );
}
