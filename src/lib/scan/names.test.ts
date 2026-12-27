import assert from "node:assert/strict";
import { test } from "node:test";
import { USDG } from "@/config/chain";
import { borrowedName, cleanText, nameNote } from "./names";

const OTHER = "0x6666666666666666666666666666666666666666";
test("a copied name of a known token is marked, whatever letters it is written with", () => {
  for (const n of ["USDG", "usdg", "U.S.D.G", "$USDG", "USDG ", "UЅDG", "ＵＳＤＧ", "WЕTH", "TSLА", "ΝVDΑ", "USDG v2", "ÚSDG", "TS1A", "$TSLA", "U$DG", "AAPI"]) assert.ok(borrowedName(OTHER, n), n);
  assert.equal(borrowedName(USDG, "USDG"), null);
  assert.equal(borrowedName(OTHER, "Coinage"), null);
  assert.equal(nameNote(USDG, "USDG"), null);
  assert.deepEqual([nameNote(OTHER, "USDG")?.fake, nameNote(OTHER, "Coinage")?.fake, nameNote(OTHER, "")?.fake], [true, false, false]);
});
test("names that advertise an address are dropped", () => {
  for (const n of ["visit claim-usdg.xyz", "https://x.co", "www free", "claim.com", "0x6666abcd", "ｃｌａｉｍ．ｃｏｍ"]) assert.equal(cleanText(n), "", n);
  for (const n of ["Wrapped Ether", "日本円", "Peña", "S&P 500"]) assert.equal(cleanText(n), n);
});
test("pictures, hidden letters and piled-up accents are removed", () => {
  assert.equal(cleanText("✅ Verified USDG"), "Verified USDG");
  assert.equal(cleanText("A\u3164\u200bB"), "AB");
  assert.ok(cleanText(`Z${"\u0301".repeat(500)}`).length <= 2);
});
