import type { Metadata } from "next";
import { Doc, Duo, Out, Table } from "@/components/doc/Doc";

export const metadata: Metadata = { title: "Approval risk", description: "The four kinds of token approval on Robinhood Chain, what each one lets a spender do, and when it ends.", alternates: { canonical: "/approvals" } };


export default function Page() {
  return (
    <Doc
      title="Small signature." hot="Long reach."
      lead="Four kinds of approval exist in common use. They differ in what they open, and in whether they ever end by themselves."
      basics={[["Ends by itself", "Only Permit2, and only if an end date was set"], ["Needs you again", "No. The spender acts alone"], ["Covers later deposits", "Yes, up to the approved amount"]]}
      next={{ label: "Builders", href: "/builders" }}
      sections={[
        { id: "kinds", title: "Four kinds", body: <Table head={["Kind", "What it opens", "How it ends"]} rows={[
          ["Token amount", <>An amount of one token, often without a limit. <Out href="https://eips.ethereum.org/EIPS/eip-20">ERC-20</Out></>, "Used up, or set to zero"],
          ["Whole collection", <>Every NFT you hold from a contract, including ones you get later. <Out href="https://eips.ethereum.org/EIPS/eip-721">ERC-721</Out> and <Out href="https://eips.ethereum.org/EIPS/eip-1155">ERC-1155</Out></>, "Switched off by you"],
          ["Single NFT", "One numbered item", "When the item moves, or you clear it"],
          ["Permit2", <>An amount of one token, passed on by a shared contract. <Out href="https://github.com/Uniswap/permit2">Permit2</Out></>, "On its end date unless the date is set to the maximum, when used up, or by lockdown"],
        ]} /> },
        { id: "layers", title: "Two layers", body: <p>With Permit2 you first approve the shared contract for a token. That approval is a gate: it is usually without a limit, and every right that apps receive inside Permit2 depends on it. Ending an inner right stops one app. Closing the gate stops every app that goes through Permit2 for that token, until you approve it again. The scanner lists the gate and the rights behind it on separate lines, and shows the gate even when no app holds a right at the moment.</p> },
        { id: "worst", title: "Worst signs", body: <Duo items={[
          ["A person holds the right", "Apps work through contracts. When the spender is an ordinary wallet, somebody can empty the token by hand."],
          ["There is no limit", "What you deposit next year is covered as well."],
          ["Nobody can read the code", "Without published source, not even an expert can say quickly what the spender does."],
          ["You cannot recall it", "If you do not know why the approval exists, ending it costs only gas. An app you still use will simply ask again."],
        ]} /> },
        { id: "habits", title: "Good habits", body: <Duo items={[
          ["Approve the amount you need", "Most wallets let you edit the number before you sign."],
          ["Keep a second wallet", "New apps get a wallet that holds little."],
          ["Look again after a scare", "When an app you used is in the news, check your approvals that day."],
          ["Read the recipient whole", "Matching the first and last characters is what look-alike addresses count on."],
        ]} /> },
      ]}
    />
  );
}
