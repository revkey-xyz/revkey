import type { Metadata } from "next";
import { Doc, Duo, Table, Tag } from "@/components/doc/Doc";

export const metadata: Metadata = { title: "Why it exists", description: "Token approvals outlive the visit they were made for. REVKEY lists them for Robinhood Chain wallets and helps you end them.", alternates: { canonical: "/why" } };

export default function Page() {
  return (
    <Doc
      title="You left." hot="Your approval stayed."
      lead="Using an app takes a minute. The right you gave it to move your tokens can last for years."
      basics={[["Made for", "Wallets on Robinhood Chain"], ["Costs", "Free to scan and free to revoke, apart from gas"], ["Holds", "Nothing of yours, at any time"]]}
      next={{ label: "Method", href: "/method" }}
      sections={[
        { id: "problem", title: "The problem", body: <>
          <p>Before an app can swap, lend or sell a token for you, the token&apos;s contract has to be told that the app may take it. That permission is called an approval. Many apps ask for one without a limit, so they never have to ask again.</p>
          <p>Closing the tab does not end it. If the app&apos;s contract has a flaw, or the permission went to a thief, the tokens can leave later, without another question to you.</p>
        </> },
        { id: "does", title: "What REVKEY does", body: <Table head={["What goes wrong", "What you get here", "State"]} rows={[
          ["Old approvals are invisible", "A list read from the chain, with the part that is still unread stated", <Tag key="1">Works</Tag>],
          ["No idea which one matters", "A label, and every fact that led to it", <Tag key="2">Works</Tag>],
          ["Closing them one by one is tedious", "Pick several; one step if your wallet can bundle", <Tag key="3">Works</Tag>],
          ["Sending to a look-alike address", "The recipient compared with your own history", <Tag key="4">Works</Tag>],
          ["Finding out too late", "A browser notification about new approvals", <Tag key="5" later>Planned</Tag>],
        ]} /> },
        { id: "principles", title: "How we decide", body: <Duo items={[
          ["Unknown is said out loud", "A page that failed to read something says so. It never shows an empty list as good news."],
          ["Reasons before colours", "Each label can be traced to facts that are open to everybody."],
          ["Free where it hurts", "Somebody in trouble should not have to buy a token first. Scanning and revoking stay free."],
          ["Least possible trust", "There is no REVKEY contract. Your wallet talks to the token contract directly."],
        ]} /> },
      ]}
    />
  );
}
