/* Only facts: each line was observed on the day named here. Update it together with a new run. */
export const CHECKED_ON = "27 December 2026";
/** Real wallets of people who did not ask to be examples, so their addresses are not published. */
export const WALLETS: { wallet: string; open: string; result: string }[] = [
  { wallet: "Wallet 1", open: "45", result: "Same list, same amounts. The scanner read the whole chain itself" },
  { wallet: "Wallet 2", open: "353", result: "Same list, same amounts" },
  { wallet: "Wallet 3", open: "20", result: "Same list, same amounts. One approval was made during the test and was found as well" },
  { wallet: "Wallet 4", open: "12", result: "Same list, same amounts. Eight approvals were made during the test and were found as well" },
];
export const CHECKED: { what: string; result: string }[] = [
  { what: "Revoke one approval, on a copy of the chain", result: "The allowance read 0 afterwards; the others were unchanged" },
  { what: "Revoke seven more, one transaction after another", result: "Token, Permit2 and NFT rights all read as closed, with 5 transactions" },
  { what: "Revoke eight in one step", result: "All read as closed after one transaction" },
  { what: "Close all approvals of a real address, on the copy", result: "14 of 14 read as closed" },
  { what: "Nine hostile contracts in the list, on the copy", result: "All 9 real approvals still listed. Contracts that waste the gas are shown as giving no answer" },
  { what: "A token that refuses, or lies about, its revoke", result: "Marked on its own line; every other approval in the queue was closed" },
  { what: "Connect a different wallet", result: "No send button is offered" },
  { what: "Compare a made-up look-alike with a real address's history", result: "Recognised: same first 4 and last 6 characters as an address used 52 times" },
  { what: "Nine ways for the chain's node to fail", result: "Each one reads as incomplete or unreadable, never as an empty result" },
  { what: "Automatic tests of the scan, labels and calls", result: "138 passed, 0 failed" },
];
export const NOT_CHECKED: { what: string; why: string }[] = [
  { what: "A revoke on the real network", why: "The team has not sent one yet. The copy of the chain should behave the same way, but it is a copy" },
  { what: "Real wallet apps", why: "The tests used a stand-in wallet. Bundled calls depend on what your wallet reports" },
  { what: "The event index", why: "It needs a key that has not been set up. It was only tested with made-up answers in the format of its documentation" },
  { what: "Very busy addresses", why: "One address with about 30,000 approvals was left out. Its list would be slow to open" },
];
/** Revokes sent on Robinhood Chain by the team, for everybody to look up. */
export const EVIDENCE_TXS: { what: string; tx: string }[] = [];
