/* Fixed addresses and event topics on Robinhood Chain (4663). Addresses were read from the chain; topics are keccak256 of the event signatures and are recomputed in a test. */
export const PERMIT2 = "0x000000000022d473030f116ddee9f6b43ac78ba3";
export const WETH = "0x0bd7d308f8e1639fab988df18a8011f41eacad73";
export const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";

/**
 * Contracts that call whatever anybody tells them to. An approval for one of them is an approval for everybody. Checked on
 * 27 December 2026 with a read on this chain: a stranger's call made each of them approve and read back an allowance.
 */
export const OPEN_CALLERS = new Set([
  "0xca11bde05977b3631167028862be2a173976ca11", // Multicall3
  "0x0000000000002bdbf1bf3279983603ec279cc6df", // Multicaller
  "0x00000000002fd5aeb385d324b580fca7c83823a0", // MulticallerWithSender
]);

export const EVENT = {
  /** Approval(address,address,uint256): ERC-20 with three topics, a single NFT with four. */
  approval: "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925",
  /** ApprovalForAll(address,address,bool): a whole ERC-721 or ERC-1155 collection. */
  approvalForAll: "0x17307eab39ab6107e8899845ad3d59bd9653f200f220920489ca2b5937696c31",
  permit2Approval: "0xda9fa7c1b00402c17d0161b249b1ab8bbec047c5a52207b9c112deffd817036b",
  permit2Permit: "0xc6a377bfc4eb120024a8ac08eef205be16b817020812c73223e81d1bdb9708ec",
  permit2Lockdown: "0x89b1add15eff56b3dfe299ad94e01f2b52fbcb80ae1a3baea6ae8c04cb2b98a4",
  transfer: "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
} as const;

/** Every approval event carries the owner as its first indexed value, so one query finds all five kinds. */
export const APPROVAL_EVENTS = [EVENT.approval, EVENT.approvalForAll, EVENT.permit2Approval, EVENT.permit2Permit, EVENT.permit2Lockdown];

/** Limits of the public RPC, measured 27 Dec 2026. */
export const SPAN_ANY_CONTRACT = 30_000;
export const SPAN_ONE_CONTRACT = 10_000_000;

/** Gas for one group of live reads. Below what every node allows, so a contract that burns it all wastes little time. */
export const GROUP_GAS = 30_000_000;
/**
 * The last question of every group goes to a built-in contract that uses exactly this much gas, and fails with less. If it
 * answers, every contract before it had at least as much, so a missing answer is that contract's own doing.
 */
export const METER = "0x0000000000000000000000000000000000000009";
/** Tells the block a call was answered from. This chain's own `block.number` is the one of the chain below it. */
export const CHAIN_INFO = "0x0000000000000000000000000000000000000064";
export const METER_GAS = 3_000_000;
