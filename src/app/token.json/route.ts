import { ASSETS } from "@/config/assets";
import { BRAND, CHAIN, TOKEN_LIVE } from "@/config/brand";
import { ok } from "@/lib/server/respond";

/** Token details in the shape listing sites read. Empty where nothing is known yet. */
export const GET = () =>
  ok({ name: BRAND.name, symbol: BRAND.ticker, description: BRAND.description, image: `${BRAND.url}${ASSETS.token}`, website: BRAND.url, x: BRAND.x, github: BRAND.github, chainId: CHAIN.id, address: TOKEN_LIVE ? BRAND.ca : "" });
