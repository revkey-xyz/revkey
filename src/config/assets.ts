/* Every picture of the brand. Replace the files with `npm run assets -- <avatar> <banner> <logo>`, then raise V because caches keep the old ones. */
const V = "?v=2";
export const ASSETS = {
  /** Shown where WebGL is missing. */
  still: `/img/keyring.webp${V}`,
  share: `/og.webp${V}`,
  icon: `/icon-96.png${V}`,
  token: `/icon-512.png${V}`,
  favicon: `/favicon.ico${V}`,
  apple: `/apple-icon.png${V}`,
} as const;
