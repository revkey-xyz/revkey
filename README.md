# REVKEY

REVKEY shows who can still move tokens out of a Robinhood Chain wallet. Apps ask for approvals and keep them after you leave, and nothing on the chain reminds you of them. Paste an address to see the open approvals with the reasons why each one matters, then close one or several from your own wallet.

Scan. Revoke. Relax. Take back your keys

## Read this before anything else

This repository is the code of https://revkey.xyz. You can also run the code yourself as described below.

- **Working today.** The approval scan (ERC-20 amounts, NFT collections, single NFTs, Permit2), labels with their reasons, revoking one or several approvals, and the recipient check.
- **Read from the chain.** Approval events show where to look. The amount or right shown always comes from a fresh call to the contract. Source availability comes from Sourcify, prices from Chainlink feeds.
- **A first visit is not a full scan.** It reads well-known contracts and the newest blocks, and says "Incomplete", what was read and what was not. Reading the whole chain through the public node takes from about an hour to several hours, because the node limits how fast it answers. On 27 December 2026 two thirds of all blocks took 42 minutes, and at a busy moment the scanner expected 3.9 hours for the whole chain.
- **The scanner has no contract of its own.** It never holds funds. Your wallet calls the token contract or Permit2 directly.
- **Planned, not built.** Browser notifications, several wallets at once, an API, and a vault with two keys, which would only follow after an outside review.
- **Not claimed.** A low label does not mean that a spender can be trusted, a revoke cannot return tokens that were already taken, and $REVKEY has no promised value.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages and API routes (Next.js App Router). |
| `src/components/` | Interface: `app/` is the scanner, `home/` the start page, `doc/` the reading pages, `wallet/` the wallet connection. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `chain.ts` (addresses, event topics, node limits), `lists.generated.ts` (well-known tokens and spenders with their sources), `evidence.ts`. |
| `src/lib/scan/` | The scan itself: block ranges, event decoding, live reads, label rule, revoke calls, recipient comparison, and their tests. |
| `src/lib/server/`, `src/lib/feeds/` | The request relay, the optional event index, limits and counters. |
| `src/scene/` | The key ring on the pages, built from primitives with three.js. |
| `contracts/` | `StaticReader.sol`, the read-only helper behind the live reads. It is not deployed anywhere. |
| `scripts/` | Start script, list builder, icon maker, the comparison script, and a local relay to the chain's node. |
| `public/` | Static images and icons. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

### What was checked for this snapshot

27 December 2026 (UTC), Node.js 25:

- `npm run typecheck`: no errors. `npm test`: 138 passed, 0 failed. `npm run build`: 13 pages, a not-found page and 8 generated routes.
- Four wallets compared with a separate script that collected every approval event up to block 147,471,089: 45, 353, 20 and 12 open approvals, no missing and no unexplained line, and every amount equal when read again. The first wallet was scanned over the whole chain, the other three over the block ranges that contain their events and the newest blocks. Their addresses are withheld, because they belong to people we do not know. `node scripts/compare.mjs <address>` repeats the test for any address: it shares no code with the scanner, and its list should match the page after a full search.
- Browser test on a fork of the chain, 24 checks passed: revoking one, seven and eight approvals, all 14 of a real address, and the refusal for a wallet that does not own them. Every allowance read 0 afterwards.
- Browser test with nine kinds of node failure, 18 checks passed: the page never presented a failed or partial scan as a finished one.
- Hostile contracts on the same fork: contracts that waste gas, answer with a flood of data, refuse a revoke or lie about it. All real approvals stayed listed, and one refusing contract did not hold up the other revokes.
- Not run: a revoke on the real network, real wallet apps (a stand-in wallet was used), and the event index with a real key. The index was only tested with made-up answers in the format of its documentation.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:7720. Everything works without configuration: the browser reads the chain directly, and falls back to this server's relay when it cannot. Without `BLOCKSCOUT_API_KEY` there is no event index, so older approvals appear only as the scan reaches their blocks. With or without it, a full scan walks through the whole chain block range by block range.

## Contracts

REVKEY has deployed none. `contracts/StaticReader.sol` holds the one piece of contract code: a read-only helper that bundles live reads. It is handed to the node as a state override with each `eth_call`, so it exists only inside that call. It asks every contract with `STATICCALL`; with an ordinary call, a hostile token could change what a genuine token answers later in the same bundle. Rebuild it with solc 0.8.37, optimizer on, 200 runs, evm version cancun, no metadata, and compare with `src/config/static-reader.ts`. The scanner talks to contracts that already exist: the token and NFT contracts themselves, and [Permit2](https://github.com/Uniswap/permit2) at `0x000000000022D473030F116dDEE9F6B43aC78BA3`.

## Check a revoke yourself

Before signing, compare the call in your wallet with the review window. Only these can appear:

| Right | Function | Value |
|---|---|---|
| Token amount | `approve(spender, amount)` | amount is 0 |
| Whole collection | `setApprovalForAll(operator, approved)` | approved is false |
| Single NFT | `approve(to, tokenId)` | `to` is the zero address |
| Permit2 | `lockdown((token, spender)[])` | the pairs you selected |

`src/lib/scan/revoke.ts` builds these calls and decodes them again. The page refuses to send anything else.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- **Robinhood Chain's public node** answers event searches and live reads. It allowed 30,000 blocks per search over all contracts on 27 December 2026 and slows down frequent callers.
- **PublicNode** answers live reads when the first node fails. It keeps no old events and is never asked for them.
- **Sourcify** says whether a spender's source is published. If it does not answer, the label says that this is unknown.
- **Chainlink feeds** give prices for a short list of tokens. Everything else is shown as having no price, never as worthless.
- **Blockscout** is an optional event index and needs a key. It only names approvals to ask about, so they show up sooner. No block counts as searched because of it, and a full search takes as long with it as without.
- **Tokens you do not know** can write themselves into any wallet's history. They are listed after the ones only the owner can have made, a contract that gives no answer is shown as such, and a copied name is marked.
- **Not visible to any scan:** signed permits that nobody has submitted, and contracts that grant rights without a standard event.
- Scan progress and the revoke log stay in the browser. The server does not store or log scanned addresses.

## Token

$REVKEY is the REVKEY token on Robinhood Chain. Contract address: `0xa5e789bb7f611c9e5f624761602d453b1d6f29b5`, launched on Pons on 27 December 2026 and shown on https://revkey.xyz/token. Any other address is not ours. It has no promised value. Token features (real-time alerts, watching several wallets, API quota) are a Concept; scanning and revoking stay free without it.

## Deploy your own

1. Build the `Dockerfile`, or import the repository into a Next.js host with the root `./`.
2. Set the variables you need. All of them are optional.

| Variable | What it is for | Format |
|---|---|---|
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared request counters across restarts and instances | `https://` address, and its token |
| `TRUST_PROXY_HEADERS` | Read the visitor's address from the proxy, for request limits | `1` |
| `CLIENT_IP_HEADER` | Header that carries it | header name, such as `cf-connecting-ip` |
| `ROBINHOOD_RPC_URL` | Node used by this server's relay | `https://` address |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | Node used by the browser, fixed at build time and public | `https://` address |
| `BLOCKSCOUT_API_KEY` | Event index that names approvals early; it does not shorten a full scan | starts with `proapi_` |

3. Point the domain at it, then check that `/` answers 200 and `/api/health` reports the newest block.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build` before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. The scan result, the revoke calls and the API routes are in scope; wallets, nodes, explorers and other apps are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). The fonts Host Grotesk, JetBrains Mono and Sofia Sans Extra Condensed are shipped under the SIL Open Font License, included in `src/fonts/`. Wallet logos belong to their projects and only identify the wallet. REVKEY is independent and has no ties to Robinhood Markets. Not connected to any other wallet tool on this network. The REVKEY name, logo and artwork belong to the project and are not licensed for reuse as a brand.
