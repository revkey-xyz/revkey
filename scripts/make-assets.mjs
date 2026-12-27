// Makes every icon and the share image from the owner's artwork.
//   npm run assets -- <avatar, square, at least 512> <banner, 3:1> <logo.png, white on nothing>
// Then raise V in src/config/assets.ts, because browsers and social sites keep the old files.
import { writeFile } from "node:fs/promises";
import sharp from "sharp";

const [avatar, banner, logo] = process.argv.slice(2);
if (!avatar || !banner || !logo) throw new Error("Give three files: <avatar> <banner> <logo>");
const at = (f) => new URL(`../public/${f}`, import.meta.url).pathname.replaceAll("%20", " ");
const { width = 0, height = 0 } = await sharp(avatar).metadata();
if (Math.min(width, height) < 512) throw new Error("The avatar must be at least 512 by 512.");
const png = (size) => sharp(avatar).resize(size, size, { fit: "cover" }).png({ compressionLevel: 9 }).toBuffer();
// The favicon shows the logo larger than the avatar does, so that the keyhole still reads at 16 pixels.
const TILE = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#7a1fa8"/><stop offset="1" stop-color="#2a0650"/></linearGradient></defs><rect width="512" height="512" rx="108" fill="url(#g)"/></svg>`;
const big = await sharp(Buffer.from(TILE)).composite([{ input: await sharp(logo).resize({ height: 336 }).png().toBuffer() }]).png().toBuffer();
const tile = (size) => sharp(big).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

await writeFile(at("icon-512.png"), await png(512));
await writeFile(at("icon-96.png"), await tile(96));
await writeFile(at("apple-icon.png"), await sharp(await png(180)).flatten({ background: "#1b0f35" }).png().toBuffer());
// An .ico file is a small header followed by PNG images.
const sizes = [16, 32, 48];
const parts = await Promise.all(sizes.map(tile));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
parts.forEach((p, i) => {
  const o = 6 + i * 16;
  head.writeUInt8(sizes[i], o);
  head.writeUInt8(sizes[i], o + 1);
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(p.length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += p.length;
});
await writeFile(at("favicon.ico"), Buffer.concat([head, ...parts]));
// A link preview is less wide than the banner: keep the wordmark and the keyhole.
const wide = await sharp(banner).metadata();
await sharp(banner).extract({ left: Math.round(wide.width * 0.288), top: 0, width: Math.round((wide.height * 1200) / 630), height: wide.height }).resize(1200, 630).webp({ quality: 92 }).toFile(at("og.webp"));
console.log("icons and share image written");
