import Link from "next/link";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { Ring } from "@/components/Ring";
import { APP } from "@/config/nav";
import { INNER } from "@/scene/poses";

export type Section = { id: string; title: string; body: React.ReactNode };
type Props = { title: string; hot: string; lead: string; basics: [string, string][]; sections: Section[]; next: { label: string; href: string }; action?: boolean };

/** Every reading page: a full-height opening, then a sheet with facts, a table of contents and sections. */
export function Doc({ title, hot, lead, basics, sections, next, action = true }: Props) {
  return (
    <>
      <Header />
      <main>
        <div className="page-head">
          <Ring poses={INNER} className="page-gl" />
          <div>
            <h1>{title} <span className="hot">{hot}</span></h1>
            <p className="lead">{lead}</p>
            {action ? <Link href={APP.href} className="pill pill-light">{APP.label}</Link> : null}
          </div>
        </div>
        <div className="sheet">
          <div className="wrap">
            <dl className="basics">{basics.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
            <nav className="contents" aria-label="On this page">{sections.map((s) => <a key={s.id} href={`#${s.id}`}>{s.title}</a>)}</nav>
            {sections.map((s) => <section key={s.id} id={s.id}><h2>{s.title}</h2><div className="prose">{s.body}</div></section>)}
            <Link href={next.href} className="onward"><span>Read on</span><b>{next.label}</b></Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

export const Table = ({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) => (
  <div className="grid-table"><table><thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>
);
export const Steps = ({ items }: { items: [string, string][] }) => <ol className="steps">{items.map(([a, b]) => <li key={a}><h3>{a}</h3><p>{b}</p></li>)}</ol>;
export const Duo = ({ items }: { items: [string, React.ReactNode][] }) => <div className="duo">{items.map(([a, b]) => <div key={a}><h3>{a}</h3><p>{b}</p></div>)}</div>;
export const Out = ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;
export const Tag = ({ later = false, children }: { later?: boolean; children: React.ReactNode }) => <span className={`tag${later ? " tag-later" : ""}`}>{children}</span>;
