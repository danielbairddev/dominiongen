// The store behind "Everyone's kingdoms". Run with: npm test

import assert from "node:assert/strict";
import { appendFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  buildDb, generateSession, boardOf, SET_ORDER, SETS_WITH_SECOND_EDITION,
} from "../public/engine.js";
import { cleanBoard, cleanKingdoms, cleanName, createHistory } from "../lib/history.mjs";

const db = buildDb(JSON.parse(
  await readFile(new URL("../public/data/cards.json", import.meta.url), "utf8")));
const owned = SET_ORDER.flatMap((set) => (SETS_WITH_SECOND_EDITION.has(set)
  ? [{ set, edition: 1 }, { set, edition: 2 }] : [{ set, edition: 1 }]));

// Whatever the generator can deal comes through cleaning unchanged.
let extras = 0;
for (let seed = 1; seed <= 1500; seed++) {
  const { kingdoms } = generateSession(db, {
    owned, seed, kingdoms: [{}, {}], maxLandscapes: 3, maxWays: 3,
  });
  for (const k of kingdoms) {
    const board = JSON.parse(JSON.stringify(boardOf(k)));
    extras += Object.keys(board.extraPiles).length;
    assert.deepEqual(cleanBoard(db, board), board, `seed ${seed}`);
  }
}
assert.ok(extras > 0, "the sweep covered extra piles");

const good = boardOf(generateSession(db, { owned, seed: 1, kingdoms: [{}] }).kingdoms[0]);

// Nothing that is not a card gets in.
for (const bad of [
  null, "x", {}, { kingdom: [] },
  { ...good, kingdom: ["<script>"] },
  { ...good, kingdom: ["Copper"] },
  { ...good, kingdom: [good.kingdom[0], good.kingdom[0]] },
  { ...good, landscapes: "Alms" },
  { ...good, ally: "rude words" },
  { ...good, extraPiles: { "<b>": "Moat" } },
  { ...good, extraPiles: { Bane: "rude words" } },
  { ...good, traits: { "rude words": "Moat" } },
]) assert.equal(cleanBoard(db, bad), null, JSON.stringify(bad));
assert.equal("note" in cleanBoard(db, { ...good, note: "hi" }), false);
assert.equal(cleanKingdoms(db, []), null);
assert.equal(cleanKingdoms(db, Array(13).fill(good)), null);
assert.equal(cleanKingdoms(db, [good, {}]), null);

for (const [raw, want] of [
  ["Ian", "Ian"], ["  Zoë   B ", "Zoë B"], ["a\u202Eb\u0000c\nd", "abc d"],
  ["x".repeat(99), "x".repeat(30)], ["Default", null], [" default ", null],
  ["", null], [null, null], [{ a: 1 }, null],
]) assert.equal(cleanName(raw), want, JSON.stringify(raw));

const dir = await mkdtemp(path.join(tmpdir(), "dominion-history-"));
try {
  const file = path.join(dir, "sub", "kingdoms.jsonl");
  const a = createHistory({ file });
  await assert.rejects(a.add([good]));
  await a.load();
  assert.deepEqual(a.page(), { total: 0, deals: [], next: null });
  for (let i = 0; i < 5; i++) assert.equal(await a.add([good], `id${i}`), true);
  assert.equal(await a.add([good], "id3"), false, "a resend is not a second deal");

  // Paging walks everything once, even as new deals arrive.
  const first = a.page(undefined, 2);
  assert.equal(first.deals.length, 2);
  assert.equal(first.deals[0].id, undefined);
  await a.add([good, good], "late");
  const second = a.page(first.next, 2);
  const third = a.page(second.next, 2);
  assert.equal(second.deals.length + third.deals.length, 3);
  assert.equal(third.next, null);
  assert.equal(third.total, 7);

  // It survives a restart, and a line cut short by a crash.
  await appendFile(file, '{"id":"torn","kin');
  const b = createHistory({ file });
  assert.deepEqual(await b.load(), { loaded: 6, skipped: 1 });
  assert.equal(await b.add([good], "id0"), false);
  await b.add([good], "after", "Ian");
  const c = createHistory({ file, max: 7 });
  assert.deepEqual(await c.load(), { loaded: 7, skipped: 1 });
  assert.deepEqual(c.page(undefined, 2).deals.map((d) => d.by), ["Ian", null]);
  await assert.rejects(c.add([good], "over"), (e) => e.full === true);
} finally {
  await rm(dir, { recursive: true, force: true });
}
console.log("history: all passed");
