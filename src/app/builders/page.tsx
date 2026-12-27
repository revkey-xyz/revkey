import type { Metadata } from "next";
import { Doc, Out, Table, Tag } from "@/components/doc/Doc";

export const metadata: Metadata = { title: "Builders", description: "The queries, limits and call formats REVKEY uses on Robinhood Chain, so you can repeat a scan yourself.", alternates: { canonical: "/builders" } };

const LOGS = `// All approvals an address ever made, in one window of blocks.
// The owner is the second topic of each event, so one query covers all five.
{
  method: "eth_getLogs",
  params: [{
    fromBlock, toBlock,            // at most 30,000 blocks apart
    topics: [
      [APPROVAL, APPROVAL_FOR_ALL, PERMIT2_APPROVAL, PERMIT2_PERMIT, PERMIT2_LOCKDOWN],
      pad(owner)
    ]
  }]
}`;
const LIVE = `// An event is only a hint. The contract decides.
token.allowance(owner, spender)            // 0 means closed
nft.isApprovedForAll(owner, operator)
nft.getApproved(id)                        // and ownerOf(id) must be the owner
permit2.allowance(owner, token, spender)   // amount, end date, nonce`;

export default function Page() {
  return (
    <Doc
      title="Repeat it" hot="yourself."
      lead="Nothing here needs our server. These are the exact questions the scanner asks, and the limits it ran into."
      basics={[["Network", "Robinhood Chain, id 4663"], ["Our own API", "Planned, not available"], ["Contract of its own", "The scanner has none"]]}
      next={{ label: "Questions", href: "/questions" }}
      sections={[
        { id: "find", title: "Find them", body: <><p>One log query per window finds every kind of approval.</p><pre className="listing" tabIndex={0}>{LOGS}</pre></> },
        { id: "confirm", title: "Confirm them", body: <><p>The live reads are bundled, and each one is a STATICCALL. Do the same, or send one request per contract: with an ordinary CALL, one contract could influence what the next one answers. Our bundle runs a small read-only helper that is never deployed. Its code is handed to the node with each request, as a state override. A hostile contract can still burn the gas of the whole bundle, so the last call goes to the built-in contract at address 9, which needs exactly 3,000,000 gas. If it fails, the bundle is split and asked again.</p><pre className="listing" tabIndex={0}>{LIVE}</pre></> },
        { id: "limits", title: "Node limits", body: <>
          <p>Measured on the public node on 27 December 2026. They can change without notice.</p>
          <Table head={["Question", "Limit we met"]} rows={[
            ["Logs of every contract", "30,000 blocks per request"],
            ["Logs of one contract, single topics", "10,000,000 blocks per request"],
            ["Logs of several contracts at once", "100,000 blocks per request"],
            ["Steady pace", "Between one and two log requests per second for one visitor"],
            ["Gas of one read", "Runs out between 40,000,000 and 60,000,000"],
            ["Older state", "Not kept; live reads only"],
          ]} />
        </> },
        { id: "bundle", title: "Bundled calls", body: <p>The page asks the wallet with <code>wallet_getCapabilities</code> whether it can send several calls as one on this chain, and uses <code>wallet_sendCalls</code> with <code>atomicRequired</code> set. See <Out href="https://eips.ethereum.org/EIPS/eip-5792">EIP-5792</Out>. If the wallet does not say yes, the calls go out one after another.</p> },
        { id: "later", title: "Later", body: <Table head={["Part", "State"]} rows={[["Scan results as an API", <Tag key="a" later>Planned</Tag>], ["Watching several wallets", <Tag key="b" later>Planned</Tag>]]} /> },
      ]}
    />
  );
}
