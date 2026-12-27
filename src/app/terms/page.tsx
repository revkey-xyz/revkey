import type { Metadata } from "next";
import { Doc } from "@/components/doc/Doc";
import { INDEPENDENT } from "@/config/brand";

export const metadata: Metadata = { title: "Terms", description: "The conditions for using REVKEY.", alternates: { canonical: "/terms" } };

export default function Page() {
  return (
    <Doc
      title="Terms," hot="in short." action={false}
      lead="REVKEY is a free reading and revoking tool. You decide what to sign, and you carry the consequences."
      basics={[["Price", "Free"], ["Custody", "None"], ["Last changed", "27 December 2026"]]}
      next={{ label: "Privacy", href: "/privacy" }}
      sections={[
        { id: "tool", title: "The tool", body: <p>The site reads public data and prepares transactions that end approvals. It is offered as it is. Results can be incomplete or wrong, because nodes, contracts and other services can fail. An empty list or a low label is not advice to trust anything.</p> },
        { id: "you", title: "Your part", body: <p>Check every call in your wallet before you sign it. Transactions cannot be undone and cost gas even when they fail. Ending an approval can affect open orders or positions in other apps.</p> },
        { id: "never", title: "No advice", body: <p>Nothing here is financial, legal or tax advice. The project does not recover stolen funds, and does not work with anybody who claims to.</p> },
        { id: "liability", title: "Liability", body: <p>As far as the law allows, the project is not liable for losses that come from using the site, from other services or from a compromised wallet or device.</p> },
        { id: "links", title: "Independence", body: <p>REVKEY is an independent project. It has no ties to Robinhood Markets or to the projects whose addresses it names. Their names belong to them. {INDEPENDENT}</p> },
      ]}
    />
  );
}
