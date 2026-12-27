import type { MetadataRoute } from "next";
import { BRAND } from "@/config/brand";
import { ALL_PAGES } from "@/config/nav";
export default function sitemap(): MetadataRoute.Sitemap {
  return ALL_PAGES.map((p) => ({ url: `${BRAND.url}${p === "/" ? "" : p}` }));
}
