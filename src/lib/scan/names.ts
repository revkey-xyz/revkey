import { USDG, WETH } from "@/config/chain";
import { COMMON_COLLECTIONS, COMMON_TOKENS, PRICED } from "@/config/lists.generated";

/*
 * Names of tokens. Whoever deploys a contract writes its name, so a name proves nothing: only the address says which token it is.
 * The tokens on our own list are recognised by address and shown with the symbol from the list; every other name is marked.
 */
const KNOWN = new Map([...PRICED.map((p): [string, string] => [p.address, p.symbol]), [USDG, "USDG"], [WETH, "WETH"]]);
const LISTED = new Set([...KNOWN.keys(), ...COMMON_TOKENS, ...COMMON_COLLECTIONS]);

/** The symbol of a token recognised by its address, or null. */
export const knownSymbol = (contract: string) => KNOWN.get(contract.toLowerCase()) ?? null;
export const isKnownToken = (contract: string) => KNOWN.has(contract.toLowerCase());
/** Often used on the chain, which only decides what is read first. */
export const isListed = (contract: string) => LISTED.has(contract.toLowerCase());

const LINK = /:\/\/|javascript:|data:|\bwww\b|[\p{L}\p{N}-][.\u3002]\p{L}{2,}|0x[0-9a-f]{4}/iu;
/** Drawn as nothing, though they count as letters. */
const HIDDEN = /[\u115f\u1160\u3164\uffa0]/gu;

/**
 * Text from a contract is written by strangers. Control and direction characters, pictures and piled-up accents are removed, the
 * length is capped, and a name that is a web address or a contract address is dropped, because the list would advertise it.
 */
export function cleanText(v: string, max = 24): string {
  const flat = v.slice(0, 2_000).normalize("NFKC").replace(HIDDEN, "").replace(/[\p{C}\p{Zl}\p{Zp}\p{So}\p{Sk}\p{Me}\p{Extended_Pictographic}\u{1f1e6}-\u{1f1ff}\ufe00-\ufe0f]/gu, "").trim();
  if (LINK.test(flat)) return "";
  // One accent per letter is writing; more are used to cover the lines above and below.
  return [...flat.replace(/(\p{Mn})\p{Mn}+/gu, "$1").replace(/^\p{M}+/u, "").replace(/\s+/g, " ")].slice(0, max).join("").trim();
}

/** Letters of other alphabets that look like Latin capitals. */
const TWINS: Record<string, string> = Object.fromEntries(
  [..."АВЕЅІЈКМНОРСТУХҮԌԚԜ"].map((c, i) => [c, "ABESIJKMHOPCTYXYGQW"[i]]).concat([..."ΑΒΕΖΗΙΚΜΝΟΡΤΥΧ"].map((c, i) => [c, "ABEZHIKMNOPTYX"[i]]), [["0", "O"], ["1", "I"], ["L", "I"], ["5", "S"], ["Ꮪ", "S"], ["Ꮐ", "G"], ["$", "S"], ["₮", "T"]]),
);
const plain = (v: string) => [...v.normalize("NFKD").toUpperCase()].filter((c) => !/\p{M}/u.test(c)).map((c) => TWINS[c] ?? c).join("");
const FAMOUS = new Map([...KNOWN.values()].map((s) => [plain(s), s]));

/** The known token whose name another contract carries, or null. */
export function borrowedName(contract: string, name: string): string | null {
  if (isKnownToken(contract)) return null;
  // A dollar sign may stand for an S or just decorate the name.
  for (const words of [name, name.replaceAll("$", " ")].map((n) => plain(n).split(/[^\p{L}\p{N}]+/u))) for (const w of [...words, words.join("")]) if (FAMOUS.has(w)) return FAMOUS.get(w)!;
  return null;
}

/** What to say about the name next to a token, or null when the address is on our list. */
export function nameNote(contract: string, name: string): { text: string; fake: boolean } | null {
  if (isKnownToken(contract)) return null;
  const borrowed = borrowedName(contract, name);
  return borrowed ? { text: `Not the ${borrowed} we know: a different contract`, fake: true } : { text: name ? "Name set by the contract, not checked" : "The contract gives no usable name", fake: false };
}
