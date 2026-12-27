import { KNOWN_SPENDERS } from "@/config/lists.generated";
import { isAddress } from "@/config/brand";

/**
 * The project's own demo wallet. Paste its address here once it holds a few approvals made on purpose; it then becomes the
 * example on the start page and in the scanner, labelled as ours. Empty: the example is a well-known app contract.
 */
export const TEAM_WALLET: string = "";

export type Example = { address: string; label: string; note: string };
/** Never a stranger's wallet: an example must not lead visitors to somebody's weak spots. */
export function pickExample(team: string): Example {
  if (isAddress(team)) return { address: team.toLowerCase(), label: "Our demo wallet", note: "The example is a wallet of this project, with approvals made for showing. It is read live." };
  const lifi = KNOWN_SPENDERS.find((k) => k.name === "LI.FI Diamond")!;
  return { address: lifi.address, label: "Example: an app contract", note: "The example is the public contract of LI.FI, a swap service, read live. It is nobody's wallet: contracts approve each other as part of their work. We have no ties to LI.FI." };
}
export const EXAMPLE = pickExample(TEAM_WALLET);
