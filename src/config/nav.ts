/* Every link of the site, in one place: header, footer, page order and sitemap read from here. */
export type NavItem = { label: string; href: string };
export const HEADER: NavItem[] = [
  { label: "Why", href: "/why" },
  { label: "Method", href: "/method" },
  { label: "Trust", href: "/trust" },
  { label: "Approval risk", href: "/approvals" },
  { label: "Builders", href: "/builders" },
  { label: "Questions", href: "/questions" },
];
export const APP: NavItem = { label: "Open scanner", href: "/app" };
export const FOOTER: { title: string; links: NavItem[] }[] = [
  { title: "Read", links: [HEADER[0], HEADER[1], HEADER[3], HEADER[5]] },
  { title: "Check us", links: [APP, HEADER[2], { label: "Evidence", href: "/evidence" }, HEADER[4], { label: "Plan", href: "/plan" }, { label: "Token", href: "/token" }] },
  { title: "Specs we use", links: [{ label: "ERC-20", href: "https://eips.ethereum.org/EIPS/eip-20" }, { label: "ERC-721", href: "https://eips.ethereum.org/EIPS/eip-721" }, { label: "EIP-5792", href: "https://eips.ethereum.org/EIPS/eip-5792" }, { label: "Permit2", href: "https://github.com/Uniswap/permit2" }] },
];
export const LEGAL: NavItem[] = [{ label: "Terms", href: "/terms" }, { label: "Privacy", href: "/privacy" }];
export const ALL_PAGES = ["/", APP.href, ...HEADER.map((h) => h.href), "/evidence", "/plan", "/token", ...LEGAL.map((l) => l.href)];
