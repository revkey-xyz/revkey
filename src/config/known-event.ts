import type { KnownEvent } from "@/lib/scan/scan";

/**
 * An old approval of WETH on Robinhood Chain, made by a contract (LI.FI's), not by a person. Every scan first asks the node for
 * it; a node that leaves it out does not keep old events.
 */
export const KNOWN_EVENT: KnownEvent = {
  address: "0x0bd7d308f8e1639fab988df18a8011f41eacad73",
  topics: ["0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925", "0x000000000000000000000000b477751b76cf82d00a686a1232f5fcd772414af3"],
  block: 0x4a11ac,
  tx: "0x6766a37d487a56af41b43bc915ac5cc952769e1a2a7dee05e1644f9606ad8a61",
};
