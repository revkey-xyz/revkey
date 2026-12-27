import type { MetadataRoute } from "next";
import { ASSETS } from "@/config/assets";
import { BRAND } from "@/config/brand";
export default function manifest(): MetadataRoute.Manifest {
  return { name: BRAND.name, short_name: BRAND.name, description: BRAND.description, start_url: "/app", display: "standalone", background_color: "#030107", theme_color: "#030107", icons: [{ src: ASSETS.token, sizes: "512x512", type: "image/png" }] };
}
