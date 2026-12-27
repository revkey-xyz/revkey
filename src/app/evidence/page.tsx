import type { Metadata } from "next";
import { Doc, Out, Table } from "@/components/doc/Doc";
import { BRAND, explorerTx, hasGithub } from "@/config/brand";
import { CHECKED, CHECKED_ON, EVIDENCE_TXS, NOT_CHECKED, WALLETS } from "@/config/evidence";

export const metadata: Metadata = { title: "Evidence", description: "What was tested in REVKEY, with real results, and what was not.", alternates: { canonical: "/evidence" } };

export default function Page() {
  return (
    <Doc
      title="Tested." hot="And not tested."
      lead="Claims are easy. Here is what was run before this version went out, and what still has to be shown."
      basics={[["Last run", CHECKED_ON], ["Wallets compared with the chain", String(WALLETS.length)], ["Public revokes so far", String(EVIDENCE_TXS.length)]]}
      next={{ label: "Plan", href: "/plan" }}
      sections={[
        { id: "wallets", title: "Real wallets", body: <><p>For each wallet, every approval event was collected by a separate script that shares no code with the scanner. Both lists were then compared, and each open amount was read from its contract again. For the first wallet the scanner went through every block of the chain. For the others it read only the ranges in which the separate script had seen events, plus the newest blocks. The wallets belong to people we do not know, so their addresses are withheld. {hasGithub ? <>To repeat the test with an address of your own, run <code>scripts/compare.mjs</code> from <Out href={BRAND.github}>our code</Out> and compare its list with the page.</> : null}</p><Table head={["Wallet", "Open approvals", "Result"]} rows={WALLETS.map((w) => [w.wallet, w.open, w.result])} /></> },
        { id: "run", title: "What was run", body: <Table head={["Test", "Result"]} rows={CHECKED.map((c) => [c.what, c.result])} /> },
        { id: "open", title: "Not tested", body: <Table head={["Part", "Why"]} rows={NOT_CHECKED.map((c) => [c.what, c.why])} /> },
        { id: "txs", title: "On the chain", body: EVIDENCE_TXS.length ? <Table head={["What", "Transaction"]} rows={EVIDENCE_TXS.map((t) => [t.what, <Out key="t" href={explorerTx(t.tx)}>{t.tx}</Out>])} /> : <p>No revoke by the team has been published on Robinhood Chain yet. When there is one, its transaction is linked here.</p> },
      ]}
    />
  );
}
