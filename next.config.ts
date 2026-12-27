import type { NextConfig } from "next";

const ownRpc = process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL ? new URL(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL).origin : "";
// Every host the browser may talk to: this site, the chain's public RPCs, the source registry, and the RPC set at build time.
const connect = ["'self'", "https://rpc.mainnet.chain.robinhood.com", "https://robinhood-rpc.publicnode.com", "https://sourcify.dev", ownRpc].filter(Boolean).join(" ");
const csp = [
  "default-src 'self'",
  // Next.js starts pages with small inline scripts; a nonce would make every page dynamic.
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  // data: is for the icons that wallets announce about themselves.
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src ${connect}`,
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  output: "standalone",
  distDir: process.env.NEXT_DIST_DIR || ".next",
  turbopack: { root: import.meta.dirname },
  outputFileTracingRoot: import.meta.dirname,
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    },
  ],
};
export default config;
