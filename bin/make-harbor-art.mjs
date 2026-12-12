// Pixel art for the Safe Harbor theme: writes every sprite to
// public/img/harbor/. The palette, canvas and PNG writer live in
// harbor-pix.mjs; the drawing lives in harbor-sprites.mjs.
//
//   node bin/make-harbor-art.mjs            -> public/img/harbor/*.png
//   node bin/make-harbor-art.mjs --preview  -> also 8x copies for looking at
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { png, scale, OUT, PREVIEW } from "./harbor-pix.mjs";
import * as draw from "./harbor-sprites.mjs";

const sprites = Object.fromEntries(
  Object.entries(draw).filter(([, f]) => typeof f === "function").map(([k, f]) => [k + ".png", f()]),
);

mkdirSync(OUT, { recursive: true });
for (const [name, p] of Object.entries(sprites)) {
  writeFileSync(path.join(OUT, name), png(p));
  console.log(`${name.padEnd(16)} ${p.w}x${p.h}`);
}
if (process.argv.includes("--preview")) {
  mkdirSync(PREVIEW, { recursive: true });
  for (const [name, p] of Object.entries(sprites)) {
    writeFileSync(path.join(PREVIEW, name.replace(".png", "@8x.png")), png(scale(p, 8)));
  }
  console.log(`previews -> ${PREVIEW}`);
}
