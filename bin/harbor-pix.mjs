// The pixel-art toolkit: a canvas, the palette, and a PNG writer. No
// dependencies, the same way bin/make-icons.mjs draws the app icons.
// bin/make-harbor-art.mjs is the entry point; harbor-sprites.mjs draws.
//
// Rules the sprites keep to, because they are what makes pixel art read as
// pixel art rather than as a small picture: one fixed palette, no
// anti-aliasing anywhere, shading in discrete steps up a ramp, and gradients
// made by dithering between two steps instead of blending.
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import path from "node:path";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "..", "public", "img", "harbor");
const PREVIEW = path.join(HERE, "..", "..", ".art-preview");

// ── Palette ────────────────────────────────────────────────────────────────
// Sampled from the Safe Harbor screenshots where they had the colour (the
// brass, the blue glass, the sky) and chosen to match where they did not
// (stone, moss, parchment). Each family is a ramp, darkest first, so shading
// is a step along a ramp and never a new hue.
const P = {
  _: null,                                   // transparent
  k: [0x17, 0x10, 0x08, 255],                // ink
  K: [0x2d, 0x24, 0x16, 255],                // soft ink
  // stone
  s1:[0x4a, 0x45, 0x3c, 255], s2:[0x6b, 0x63, 0x58, 255], s3:[0x8b, 0x82, 0x76, 255],
  s4:[0xa9, 0xa0, 0x93, 255], s5:[0xc6, 0xbd, 0xae, 255],
  // roof tile
  r1:[0x55, 0x10, 0x0b, 255], r2:[0x7d, 0x1a, 0x11, 255], r3:[0xa8, 0x2a, 0x1b, 255],
  r4:[0xc9, 0x45, 0x2c, 255],
  // brass
  g1:[0x4a, 0x31, 0x05, 255], g2:[0x8a, 0x6a, 0x1e, 255], g3:[0xb8, 0x92, 0x3f, 255],
  g4:[0xe8, 0xc8, 0x6a, 255], g5:[0xff, 0xfc, 0xbf, 255],
  // blue glass
  b1:[0x04, 0x26, 0x44, 255], b2:[0x09, 0x46, 0x7d, 255], b3:[0x1b, 0x5a, 0x8c, 255],
  b4:[0x34, 0x7d, 0xa7, 255], b5:[0x6f, 0xb0, 0xd6, 255],
  // sky
  y1:[0x1d, 0x5a, 0x93, 255], y2:[0x3f, 0x82, 0xb5, 255], y3:[0x7f, 0xb8, 0xd8, 255],
  y4:[0xbf, 0xe0, 0xee, 255],
  // moss
  m1:[0x24, 0x38, 0x1a, 255], m2:[0x3a, 0x58, 0x28, 255], m3:[0x55, 0x7d, 0x37, 255],
  // parchment
  p1:[0xbf, 0xa9, 0x7e, 255], p2:[0xd9, 0xc9, 0xa3, 255], p3:[0xef, 0xe3, 0xc6, 255],
  w: [0xff, 0xff, 0xff, 255],
};

class Pix {
  constructor(w, h) { this.w = w; this.h = h; this.d = Buffer.alloc(w * h * 4, 0); }
  set(x, y, c) {
    x |= 0; y |= 0;
    if (!c || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.d.set(c, (y * this.w + x) * 4);
  }
  get(x, y) { const i = (y * this.w + x) * 4; return [...this.d.subarray(i, i + 4)]; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); }
  hline(x, y, w, c) { for (let i = 0; i < w; i++) this.set(x + i, y, c); }
  vline(x, y, h, c) { for (let j = 0; j < h; j++) this.set(x, y + j, c); }
  /** A checkerboard of two ramp steps: how a gradient is done without blending. */
  dither(x, y, w, h, a, b, phase = 0) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++)
      this.set(x + i, y + j, ((i + j + phase) & 1) ? b : a);
  }
  /** The 1px light-top/dark-bottom edge every control in this era had. */
  bevel(x, y, w, h, hi, lo) {
    this.hline(x, y, w, hi); this.vline(x, y, h, hi);
    this.hline(x, y + h - 1, w, lo); this.vline(x + w - 1, y, h, lo);
  }
  /** Square battlements along the top of a wall. */
  merlons(x, y, w, mw, gap, mh, face, lit, dark) {
    for (let i = 0; x + i + mw <= x + w; i += mw + gap) {
      this.rect(x + i, y - mh, mw, mh, face);
      this.vline(x + i, y - mh, mh, lit);
      this.hline(x + i, y - mh, mw, lit);
      this.vline(x + i + mw - 1, y - mh, mh, dark);
    }
  }
}

// ── PNG ────────────────────────────────────────────────────────────────────
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(p) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(p.w, 0); ihdr.writeUInt32BE(p.h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  const stride = p.w * 4;
  const raw = Buffer.alloc((stride + 1) * p.h);
  for (let y = 0; y < p.h; y++) p.d.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}
/** Nearest-neighbour blow-up, for looking at the work. Never shipped. */
function scale(p, n) {
  const o = new Pix(p.w * n, p.h * n);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const c = p.get(x, y);
    if (c[3]) o.rect(x * n, y * n, n, n, c);
  }
  return o;
}


export { Pix, P, png, scale, OUT, PREVIEW };
