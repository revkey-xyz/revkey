import { BRAND, CHAIN, INDEPENDENT, TOKEN_LIVE } from "@/config/brand";
import { APP, HEADER } from "@/config/nav";
import { RULES } from "@/lib/scan/risk";

export function GET() {
  const pages = [APP, ...HEADER, { label: "Evidence", href: "/evidence" }, { label: "Plan", href: "/plan" }, { label: "Token", href: "/token" }, { label: "Privacy", href: "/privacy" }, { label: "Terms", href: "/terms" }];
  const t = [
    `# ${BRAND.name}`, "", `> ${BRAND.description}`, "",
    `Chain: ${CHAIN.name} (${CHAIN.id}). ${BRAND.name} has no contract of its own.`,
    `Token ${BRAND.symbol}: ${TOKEN_LIVE ? BRAND.ca : "not issued, no address exists"}. Scanning and revoking never require it.`,
    "Works today: approval scan from a pasted address, labels with reasons, revoking one or several, recipient check. Planned: browser notifications, several wallets, an API, a vault with two keys after an outside review.",
    "An incomplete scan is never a clean result. \"Fewer flags\" means that none of the listed facts was found; it does not mean that a spender can be trusted. A revoke cannot return tokens that were already taken.",
    `An independent project. ${INDEPENDENT}`, "",
    "## Label rule", ...RULES.map((r) => `- ${r.fact}: ${r.effect}`), "",
    "## Pages", ...pages.map((p) => `- [${p.label}](${BRAND.url}${p.href})`), "",
  ];
  return new Response(t.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
