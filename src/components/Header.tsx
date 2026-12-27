"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BRAND } from "@/config/brand";
import { APP, HEADER } from "@/config/nav";
import { Icon, Wordmark } from "./Icons";

export function Header() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <header className={`bar${open ? " bar-open" : ""}`}>
      <Link href="/" aria-label={`${BRAND.name} home`} onClick={() => setOpen(false)}><Wordmark /></Link>
      <nav aria-label="Main" id="site-menu">
        {HEADER.map((i) => <Link key={i.href} href={i.href} aria-current={path === i.href ? "page" : undefined} onClick={() => setOpen(false)}>{i.label}</Link>)}
      </nav>
      <Link href={APP.href} className="pill">{APP.label}</Link>
      <button type="button" className="bar-menu" aria-label="Menu" aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen((v) => !v)}><Icon name={open ? "close" : "menu"} size={20} /></button>
    </header>
  );
}
