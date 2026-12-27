import type { Metadata } from "next";
import { Doc, Duo, Out, Table, Tag } from "@/components/doc/Doc";
import { BRAND, TOKEN_LIVE, explorerToken } from "@/config/brand";
import { TokenAddress } from "@/components/doc/TokenAddress";

export const metadata: Metadata = { title: "Token", description: `${BRAND.symbol}, the ${BRAND.name} token on Robinhood Chain: its address, and which features are only a concept.`, alternates: { canonical: "/token" } };

export default function Page() {
  return (
    <Doc
      title="A token" hot="you do not need."
      lead="Finding and ending approvals is free, with or without it. People in trouble should not have to buy anything first."
      basics={[["Name", `${BRAND.name}, ${BRAND.symbol}`], ["Network", "Robinhood Chain"], ["State", TOKEN_LIVE ? "Issued" : "Not issued yet"]]}
      next={{ label: "Evidence", href: "/evidence" }}
      sections={[
        { id: "address", title: "Address", body: TOKEN_LIVE ? <><TokenAddress /><p style={{ marginTop: 18 }}>This is the only address. <Out href={explorerToken(BRAND.ca)}>View it in the explorer</Out>. It was launched on Pons on 27 December 2026: <Out href={`https://ponsfamily.com/launchpad/${BRAND.ca}`}>launch page</Out>.</p></> : <><p>There is no {BRAND.symbol} contract yet. Whoever offers you one today is not from this project. When it exists, its address appears here and at <a href="/token.json">token.json</a>.</p><p className="aside">Nobody from the team will send you an address in a private message.</p></> },
        { id: "features", title: "Token features", body: <><p>These are ideas for services that cost money to run. None of them exists, and nothing about them is promised.</p><Table head={["Idea", "State"]} rows={[["Real-time alerts for watched wallets", <Tag key="a" later>Concept</Tag>], ["Watching many wallets at once", <Tag key="b" later>Concept</Tag>], ["A larger API quota", <Tag key="c" later>Concept</Tag>]]} /></> },
        { id: "not", title: "What it is not", body: <Duo items={[["Not a key to the scanner", "No part of the scanner checks whether you hold it."], ["Not a share", "It gives no claim on the project or its income."], ["Not an investment offer", "The price can go to zero. Do not spend what you need."], ["Not a Robinhood product", "The project uses the network and has no other connection to Robinhood Markets."]]} /> },
      ]}
    />
  );
}
