import type { Metadata } from "next";
import { Doc } from "@/components/doc/Doc";

export const metadata: Metadata = { title: "Privacy", description: "Which data REVKEY handles, which services receive it, and what stays in your browser.", alternates: { canonical: "/privacy" } };

export default function Page() {
  return (
    <Doc
      title="Privacy," hot="in short." action={false}
      lead="No account, no cookies, no analytics. Some services must see the address you scan, and they are named here."
      basics={[["Cookies", "None"], ["Analytics", "None"], ["Last changed", "27 December 2026"]]}
      next={{ label: "Terms", href: "/terms" }}
      sections={[
        { id: "browser", title: "In your browser", body: <p>Scan progress, the log of your revokes and the name of the wallet app you last connected are stored in this browser. The bin button in the scanner removes the progress and the log. Disconnecting removes the wallet entry.</p> },
        { id: "server", title: "On our server", body: <p>The app does not store or log scanned addresses. When it is asked for the event index, or when your browser cannot reach the chain directly, an address passes through and is forgotten after the answer. To stop abuse, the server counts requests per network address, for a minute and, for the event index, for a day. The hosting provider and its network protection may keep their own technical logs.</p> },
        { id: "others", title: "At other services", body: <p>Robinhood Chain&apos;s public node and, as a fallback, PublicNode receive the scanned address together with your network address. Sourcify receives the addresses of spenders. If an index key is set up, Blockscout receives the scanned address from our server. Your wallet app has its own rules. Links to the explorer open its site.</p> },
        { id: "chain", title: "On the chain", body: <p>A revoke is a public transaction. Nobody can remove it afterwards.</p> },
      ]}
    />
  );
}
