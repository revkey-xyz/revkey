// Single place to change the project's identity. Everything on the site reads from here.
// To publish the token address, replace the value of CA. Anything that is not 0x + 40 hex reads as "not launched".

const CA: string = "0xa5e789bb7f611c9e5f624761602d453b1d6f29b5";

/** True once the domain serves this site. While false, every page asks search engines not to index it. */
export const DOMAIN_LIVE = true;

export const isAddress = (v: string): v is `0x${string}` => /^0x[0-9a-fA-F]{40}$/.test(v);

const TICKER = "REVKEY";
const DOMAIN = "revkey.xyz";
/** An empty handle hides every X link. */
const X_HANDLE: string = "revkey_xyz";

export const BRAND = {
  name: "REVKEY",
  slug: "revkey",
  ticker: TICKER,
  symbol: `$${TICKER}`,
  domain: DOMAIN,
  url: `https://${DOMAIN}`,
  tagline: "Take back your keys",
  slogan: "Scan. Revoke. Relax.",
  description: "Find who can still move tokens out of a Robinhood Chain wallet, read why each approval matters, and shut off the ones you no longer want. No wallet is needed to look.",
  x: X_HANDLE ? `https://x.com/${X_HANDLE}` : "",
  xHandle: X_HANDLE ? `@${X_HANDLE}` : "",
  hasX: X_HANDLE.length > 0,
  /** Public source repository. Empty hides every link to it. */
  github: "https://github.com/revkey-xyz/revkey" as string,
  ca: CA,
} as const;

export const hasGithub = /^https:\/\/github\.com\/[^/]+\/[^/]+/.test(BRAND.github);

/** Said in the footer, the terms, llms.txt and the README. */
export const INDEPENDENT = "Not connected to any other wallet tool on this network.";

const PUBLIC_RPC = "https://rpc.mainnet.chain.robinhood.com";

export const CHAIN = {
  id: 4663,
  hex: "0x1237",
  name: "Robinhood Chain",
  nativeSymbol: "ETH",
  decimals: 18,
  publicRpc: PUBLIC_RPC,
  rpc: process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL || PUBLIC_RPC,
  /** Used for reads only when the first one fails. */
  fallbackRpc: "https://robinhood-rpc.publicnode.com",
  explorer: "https://robinhoodchain.blockscout.com",
} as const;

/** wallet_addEthereumChain parameters, for a wallet that does not know the chain yet. */
export const addChainParams = () => ({
  chainId: CHAIN.hex,
  chainName: CHAIN.name,
  rpcUrls: [CHAIN.publicRpc],
  blockExplorerUrls: [CHAIN.explorer],
  nativeCurrency: { name: "Ether", symbol: CHAIN.nativeSymbol, decimals: CHAIN.decimals },
});

export const TOKEN_LIVE = isAddress(BRAND.ca);
export const explorerAddress = (a: string) => `${CHAIN.explorer}/address/${a}`;
export const explorerToken = (a: string) => `${CHAIN.explorer}/token/${a}`;
export const explorerTx = (h: string) => `${CHAIN.explorer}/tx/${h}`;
export const shortAddress = (a: string, head = 6, tail = 4) => (a.length <= head + tail + 2 ? a : `${a.slice(0, head)}…${a.slice(-tail)}`);

/** True when the site runs against a chain on this computer (tests only). */
export const LOCAL_CHAIN = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(CHAIN.rpc);
