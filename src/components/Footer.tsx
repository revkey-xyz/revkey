import Link from "next/link";
import { BRAND, INDEPENDENT, hasGithub } from "@/config/brand";
import { FOOTER, LEGAL } from "@/config/nav";
import { Wordmark } from "./Icons";

const Go = ({ href, children }: { href: string; children: React.ReactNode }) => (href.startsWith("/") ? <Link href={href}>{children}</Link> : <a href={href} target="_blank" rel="noreferrer">{children}</a>);

export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap foot-grid">
        <div>
          <Link href="/" aria-label={`${BRAND.name} home`}><Wordmark /></Link>
          <p>For Robinhood Chain wallets. See who can still move your tokens, then end the rights you no longer want to give.</p>
          {BRAND.hasX ? <p><a href={BRAND.x} target="_blank" rel="noreferrer">{BRAND.xHandle} on X</a></p> : null}
          {hasGithub ? <p><a href={BRAND.github} target="_blank" rel="noreferrer">Source code</a></p> : null}
        </div>
        {FOOTER.map((c) => (
          <div key={c.title}>
            <h2>{c.title}</h2>
            {c.links.map((l) => <Go key={l.href} href={l.href}>{l.label}</Go>)}
          </div>
        ))}
      </div>
      <div className="wrap foot-legal">
        <p>{BRAND.name} has no use for your recovery phrase, and nobody from the team will message you first. An independent project, not connected to Robinhood Markets. {INDEPENDENT} {LEGAL.map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}</p>
      </div>
      <div className="foot-word" aria-hidden="true">REVKEY</div>
    </footer>
  );
}
