import type { Metadata } from "next";
import { Doc, Duo, Table } from "@/components/doc/Doc";
import { EXPECTED } from "@/lib/scan/revoke";

export const metadata: Metadata = { title: "Trust", description: "What REVKEY can and cannot do, who sees the address you scan, and how to check the calls you sign.", alternates: { canonical: "/trust" } };

export default function Page() {
  return (
    <Doc
      title="Do not trust us." hot="Check the call."
      lead="REVKEY has no contract, no custody and no special right. The worst this page can do is show you something wrong, so it shows you how to check."
      basics={[["Asks for a recovery phrase", "Never"], ["Contract of its own", "The scanner has none"], ["Accounts or sign-ups", "None"]]}
      next={{ label: "Approval risk", href: "/approvals" }}
      sections={[
        { id: "sees", title: "Who sees what", body: <>
          <p>Reading a public chain still means asking somebody for the data. These are the parties, and what reaches them.</p>
          <Table head={["Party", "What it receives", "When"]} rows={[
            ["Robinhood Chain's public node", "The scanned address and your network address", "Every scan"],
            ["PublicNode", "The same, for live reads", "Only if the first node fails"],
            ["Sourcify", "Addresses of spenders, not of your wallet", "When a spender's source is looked up"],
            ["This site's server", "The scanned address, passed on and neither stored nor logged by the app", "When the page asks the event index, and when the direct connection fails"],
            ["Blockscout", "The scanned address, sent by our server", "Only if this site has an index key set up"],
          ]} />
          <p>An event index can name approvals within seconds, before the search has reached their blocks. It cannot prove that it named all of them. So a block only counts as searched when the chain itself was read, and a full search takes as long with the index as without it.</p>
          <p className="aside">The address you scan is kept in the part of the page link after the # sign, which browsers do not send to servers. Anybody you give the full link to can read it.</p>
        </> },
        { id: "sign", title: "Before you sign", body: <><Duo items={[
          ["Compare the contract", "Your wallet should name the token contract itself, or Permit2. It should never be an address called REVKEY."],
          ["Compare the call", "Each kind has its own call, listed in the table below. If your wallet shows something else, reject it."],
          ["Expect gas, nothing more", "A revoke sends no ETH along. You pay gas and nothing else."],
          ["Expect no message from us", "Nobody from the team starts a conversation. Support that finds you first is a thief."],
        ]} />
          <Table head={["You close", "Call", "Sent to", "What it contains"]} rows={Object.values(EXPECTED).map((e) => [e.what, <code key={e.what}>{e.method}</code>, e.to, e.shows])} />
        </> },
        { id: "limits", title: "What it cannot do", body: <Duo items={[
          ["Undo a theft", "Tokens that left are gone. Ending the approval only stops the next withdrawal."],
          ["Fix a leaked phrase", "Whoever has your recovery phrase needs no approval. Send the remaining tokens to a fresh wallet."],
          ["See unused signatures", "A signed permit is invisible until somebody submits it."],
          ["Judge intentions", "The labels describe facts. A tidy contract can still belong to a bad app."],
        ]} /> },
        { id: "fail", title: "When reading fails", body: <p>The chain&apos;s node can be slow, limit us or be blocked by your provider. In each case the page keeps what it already found, names the blocks that stayed unread, and calls the search incomplete. A contract that refuses to answer is listed apart, neither open nor closed.</p> },
        { id: "spam", title: "Hostile tokens", body: <Duo items={[
          ["They can enter your list", "Any contract can write an approval in your name. Lines of tokens we do not recognise come after the others and say so."],
          ["They cannot silence the rest", "A contract that wastes the gas of a request is asked alone, and the others are asked again without it."],
          ["They cannot block a revoke", "A call its contract refuses is marked, and the next one goes out. A refusing call is left out before several are sent as one."],
          ["Their names prove nothing", "Only the address says which token it is. A copied name is marked as not the one we know."],
        ]} /> },
      ]}
    />
  );
}
