import type { Metadata } from "next";
import { Doc, Table, Tag } from "@/components/doc/Doc";

export const metadata: Metadata = { title: "Plan", description: "What works in REVKEY today and what is planned, without dates we cannot keep.", alternates: { canonical: "/plan" } };

export default function Page() {
  return (
    <Doc
      title="Built first." hot="Announced second."
      lead="Everything under “Works” can be used on this site today. The rest is an intention, and may change."
      basics={[["Stage one", "Working"], ["Stage two", "Planned"], ["Stage three", "Planned"]]}
      next={{ label: "Token", href: "/token" }}
      sections={[
        { id: "one", title: "Stage one", body: <Table head={["Part", "State"]} rows={[["Approval scan from a pasted address", <Tag key="1">Works</Tag>], ["Labels with their reasons", <Tag key="2">Works</Tag>], ["Revoke one or several", <Tag key="3">Works</Tag>], ["Recipient check", <Tag key="4">Works</Tag>]]} /> },
        { id: "two", title: "Stage two", body: <><Table head={["Part", "State"]} rows={[["Browser notification about a new approval", <Tag key="1" later>Planned</Tag>]]} /><p style={{ marginTop: 18 }}>Notifications need something that watches while your tab is closed. That means keeping an address on a server, so it will be off until you switch it on, with its own privacy text.</p></> },
        { id: "three", title: "Stage three", body: <><Table head={["Part", "State"]} rows={[["Several wallets side by side", <Tag key="1" later>Planned</Tag>], ["An API for other apps", <Tag key="2" later>Planned</Tag>], ["A vault that needs two keys", <Tag key="3" later>Planned</Tag>]]} /><p style={{ marginTop: 18 }}>The vault would hold funds, so it only comes after an outside review of its contract. The scanner has no contract of its own.</p></> },
      ]}
    />
  );
}
