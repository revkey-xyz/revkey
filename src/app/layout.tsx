import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { WalletModalProvider } from "@/components/wallet/WalletButton";
import { WalletProvider } from "@/components/wallet/WalletProvider";
import { ASSETS } from "@/config/assets";
import { BRAND, DOMAIN_LIVE } from "@/config/brand";
import "./globals.css";

const display = localFont({ src: "../fonts/sofiaxc.woff2", variable: "--display", weight: "800", display: "swap" });
const body = localFont({ src: "../fonts/hostgrotesk.woff2", variable: "--body", weight: "400 600", display: "swap" });
const mono = localFont({ src: "../fonts/jetbrainsmono.woff2", variable: "--mono", weight: "400", display: "swap" });

const title = `${BRAND.name}: ${BRAND.tagline}`;
export const metadata: Metadata = {
  metadataBase: new URL(BRAND.url),
  title: { default: title, template: `%s | ${BRAND.name}` },
  description: BRAND.description,
  applicationName: BRAND.name,
  referrer: "no-referrer",
  icons: { icon: [{ url: ASSETS.favicon, sizes: "48x48" }, { url: ASSETS.icon, type: "image/png", sizes: "96x96" }], apple: ASSETS.apple },
  openGraph: { type: "website", siteName: BRAND.name, title, description: BRAND.description, url: BRAND.url, images: [{ url: ASSETS.share, width: 1200, height: 630, alt: `${BRAND.name}. ${BRAND.slogan}` }] },
  twitter: { card: "summary_large_image", title, description: BRAND.description, images: [ASSETS.share], ...(BRAND.hasX ? { site: BRAND.xHandle } : {}) },
  ...(DOMAIN_LIVE ? {} : { robots: { index: false, follow: false } }),
};
export const viewport: Viewport = { themeColor: "#030107", width: "device-width", initialScale: 1 };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <body><WalletProvider><WalletModalProvider>{children}</WalletModalProvider></WalletProvider></body>
    </html>
  );
}
