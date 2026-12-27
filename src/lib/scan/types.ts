/** What an approval lets a spender move: an amount of a token, a whole collection, one NFT, or an amount through Permit2. */
export type Kind = "token" | "collection" | "item" | "permit2";

export type RawLog = { address: string; topics: string[]; data: string; blockNumber: string; logIndex: string; transactionHash: string };

/** One approval as last written on the chain. It only says where to look: what counts is the live value read afterwards. */
export type Grant = {
  kind: Kind;
  /** Token or collection contract. */
  contract: string;
  spender: string;
  /** NFT number for kind "item", otherwise null. */
  item: string | null;
  /** Where it was last set. Null when it was found by asking the contract and no event has been read yet. */
  block: number | null;
  logIndex: number;
  tx: string | null;
  /** The earliest known event of the same approval, when it is another one. Many tokens write the event again whenever the spender uses it. */
  first?: { block: number; logIndex: number; tx: string };
};

export type Range = [from: number, to: number];

/**
 * Result of asking the contract now. "unknown" means the chain gave no answer yet; "silent" means the contract itself refused the
 * question. Neither is ever treated as closed.
 */
export type Live =
  | { state: "open"; amount: string | null; until: number | null; gate: string | null }
  | { state: "closed" }
  | { state: "silent"; why: string }
  | { state: "unknown"; why: string };

export type ContractFacts = { symbol: string; decimals: number | null; balance: string | null; supply: string | null; /** A price feed exists for this token, read or not. */ feed?: boolean; usd: number | null };
export type SpenderFacts = {
  /** "delegated" is a plain wallet that runs contract code through EIP-7702. */
  code: "contract" | "wallet" | "delegated" | null;
  /** Published source: true, false, or null when it could not be checked. */
  source: boolean | null;
  /** Name in the published source, chosen by whoever deployed it. */
  sourceName: string | null;
  /** Block of deployment when the source registry knows it. */
  born: number | null;
};

export type Finding = { grant: Grant; live: Live };
