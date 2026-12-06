// Draw the app icons (the header's gold crown on the dark-mode black) as PNGs
// for the web app manifest. No dependencies: the crown is rasterised here
// with 4x4 supersampling and written with node:zlib.
//
//   node bin/make-icons.mjs        -> public/app-icons/*.png
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import path from "node:path";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "app-icons");
const BG = [0x17, 0x18, 0x1d];
const GOLD = [0xe3, 0xb5, 0x3e];

// The #i-crown symbol from index.html, in its 64x48 viewBox.
const POLY = [[6, 40], [2, 12], [18, 24], [32, 4], [46, 24], [62, 12], [58, 40]];
const CIRCLES = [[2, 12], [32, 4], [62, 12]].map(([x, y]) => [x, y, 3.5]);
const RECT = { x: 6, y: 40, w: 52, h: 6, r: 2 };

function inPoly(x, y) {
  let inside = false;
  for (let i = 0, j = POLY.length - 1; i < POLY.length; j = i++) {
    const [xi, yi] = POLY[i], [xj, yj] = POLY[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inRect(x, y) {
  const { x: rx, y: ry, w, h, r } = RECT;
  if (x < rx || x > rx + w || y < ry || y > ry + h) return false;
  const cx = Math.min(Math.max(x, rx + r), rx + w - r);
  const cy = Math.min(Math.max(y, ry + r), ry + h - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

const inCrown = (x, y) =>
  inPoly(x, y) || inRect(x, y) || CIRCLES.some(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r);

// The crown spans x -1.5..65.5 and y 0.5..46: centre it at `scale` of the
// icon's width. `corner` rounds the background (0 for a full-bleed square).
function draw(size, scale, corner) {
  const crownW = 67, crownH = 45.5, ox = -1.5, oy = 0.5;
  const k = (size * scale) / crownW;
  const left = (size - crownW * k) / 2, top = (size - crownH * k) / 2;
  const rad = corner * size;
  const px = Buffer.alloc(size * size * 4);
  const S = 4;
  for (let py = 0; py < size; py++) {
    for (let pxx = 0; pxx < size; pxx++) {
      let bg = 0, fg = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const x = pxx + (sx + 0.5) / S, y = py + (sy + 0.5) / S;
          // Inside the (rounded) background square?
          const cx = Math.min(Math.max(x, rad), size - rad);
          const cy = Math.min(Math.max(y, rad), size - rad);
          if ((x - cx) ** 2 + (y - cy) ** 2 > rad * rad) continue;
          bg++;
          if (inCrown((x - left) / k + ox, (y - top) / k + oy)) fg++;
        }
      }
      const i = (py * size + pxx) * 4;
      const a = bg / (S * S);
      for (let c = 0; c < 3; c++) {
        px[i + c] = bg ? Math.round((BG[c] * (bg - fg) + GOLD[c] * fg) / bg) : 0;
      }
      px[i + 3] = Math.round(a * 255);
    }
  }
  return png(size, px);
}

// ── PNG ──
const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });
const icons = {
  // "any": a rounded tile, the crown filling most of it.
  "icon-192.png": draw(192, 0.66, 0.18),
  "icon-512.png": draw(512, 0.66, 0.18),
  // "maskable": full bleed, the crown inside the 80% safe circle Android crops to.
  "maskable-192.png": draw(192, 0.5, 0),
  "maskable-512.png": draw(512, 0.5, 0),
  // iOS ignores the manifest icons and rounds this one itself.
  "apple-touch-icon.png": draw(180, 0.6, 0),
};
for (const [name, buf] of Object.entries(icons)) {
  writeFileSync(path.join(OUT, name), buf);
  console.log(`${name}  ${buf.length}b`);
}
