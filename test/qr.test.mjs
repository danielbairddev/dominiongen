// QR encoder tests, against values published with the standard's worked
// examples, plus the structure every code must have. Scanning is checked by
// hand; these catch a regression in the arithmetic.
//
// Run with: npm test

import { qrMatrix, qrSvg, rsRemainder, formatBits, versionBits } from "../public/qr.js";

let pass = 0;
const fails = [];
function eq(label, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) pass++;
  else fails.push(`${label} — got ${g}, want ${w}`);
}

// "HELLO WORLD" at 1-M: its 16 data codewords and their 10 EC codewords.
eq("Reed-Solomon, HELLO WORLD 1-M",
  rsRemainder([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10),
  [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);

// Format information for level M, masks 0-7.
const FORMAT_M = [
  "101010000010010", "101000100100101", "101111001111100", "101101101001011",
  "100010111111001", "100000011001110", "100111110010111", "100101010100000",
];
for (let m = 0; m < 8; m++) eq(`format bits M${m}`, formatBits(m).toString(2).padStart(15, "0"), FORMAT_M[m]);

eq("version bits v7", versionBits(7).toString(2).padStart(18, "0"), "000111110010010100");
eq("version bits v10", versionBits(10).toString(2).padStart(18, "0"), "001010010011010011");

// Every size: finders where they belong, timing patterns alternating.
const finderOk = (m, ox, oy) => {
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 7; x++) {
      const d = Math.max(Math.abs(x - 3), Math.abs(y - 3));
      if (m[oy + y][ox + x] !== (d !== 2)) return false;
    }
  }
  return true;
};
for (const [len, ver] of [[10, 1], [20, 2], [40, 3], [60, 4], [80, 5], [100, 6], [120, 7], [150, 8], [180, 9], [210, 10]]) {
  const m = qrMatrix("x".repeat(len));
  const size = m.length;
  eq(`${len} bytes is version ${ver}`, size, ver * 4 + 17);
  eq(`v${ver} finders`, [finderOk(m, 0, 0), finderOk(m, size - 7, 0), finderOk(m, 0, size - 7)], [true, true, true]);
  let timing = true;
  for (let i = 8; i < size - 8; i++) if (m[6][i] !== (i % 2 === 0) || m[i][6] !== (i % 2 === 0)) timing = false;
  eq(`v${ver} timing`, timing, true);
  eq(`v${ver} dark module`, m[size - 8][8], true);
}

// A real tiny link fits in a small code.
const link = "https://dominion.snowyvillage.net/t/Ab3xY9";
eq("tiny link is version 3", qrMatrix(link).length, 29);
eq("svg has a viewBox with the quiet zone", /viewBox="0 0 37 37"/.test(qrSvg(link)), true);

let threw = false;
try { qrMatrix("x".repeat(300)); } catch { threw = true; }
eq("too long throws", threw, true);

console.log(`${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log("  FAIL", f);
  process.exit(1);
}
