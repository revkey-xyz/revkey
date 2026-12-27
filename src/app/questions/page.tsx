import type { Metadata } from "next";
import { Doc } from "@/components/doc/Doc";
import { BRAND, TOKEN_LIVE } from "@/config/brand";

export const metadata: Metadata = { title: "Questions", description: "Short answers about scanning a wallet, revoking approvals, gas, privacy and the token.", alternates: { canonical: "/questions" } };

const Faq = ({ items }: { items: [string, string][] }) => <div className="faq">{items.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>;

export default function Page() {
  return (
    <Doc
      title="Asked often," hot="answered plainly."
      lead="If your question is urgent: open the scanner, paste your address, and start with the lines marked “High risk”."
      basics={[["To look", "Only an address"], ["To revoke", "The wallet itself, and some ETH for gas"], ["Fee for REVKEY", "None"]]}
      next={{ label: "Why", href: "/why" }}
      sections={[
        { id: "scan", title: "Scanning", body: <Faq items={[
          ["Do I have to connect my wallet?", "Not to look. Any address can be scanned. Connecting is only needed to send a revoke."],
          ["Why is my result incomplete?", "Because part of the chain has not been read yet. The first visit covers the newest blocks. Choose “Search the whole chain” to read the rest, and pause whenever you like."],
          ["Can an approval be missing after a complete search?", "Yes, if its contract does not follow the common standards and leaves no usual event. Signed permits that nobody has submitted are also invisible."],
          ["Why do I see an approval I never made?", "You may have accepted it as part of another action. Spam contracts also write false approvals. Lines of tokens we do not recognise are listed last, with their contract, so you can look them up."],
        ]} /> },
        { id: "revoke", title: "Revoking", body: <Faq items={[
          ["What does it cost?", "The network fee for each transaction. Bundled calls are one transaction."],
          ["Will an app stop working?", "It will ask for approval again the next time you use it. Funds already inside an app are not touched, though some orders or loans may rely on the approval, so check open positions first."],
          ["Can I get stolen tokens back?", "No. A revoke only prevents further use of that approval."],
          ["It says still open after I revoked. Why?", "The contract still reports a right. A few contracts ignore zero, and an app may have been approved again in between. Read the transaction in the explorer."],
        ]} /> },
        { id: "address", title: "Recipients", body: <Faq items={[
          ["What is a look-alike address?", "An address made to start and end like one you know. It is placed in your history so that you copy the wrong one."],
          ["What does “only a token we do not know links you” mean?", "A contract can report a transfer from your wallet that never happened. We only say that you sent something after reading the transaction and finding your wallet as its sender."],
          ["Does no warning mean I can send?", "No. It means that none of the checks found something in the history that was read. Confirm large transfers with the owner."],
        ]} /> },
        { id: "token", title: "The token", body: <Faq items={[
          [`Is ${BRAND.symbol} needed?`, "No. Scanning, labels, revoking and recipient checks work without it and stay free."],
          ["Where is the contract address?", TOKEN_LIVE ? "On the token page of this site. Any other address is not ours." : "There is none yet. Any address you are sent today is not ours. It will be printed on the token page of this site."],
        ]} /> },
      ]}
    />
  );
}
