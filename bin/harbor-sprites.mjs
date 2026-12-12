// The sprites themselves. Run bin/make-harbor-art.mjs to write them.
import { Pix, P } from "./harbor-pix.mjs";

/** A stone face lit from the left: four bands up the ramp, dithered between. */
function stoneFace(p, x, y, w, h) {
  const bands = [P.s5, P.s3, P.s2];
  for (let i = 0; i < w; i++) {
    const t = i / (w - 1);
    const band = t < 0.34 ? 0 : t < 0.72 ? 1 : 2;
    p.vline(x + i, y, h, bands[band]);
  }
  // dither the two seams so the banding is not a hard stripe
  const s1 = x + Math.round(w * 0.34), s2 = x + Math.round(w * 0.72);
  for (let j = 0; j < h; j++) {
    if ((j & 1) === 0) { p.set(s1, y + j, P.s3); p.set(s2, y + j, P.s2); }
    else { p.set(s1 - 1, y + j, P.s3); p.set(s2 - 1, y + j, P.s2); }
  }
  // courses: a darker line every four rows, broken so it is not a grid
  for (let j = 3; j < h; j += 4) {
    for (let i = 0; i < w; i++) if ((i + j) % 7 !== 0) p.set(x + i, y + j, P.s1);
  }
  p.vline(x, y, h, P.s5);            // lit edge
  p.vline(x + w - 1, y, h, P.k);     // outline on the shaded side
}

/** A conical roof: stepped tiles, dark on the right, with a ridge highlight. */
function roof(p, cx, apexY, baseY, halfW) {
  const h = baseY - apexY;
  for (let j = 0; j <= h; j++) {
    const t = j / h;
    const half = Math.max(1, Math.round(halfW * t));
    for (let i = -half; i <= half; i++) {
      const u = (i + half) / (2 * half || 1);
      let c = u < 0.3 ? P.r3 : u < 0.62 ? P.r2 : P.r1;
      if (u < 0.12) c = P.r4;
      if (j % 3 === 2 && i !== -half) c = P.r1;   // tile courses
      p.set(cx + i, apexY + j, c);
    }
    p.set(cx - half, apexY + j, P.k);
    p.set(cx + half, apexY + j, P.k);
  }
  p.hline(cx - halfW - 1, baseY + 1, halfW * 2 + 3, P.k);
  p.hline(cx - halfW - 1, baseY, halfW * 2 + 3, P.r1);
}

function pennant(p, x, y, h, dir) {
  p.vline(x, y, h, P.k);
  p.set(x, y - 1, P.g4);
  for (let j = 0; j < 4; j++) {
    const len = 7 - j;
    for (let i = 1; i <= len; i++) p.set(x + i * dir, y + j, j < 2 ? P.r3 : P.r2);
    p.set(x + len * dir, y + j, P.k);
  }
}

/** An arrow slit: a dark notch, a lit sill under it. */
function slit(p, x, y) {
  p.vline(x, y, 4, P.k);
  p.vline(x + 1, y, 4, P.s1);
  p.set(x, y + 4, P.s5); p.set(x + 1, y + 4, P.s4);
  p.set(x, y - 1, P.s2); p.set(x + 1, y - 1, P.s2);
}

/** A ring of dressed stone around the gate, lit from the left like the wall. */
function archRing(p, gx, gw, archTop, ground) {
  const isHole = (x, y) => { const c = p.get(x, y); return c[3] && c[0] === P.b1[0] && c[1] === P.b1[1] && c[2] === P.b1[2]; };
  const ring = [];
  for (let y = archTop - 2; y < ground; y++) {
    for (let x = gx - 3; x < gx + gw + 3; x++) {
      if (isHole(x, y)) continue;
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) {
        if (dx * dx + dy * dy <= 4 && isHole(x + dx, y + dy)) { near = true; break; }
      }
      if (near) ring.push([x, y]);
    }
  }
  for (const [x, y] of ring) p.set(x, y, x < gx + gw / 2 ? P.s5 : P.s3);
  // and an ink line right at the opening
  for (let y = archTop - 1; y < ground; y++) {
    for (let x = gx - 2; x < gx + gw + 2; x++) {
      if (isHole(x, y)) continue;
      if (isHole(x + 1, y) || isHole(x - 1, y) || isHole(x, y + 1) || isHole(x, y - 1)) p.set(x, y, P.k);
    }
  }
}

export function castle() {
  const p = new Pix(64, 48);

  // sky behind the gate opening only — the sprite is otherwise transparent
  // so it can sit on any panel.
  const GROUND = 45;

  // left tower
  stoneFace(p, 5, 15, 13, GROUND - 15);
  roof(p, 11, 5, 14, 7);
  pennant(p, 11, -1, 6, 1);

  // right tower, a little shorter and a pixel narrower: not a mirror
  stoneFace(p, 46, 18, 12, GROUND - 18);
  roof(p, 51, 9, 17, 6);
  pennant(p, 51, 3, 6, -1);

  // curtain wall between them
  stoneFace(p, 17, 27, 30, GROUND - 27);
  p.merlons(18, 27, 28, 3, 2, 4, P.s3, P.s5, P.k);

  // gatehouse arch
  const gx = 26, gw = 12, archTop = 32;
  for (let y = archTop; y < GROUND; y++) {
    for (let x = gx; x < gx + gw; x++) {
      const dx = (x - (gx + gw / 2 - 0.5)) / (gw / 2);
      const dy = (y - (archTop + 5)) / 5;
      const inside = y >= archTop + 5 ? Math.abs(dx) <= 1 : dx * dx + dy * dy <= 1;
      if (inside) p.set(x, y, P.b1);
    }
  }
  // portcullis
  for (let x = gx + 2; x < gx + gw - 1; x += 3) p.vline(x, archTop + 3, GROUND - archTop - 3, P.g2);
  for (let y = archTop + 5; y < GROUND; y += 3) {
    for (let x = gx + 1; x < gx + gw - 1; x++) if (p.get(x, y)[3]) p.set(x, y, P.g2);
  }
  // arch surround, brass-lit on the left
  for (let y = archTop; y < GROUND; y++) {
    for (let x = gx - 1; x < gx + gw + 1; x++) {
      const prev = p.get(x, y);
      const nb = p.get(x + 1, y), nb2 = p.get(x - 1, y), nb3 = p.get(x, y - 1);
      const touches = [nb, nb2, nb3].some((c) => c[3] && c[0] === P.b1[0] && c[1] === P.b1[1]);
      if (touches && !(prev[0] === P.b1[0] && prev[1] === P.b1[1]) && prev[3]) p.set(x, y, P.k);
    }
  }

  // arrow slits: a dark notch with a lit sill, two to a tower
  slit(p, 9, 22); slit(p, 9, 33);
  slit(p, 50, 25); slit(p, 50, 36);
  slit(p, 22, 32); slit(p, 41, 32);

  // the arch ring: a band of lighter stone following the opening
  archRing(p, gx, gw, archTop, GROUND);

  // grass at the foot, dithered into the stone
  p.dither(0, GROUND, 64, 1, P.m3, P.m2);
  p.rect(0, GROUND + 1, 64, 2, P.m2);
  p.dither(0, GROUND + 2, 64, 1, P.m2, P.m1, 1);
  return p;
}

/** A brass frame, drawn as a 9-slice: 10px corners, 12px tiling middles.
    Every panel in the theme is framed with this the way Safe Harbor framed
    its banner. The profile is the one sampled off the screenshots: a dark
    outer line, a bright bevel, a dull core, then bright and dark again on
    the inside. Concentric rings give that for free and mitre themselves. */
export function frame() {
  const p = new Pix(32, 32);
  const ramp = [P.g1, P.g5, P.g4, P.g3, P.g2, P.g3, P.g4, P.g1];
  for (let d = 0; d < ramp.length; d++) {
    const n = 32 - d * 2;
    p.hline(d, d, n, ramp[d]);
    p.hline(d, 32 - 1 - d, n, ramp[d]);
    p.vline(d, d, n, ramp[d]);
    p.vline(32 - 1 - d, d, n, ramp[d]);
  }
  // the light is top left, so lift those two sides a step and drop the others
  for (let i = 1; i < 31; i++) {
    p.set(i, 1, P.g5); p.set(1, i, P.g5);
    p.set(i, 30, P.g2); p.set(30, i, P.g2);
  }
  // studs at the corners, because this era could not resist them
  for (const [cx, cy] of [[4, 4], [27, 4], [4, 27], [27, 27]]) {
    p.rect(cx - 1, cy - 1, 3, 3, P.g3);
    p.set(cx - 1, cy - 1, P.g5);
    p.set(cx + 1, cy + 1, P.g1);
  }
  return p;
}

/** Tiling stone, for the page behind everything. Irregular courses so the
    repeat does not read as a grid, and a little moss in the joints. */
export function stone() {
  const p = new Pix(48, 32);
  p.rect(0, 0, 48, 32, P.s2);
  let seed = 9;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const courses = [0, 8, 16, 24];
  for (let ci = 0; ci < courses.length; ci++) {
    const y = courses[ci];
    const off = ci % 2 ? 11 : 0;                     // stagger, like real coursing
    for (let x = -16; x < 48; x += 16) {
      const bx = x + off, bw = 15 + (rnd() < 0.5 ? 0 : 1);
      const tone = rnd() < 0.32 ? P.s3 : rnd() < 0.5 ? P.s1 : P.s2;
      p.rect(bx, y, bw, 7, tone);
      p.hline(bx, y, bw, P.s4);                      // lit top edge
      p.vline(bx, y, 7, P.s3);
      p.hline(bx, y + 6, bw, P.s1);                  // shaded foot
      // a few chipped pixels so no two blocks are identical
      for (let k = 0; k < 3; k++) p.set(bx + 1 + Math.floor(rnd() * (bw - 2)), y + 1 + Math.floor(rnd() * 5), rnd() < 0.5 ? P.s1 : P.s3);
    }
    p.hline(0, y + 7, 48, P.s1);                     // the joint
    for (let x = 0; x < 48; x += 1) if (rnd() < 0.14) p.set(x, y + 7, P.m1);
  }
  return p;
}
