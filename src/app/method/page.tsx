import type { Metadata } from "next";
import { Doc, Out, Steps, Table } from "@/components/doc/Doc";
import { KNOWN_SPENDERS, LISTS_META, PRICED } from "@/config/lists.generated";
import { shortAddress } from "@/config/brand";
import { RULES } from "@/lib/scan/risk";

export const metadata: Metadata = { title: "Method", description: "How REVKEY finds approvals on Robinhood Chain, confirms each one with the contract, labels it and checks that a revoke worked.", alternates: { canonical: "/method" } };

export default function Page() {
  return (
    <Doc
      title="Events hint." hot="Contracts answer."
      lead="An event says that an approval was made once. Only the contract can say what is allowed today, so it is always asked."
      basics={[["Looks for", "Five approval events, in every contract"], ["Confirms with", "A direct question to each contract"], ["Starts with", "The newest blocks, then backwards"]]}
      next={{ label: "Trust", href: "/trust" }}
      sections={[
        { id: "steps", title: "The scan", body: <Steps items={[
          ["Test the node", "The first request asks for one old event that is known to exist. A node that leaves it out does not keep history, and the scan stops there."],
          ["Read the likely places", "Permit2's full history for the wallet and the token approvals it depends on, then well-known tokens with well-known spenders. This gives early results and never counts as a finished search."],
          ["Walk through the chain", "Every contract is searched for the wallet's approval events, 30,000 blocks per request. A request that fails leaves a gap, the search goes on, and the gap stays on the list."],
          ["Ask each contract", "allowance, isApprovedForAll, getApproved, or Permit2's own allowance with its end date. Zero or expired ones are dropped."],
          ["Make sure of silence", "Each group of questions ends with a gas meter. If the meter did not run, a contract wasted the gas, and the group is split until that contract stands alone. Its silence is then reported as its own."],
          ["Look up the spender", "Whether it is a contract, and whether Sourcify has its source code."],
        ]} /> },
        { id: "complete", title: "Complete or not", body: <>
          <p>A search is called complete only when every block from the first to the newest was read for every contract, and every approval found has a live answer. Anything less reads as incomplete, with the percentage and the missing blocks.</p>
          <p>A full search takes from about an hour to several hours, because the public node limits how fast it answers. On 27 December 2026 two thirds of all blocks took 42 minutes, and at a busy moment the scanner expected 3.9 hours for the whole chain. It shows its own estimate while it reads. The first visit reads the newest part; you decide whether to go on. The place is remembered in your browser.</p>
          <p>Dates are worked out from the times of about a dozen blocks spread over the chain, so they say “about”.</p>
        </> },
        { id: "labels", title: "The labels", body: <>
          <p>Points are added per fact. Three or more read as “High risk”, one or two as “Needs a look”, none as “Fewer flags”. The last one means that none of these facts was found. It does not mean that the spender can be trusted.</p>
          <Table head={["Fact", "Effect"]} rows={RULES.map((r) => [r.fact, r.effect])} />
        </> },
        { id: "names", title: "Names we show", body: <>
          <p>A spender only gets a name here when its own project prints the address. Any other name comes from the author of the contract, and is marked that way. The same goes for tokens: only those on our price list are recognised, by address.</p>
          <Table head={["Name", "Address", "Printed at"]} rows={KNOWN_SPENDERS.map((k) => [k.name, <code key="a" title={k.address}>{shortAddress(k.address, 8, 6)}</code>, <Out key="b" href={k.source}>{new URL(k.source).hostname}</Out>])} />
        </> },
        { id: "prices", title: "Prices", body: <p>{PRICED.length} tokens have a price here, each from its Chainlink feed on Robinhood Chain. A token without a feed is shown as “no price” and is never counted as worthless. The list of common tokens was sampled from the chain around block {LISTS_META.block.toLocaleString("en-US")}.</p> },
        { id: "revoke", title: "The revoke", body: <Steps items={[
          ["Built in your browser", "The page prepares the plainest call that ends the right: approve zero, setApprovalForAll false, or Permit2 lockdown."],
          ["Decoded again", "The finished data is read back and shown to you. A call that could give a right is refused."],
          ["Sent by your wallet", "In one step when the wallet reports that it can, otherwise one after another. A call that its contract refuses does not hold up the others."],
          ["Checked with the contract", "A receipt is not enough. The contract is asked again, and only its answer closes the line."],
        ]} /> },
      ]}
    />
  );
}
