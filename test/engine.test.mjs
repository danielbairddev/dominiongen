// Engine tests, checked against research/01-kingdom-rules.md.
// Run with: npm test

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  buildDb, generateSession, eligible, pileSize, victoryPileCount, SET_ORDER, SUN_TOKENS,
  pileComponents, pileIsShuffled, SHELTER_NAMES, ALWAYS_OUT_BASICS,
} from "../public/engine.js";
import {
  seedBoxMap, buildPickList, collectWanted, boxRows, slotFor, slotDisplay,
  LANDSCAPE_GROUPS, DEFAULT_GEOMETRY, KNOWN_TRAYS, KNOWN_LAYOUTS,
  BOX_ORDERS, DEFAULT_BOX_ORDER, PLAYER_COUNTS,
  estimateRows, ESTIMATED_LANE, isLandscapeStack,
  boxLanes, isBlankSlot, isComponentSlot,
} from "../public/picklist.js";
import { artFileName, wikiUrls, cachePath } from "../lib/art.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const db = buildDb(JSON.parse(readFileSync(path.join(ROOT, "public/data/cards.json"), "utf8")));

const ALL = SET_ORDER.flatMap((s) => [{ set: s, edition: 1 }, { set: s, edition: 2 }]);

let pass = 0;
const fails = [];
function ok(label, cond, detail = "") {
  if (cond) { pass++; return; }
  fails.push(`${label}${detail ? ` — ${detail}` : ""}`);
}
function eq(label, got, want) {
  ok(label, got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

// ── Data integrity ───────────────────────────────────────────────────────────

eq("506 kingdom piles", db.kingdom.length, 506);   // 498 + Arcana's 8 previewed
eq("198 landscapes", db.landscape.length, 198);    // 193 + Arcana's 5 Projects
eq("12 basic cards", db.basic.length, 12);
ok("every card has a purpose", db.all.every((c) => c.purpose));
ok("every card has a cost object", db.all.every((c) => c.cost && typeof c.cost === "object"));
ok("no duplicate names", new Set(db.all.map((c) => c.name)).size === db.all.length);

const pool = eligible(db, ALL);
eq("all kingdom piles selectable", pool.kingdom.length, 506);
eq("160 selectable landscapes", pool.landscapes.length, 160);
ok("Ally is never selectable", !pool.landscapes.some((c) => c.types.includes("Ally")));
ok("Prophecy is never selectable", !pool.landscapes.some((c) => c.types.includes("Prophecy")));

// ── Pile sizes (rules doc section 2) ─────────────────────────────────────────

const size = (n, p) => pileSize(db.byName.get(n), p);
eq("Estate 2p", size("Estate", 2), 8);
eq("Estate 4p", size("Estate", 4), 12);
eq("Province 2p", size("Province", 2), 8);
eq("Province 4p", size("Province", 4), 12);
eq("Province 5p", size("Province", 5), 15);
eq("Province 6p", size("Province", 6), 18);
eq("Curse 2p", size("Curse", 2), 10);
eq("Curse 3p", size("Curse", 3), 20);
eq("Curse 4p", size("Curse", 4), 30);
eq("Ruins 4p", size("Ruins", 4), 30);
eq("Gardens 2p (Victory kingdom)", size("Gardens", 2), 8);
eq("Gardens 3p", size("Gardens", 3), 12);
eq("Castles 2p", size("Castles", 2), 8);
eq("Castles 4p", size("Castles", 4), 12);
eq("Copper 2p", size("Copper", 2), 46);
eq("Copper 4p", size("Copper", 4), 32);
eq("Silver", size("Silver", 4), 40);
eq("Gold", size("Gold", 4), 30);
eq("Platinum always 12", size("Platinum", 2), 12);
eq("Colony 2p", size("Colony", 2), 8);
eq("Colony 4p", size("Colony", 4), 12);
eq("Port is 12", size("Port", 4), 12);
eq("Rats is 20", size("Rats", 4), 20);
eq("Knights is 10", size("Knights", 4), 10);
eq("Augurs is 16", size("Augurs", 4), 16);
eq("Patrician/Emporium is 10", size("Patrician/Emporium", 4), 10);
eq("Sauna/Avanto is 10", size("Sauna/Avanto", 4), 10);
eq("Loot is 30", size("Loot", 4), 30);
eq("Shelters has no pile size", size("Shelters", 4), null);
eq("standard kingdom pile is 10", size("Village", 4), 10);

// ── Basic structure of a generated game ──────────────────────────────────────

{
  const g = generateSession(db, { owned: [{ set: "Base", edition: 2 }], kingdoms: [{ players: 2 }], seed: 42 }).kingdoms[0];
  eq("10 kingdom piles", g.kingdomPiles.length, 10);
  const witch = g.kingdomPiles.some((p) => p.card.name === "Witch");
  eq("6 base piles, plus Curse only with Witch", g.basicPiles.length, witch ? 7 : 6);
  ok("every pile has a size", g.kingdomPiles.every((p) => p.size > 0));
  eq("starting deck", g.startingDeck, "7 Copper + 3 Estate");
  ok("no landscapes from Base alone", g.landscapes.length === 0);
}

// ── Conditional setup (rules doc section 3) ──────────────────────────────────

// Sweep many seeds with everything owned and assert the invariants hold.
let sawBane = 0, sawAlly = 0, sawProphecy = 0, sawTrait = 0, sawColony = 0, sawShelters = 0;
let sawPotion = 0, sawRuins = 0, sawHeirloom = 0, sawArmy = 0, sawCurse = 0, sawNoCurse = 0;
const N = 400;
for (let s = 0; s < N; s++) {
  const session = generateSession(db, { owned: ALL, kingdoms: [{ players: 4 }], seed: s, maxLandscapes: 2 });
  const g = session.kingdoms[0];
  const names = new Set(g.kingdomPiles.map((p) => p.card.name));
  const types = new Set(g.kingdomPiles.flatMap((p) => p.card.types));

  ok("max 2 landscapes", g.landscapes.length <= 2, `seed ${s} had ${g.landscapes.length}`);

  // Curse is only out when something on the board hands Curses out.
  const curseOut = g.basicPiles.some((p) => p.card.name === "Curse");
  if (curseOut) sawCurse++; else sawNoCurse++;
  if (names.has("Witch") || names.has("Mountebank") || names.has("Sea Hag")) {
    ok("a Curser brings the Curse pile", curseOut, `seed ${s}`);
  }

  // Young Witch -> a Bane pile costing $2-$3, in the Supply.
  if (names.has("Young Witch")) {
    const bane = g.extraPiles.find((e) => e.mark === "Bane");
    ok("Young Witch adds a Bane", !!bane, `seed ${s}`);
    if (bane) {
      sawBane++;
      ok("Bane costs $2-$3", [2, 3].includes(bane.card.cost.coins), `seed ${s}: ${bane.card.name}`);
      ok("Bane is in the Supply", bane.inSupply);
    }
  }
  // Liaison -> exactly one Ally, and a Favors mat.
  if ([...types].includes("Liaison")) {
    sawAlly++;
    ok("Liaison deals an Ally", !!g.ally, `seed ${s}`);
    ok("Liaison needs the Favors mat", g.materials.includes("Favors mat"), `seed ${s}`);
  } else {
    ok("no Ally without a Liaison", !g.ally, `seed ${s}`);
  }
  // Omen -> exactly one Prophecy, with the right number of Sun tokens.
  if ([...types].includes("Omen")) {
    sawProphecy++;
    ok("Omen deals a Prophecy", !!g.prophecy, `seed ${s}`);
    eq2("Sun tokens for 4p", g.sunTokens, SUN_TOKENS[4], s);
  } else {
    ok("no Prophecy without an Omen", !g.prophecy, `seed ${s}`);
  }
  // Approaching Army adds an Attack pile.
  if (g.prophecy && g.prophecy.name === "Approaching Army") {
    sawArmy++;
    const extra = g.extraPiles.find((e) => e.mark === "Approaching Army");
    ok("Approaching Army adds a pile", !!extra, `seed ${s}`);
    if (extra) ok("…and it is an Attack", extra.card.types.includes("Attack"), `seed ${s}`);
    // The Setup line names the pile rather than asking the table to pick one.
    const line = g.setup.find((x) => x.label === "Approaching Army");
    ok("Approaching Army setup names its pile",
      line && extra && line.text.includes(extra.card.name) && !/Add an Attack/.test(line.text),
      `seed ${s}: ${line && line.text}`);
  }
  // Every extra pile, set-aside card and Obelisk is named in its Setup line,
  // never left as the card's own "choose / add a pile" instruction.
  for (const e of [...g.extraPiles, ...g.setAside]) {
    const line = g.setup.find((x) => x.label === e.trigger);
    ok(`${e.trigger} setup names ${e.card.name}`, line && line.resolved && line.text.includes(e.card.name.split("/")[0]),
      `seed ${s}: ${line && line.text}`);
  }
  for (const a of g.traitAssignments) {
    const line = g.setup.find((x) => x.label === a.trait);
    ok(`${a.trait} setup says which pile`, line && line.text.includes(`on the ${a.pile} pile`),
      `seed ${s}: ${line && line.text}`);
  }
  for (const name of ["Defiled Shrine", "Trade Route"]) {
    const line = g.setup.find((x) => x.label === name);
    if (line) ok(`${name} setup lists its piles`, line.resolved && /each of: /.test(line.text), `seed ${s}`);
  }
  if (g.obelisk) {
    const line = g.setup.find((x) => x.label === "Obelisk");
    ok("Obelisk setup names its pile", line && line.text.includes(g.obelisk), `seed ${s}`);
  }
  // Traits sit on an Action or Treasure pile, at most one per pile.
  const traits = g.landscapes.filter((l) => l.types.includes("Trait"));
  if (traits.length) {
    sawTrait++;
    eq2("every Trait is assigned", g.traitAssignments.length, traits.length, s);
    const piles = g.traitAssignments.map((a) => a.pile);
    ok("no two Traits on one pile", new Set(piles).size === piles.length, `seed ${s}`);
    for (const a of g.traitAssignments) {
      const target = g.kingdomPiles.find((p) => p.card.name === a.pile);
      ok("Trait pile is an Action or Treasure",
        target && (target.card.types.includes("Action") || target.card.types.includes("Treasure")),
        `seed ${s}: ${a.trait} on ${a.pile}`);
    }
  }
  // Potion is in the Supply exactly when something costs a Potion.
  const needsPotion = g.kingdomPiles.some((p) => p.card.cost.potion);
  const hasPotion = g.basicPiles.some((p) => p.card.name === "Potion");
  ok("Potion iff a Potion cost", needsPotion === hasPotion, `seed ${s}`);
  if (hasPotion) sawPotion++;
  // Ruins are in the Supply exactly when a Looter is.
  const needsRuins = [...types].includes("Looter");
  const hasRuins = g.basicPiles.some((p) => p.card.name === "Ruins");
  ok("Ruins iff a Looter", needsRuins === hasRuins, `seed ${s}`);
  if (hasRuins) sawRuins++;
  // Colony and Shelters only ever come from their own set being present.
  if (g.useColony) {
    sawColony++;
    ok("Colony needs a Prosperity pile",
      g.kingdomPiles.some((p) => p.card.set === "Prosperity"), `seed ${s}`);
    ok("Platinum and Colony are used together",
      g.basicPiles.some((p) => p.card.name === "Platinum") &&
      g.basicPiles.some((p) => p.card.name === "Colony"), `seed ${s}`);
  }
  if (g.useShelters) {
    sawShelters++;
    ok("Shelters needs a Dark Ages pile",
      g.kingdomPiles.some((p) => p.card.set === "Dark Ages"), `seed ${s}`);
    ok("Shelters replace Estates", g.startingDeck.includes("Hovel"), `seed ${s}`);
  }
  if (g.heirlooms.length) {
    sawHeirloom++;
    const copper = g.basicPiles.find((p) => p.card.name === "Copper");
    eq2("Heirlooms shrink the Copper pile draw", copper.size, 60 - (7 - g.heirlooms.length) * 4, s);
  }
  ok("no warnings on a full collection", session.warnings.length === 0,
    `seed ${s}: ${session.warnings.join("; ")}`);
}

function eq2(label, got, want, seed) {
  ok(label, got === want, `seed ${seed}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

// The sweep is only meaningful if it actually exercised these paths.
ok("sweep saw a Bane", sawBane > 0);
ok("sweep saw an Ally", sawAlly > 0);
ok("sweep saw a Prophecy", sawProphecy > 0);
ok("sweep saw a Trait", sawTrait > 0);
ok("sweep saw Colony", sawColony > 0);
ok("sweep saw Shelters", sawShelters > 0);
ok("sweep saw Potion", sawPotion > 0);
ok("sweep saw a Curse pile", sawCurse > 0);
ok("sweep saw a game without Curses", sawNoCurse > 0);
ok("sweep saw Ruins", sawRuins > 0);
ok("sweep saw Heirlooms", sawHeirloom > 0);
ok("Colony stays uncommon", sawColony < N / 2, `${sawColony}/${N}`);
ok("Shelters stay uncommon", sawShelters < N / 2, `${sawShelters}/${N}`);

// ── Multi-kingdom ────────────────────────────────────────────────────────────

{
  const s = generateSession(db, {
    owned: ALL, seed: 7,
    kingdoms: [{ players: 4 }, { players: 2 }, { players: 4 }],
  });
  ok("unique piles is the default", s.uniquePiles === true);
  eq("three kingdoms", s.kingdoms.length, 3);
  const all = s.kingdoms.flatMap((k) => k.kingdomPiles.map((p) => p.card.name));
  eq("no pile shared between tables", new Set(all).size, all.length);
  const ls = s.kingdoms.flatMap((k) => k.landscapes.map((l) => l.name));
  eq("no landscape shared", new Set(ls).size, ls.length);
  eq("player counts respected", s.kingdoms.map((k) => k.players).join(","), "4,2,4");
}

{
  // With uniqueness off, piles may repeat across a batch -- but landscapes are
  // single cards, so they must not, whatever the setting.
  const s = generateSession(db, {
    owned: [{ set: "Base", edition: 2 }], uniquePiles: false, seed: 11,
    kingdoms: [{ players: 4 }, { players: 4 }],
  });
  ok("uniquePiles off is recorded", s.uniquePiles === false);
  const ls = s.kingdoms.flatMap((k) => k.landscapes.map((l) => l.name));
  eq("landscapes never repeat even with uniqueness off", new Set(ls).size, ls.length);
  // Base 2E has only 26 piles, so two 10-card kingdoms must overlap somewhere.
  const all = s.kingdoms.flatMap((k) => k.kingdomPiles.map((p) => p.card.name));
  ok("piles may repeat when uniqueness is off", new Set(all).size < all.length);
}

// Too small a collection for simultaneous play should fail loudly.
{
  let threw = false;
  try {
    generateSession(db, {
      owned: [{ set: "Base", edition: 2 }],
      kingdoms: [{ players: 4 }, { players: 4 }, { players: 4 }, { players: 4 }], seed: 1,
    });
  } catch { threw = true; }
  ok("not enough piles throws", threw);
}

// ── Determinism and pinning ──────────────────────────────────────────────────

{
  const a = generateSession(db, { owned: ALL, seed: 123, kingdoms: [{ players: 3 }] });
  const b = generateSession(db, { owned: ALL, seed: 123, kingdoms: [{ players: 3 }] });
  eq("same seed, same kingdom",
    a.kingdoms[0].board.kingdom.join(","), b.kingdoms[0].board.kingdom.join(","));
  ok("different seeds differ",
    generateSession(db, { owned: ALL, seed: 124, kingdoms: [{ players: 3 }] })
      .kingdoms[0].board.kingdom.join(",") !== a.kingdoms[0].board.kingdom.join(","));

  // A pinned board is reproduced exactly, which is what re-rolling one pile relies on.
  const pinned = a.kingdoms[0].board.kingdom.map((n) => db.byName.get(n));
  const c = generateSession(db, {
    owned: ALL, seed: 999,
    kingdoms: [{ players: 3, board: { kingdom: pinned, landscapes: [] } }],
  });
  eq("pinned board is honoured", c.kingdoms[0].board.kingdom.join(","), a.kingdoms[0].board.kingdom.join(","));
}

// ── Requirements ─────────────────────────────────────────────────────────────

for (const req of [["+Buy"], ["Trashing"], ["+Buy", "Trashing", "Attack"], ["+Card", "+Action"]]) {
  const s = generateSession(db, { owned: ALL, seed: 5, kingdoms: [{ players: 4 }], required: req });
  ok(`requirements met: ${req.join("+")}`, s.warnings.length === 0, s.warnings.join("; "));
}

// ── Bans ─────────────────────────────────────────────────────────────────────

{
  const banned = ["Possession", "Rebuild", "Village"];
  for (let s = 0; s < 40; s++) {
    const g = generateSession(db, { owned: ALL, seed: s, kingdoms: [{ players: 4 }], bans: banned }).kingdoms[0];
    const names = g.kingdomPiles.map((p) => p.card.name);
    ok("bans respected", !names.some((n) => banned.includes(n)), `seed ${s}`);
  }
}

// ── Pick list ────────────────────────────────────────────────────────────────

{
  const session = generateSession(db, {
    owned: ALL, seed: 7,
    kingdoms: [{ players: 4 }, { players: 2 }],
  });
  const boxMap = seedBoxMap(db, ALL, "per-set");
  eq("one box per set", boxMap.boxes.length, 18);
  const pl = buildPickList(db, session, boxMap);

  ok("nothing unplaced with a full box map", pl.unplaced.length === 0,
    pl.unplaced.map((r) => r.name).join(", "));
  ok("pick list has rows", pl.totalPiles > 20);

  // Rows must be in physical slot order within each box.
  for (const box of pl.boxes) {
    const slots = box.rows.map((r) => r.slot);
    ok(`slot order in ${box.name}`, slots.every((v, i) => i === 0 || slots[i - 1] <= v));
  }
  // Every kingdom pile of every kingdom must appear, tagged with that kingdom.
  for (const k of session.kingdoms) {
    for (const p of k.kingdomPiles) {
      const row = pl.boxes.flatMap((b) => b.rows).find((r) => r.name === p.card.name);
      ok(`${p.card.name} is on the pick list`, !!row);
      if (row) ok(`${p.card.name} tagged K${k.index}`, row.kingdoms.includes(k.index));
    }
  }
  // Base cards are listed separately, with the per-table split.
  const copper = pl.baseCards.find((r) => r.name === "Copper");
  ok("Copper in base cards", !!copper);
  eq("Copper counted for both tables", copper.perKingdom.length, 2);

  const alphaMap = seedBoxMap(db, ALL, "alphabetical");
  const alpha = buildPickList(db, session, alphaMap);
  eq("A-Z map is one box", alpha.boxes.length, 1);
  // A-Z runs within each group: kingdom piles, then landscape stacks, then
  // the shared piles -- which is how the factory trays keep base cards apart.
  const groupOf = (slot) => {
    const c = db.byName.get(slot);
    if (/ upgrades \(/.test(slot)) return 2;   // a Traveller line's upgrade bin
    if (!c) return 1;
    if (c.purpose === "Kingdom Pile") return 0;
    if (c.purpose === "Landscape") return 1;
    return 2;
  };
  const slots = alphaMap.boxes[0].slots;
  const groups = slots.map(groupOf);
  ok("groups never interleave", groups.every((g, i) => i === 0 || groups[i - 1] <= g));
  for (const g of [0, 1, 2]) {
    const names = slots.filter((x) => groupOf(x) === g);
    ok(`group ${g} is A-Z`, names.every((v, i) => i === 0 || names[i - 1].localeCompare(v) <= 0));
  }
}

// A sparse box map pushes the rest to unplaced rather than losing them.
{
  const session = generateSession(db, { owned: ALL, seed: 3, kingdoms: [{ players: 4 }] });
  const pl = buildPickList(db, session, { style: "manual", boxes: [{ id: "x", name: "Only box", slots: ["Village"] }] });
  ok("unplaced piles are reported", pl.unplaced.length > 0);
  const placed = pl.boxes.flatMap((b) => b.rows.length);
  ok("placed + unplaced accounts for everything",
    (placed.reduce((a, b) => a + b, 0) + pl.unplaced.length) === pl.totalPiles);
}

// ── Box geometry and the box view ────────────────────────────────────────────

{
  const map = seedBoxMap(db, ALL, "per-set");
  // Every box carries a fill direction and a lane count -- two by default,
  // but three where a tray is known to have three.
  ok("seeded boxes carry geometry",
    map.boxes.every((b) => b.columns >= 2 && b.fill === DEFAULT_GEOMETRY.fill));
  ok("most boxes are two lanes",
    map.boxes.filter((b) => b.columns === 2).length >= map.boxes.length - 1);

  const box = { columns: 2, fill: "column", slots: Array.from({ length: 35 }, (_, i) => `c${i}`) };
  eq("35 slots over 2 lanes is 18 rows", boxRows(box), 18);
  eq("3 lanes is 12 rows", boxRows({ ...box, columns: 3 }), 12);
  eq("1 lane is 35 rows", boxRows({ ...box, columns: 1 }), 35);
  eq("empty box still has a row", boxRows({ columns: 2, slots: [] }), 1);
  eq("missing columns falls back", boxRows({ slots: ["a", "b", "c"] }), 2);

  const session = generateSession(db, {
    owned: ALL, seed: 7,
    kingdoms: [{ players: 4 }, { players: 2 }],
  });

  const plain = collectWanted(db, session);
  const withBasics = collectWanted(db, session, { basics: "all" });
  const conditional = collectWanted(db, session, { basics: "conditional" });
  ok("basics excluded by default", !plain.has("Copper"));
  ok("basics included on request", withBasics.has("Copper"));
  ok("basics are tagged with every table that needs them",
    withBasics.get("Copper").kingdoms.size === 2);
  ok("kingdom piles survive the basics option", withBasics.size > plain.size);

  // The seven that are out every game are noise in the box view; the
  // conditional ones still have to be fetched.
  for (const n of ALWAYS_OUT_BASICS) {
    ok(`${n} is not lit when only conditionals are`, !conditional.has(n));
  }
  ok("conditional sits between none and all",
    conditional.size >= plain.size && conditional.size <= withBasics.size);
  const anyConditional = ["Potion", "Platinum", "Colony", "Ruins", "Shelters"];
  for (const n of anyConditional) {
    if (withBasics.has(n)) {
      ok(`${n} is still lit as a conditional`, conditional.has(n));
    }
  }

  // Every wanted pile must sit in some box, or the box view cannot show it.
  const slots = new Set(map.boxes.flatMap((b) => b.slots));
  for (const name of withBasics.keys()) {
    ok(`${name} has a slot in the seeded map`, slots.has(name));
  }
  // Kingdom numbers drive the colour bands, so they must be sorted and sane.
  for (const [name, entry] of withBasics) {
    const ks = [...entry.kingdoms];
    ok(`${name} kingdoms are valid`, ks.every((k) => k >= 1 && k <= session.kingdoms.length));
  }
}

// ── Landscape slots are stacks, not one slot per card ────────────────────

{
  eq("a kingdom pile is its own slot", slotFor(db.byName.get("Village")), "Village");
  eq("a basic card is its own slot", slotFor(db.byName.get("Copper")), "Copper");
  eq("a Way lands in its set's Ways stack",
    slotFor(db.byName.get("Way of the Mouse")), "Ways (Menagerie)");
  eq("an Event lands in its set's Events stack",
    slotFor(db.byName.get("Bury")), "Events (Plunder)");
  eq("an Ally lands in the Allies stack",
    slotFor(db.byName.get("City-state")), "Allies (Allies)");

  // Five sets have Events; they must not collapse into one shared slot.
  const eventSlots = new Set(
    db.landscape.filter((c) => c.types.includes("Event")).map(slotFor));
  ok("each set keeps its own Events stack", eventSlots.size > 1, [...eventSlots].join(", "));

  const d = slotDisplay(db, "Ways (Menagerie)");
  eq("group slot reads as its short label", d.label, "Ways");
  eq("group slot knows its set", d.set, "Menagerie");
  ok("group slot is flagged", d.group);
  const d2 = slotDisplay(db, "Village");
  eq("a card slot reads as the card", d2.label, "Village");
  eq("a card slot knows its set", d2.set, "Base");
  ok("a card slot is not a group", !d2.group);

  // Grouping should shrink the boxes a lot -- that is the point.
  const map = seedBoxMap(db, ALL, "per-set");
  const men = map.boxes.find((b) => b.name === "Menagerie");
  // 30 piles, 2 landscape stacks, Horse, and the tray's randomizer slot.
  ok("Menagerie collapses its 40 landscapes into 2 stacks",
    men.slots.length === 30 + 2 + 1 + 1, `got ${men.slots.length} slots`);
  ok("the Ways stack is a slot", men.slots.includes("Ways (Menagerie)"));
  ok("no individual Way is a slot", !men.slots.includes("Way of the Mouse"));
  ok("every slot is unique", new Set(map.boxes.flatMap((b) => b.slots)).size
    === map.boxes.flatMap((b) => b.slots).length);

  // A wanted landscape must light up its stack and name the card to pull.
  const session = generateSession(db, {
    owned: ALL, seed: 7, kingdoms: [{ players: 4 }, { players: 2 }],
  });
  const wanted = collectWanted(db, session, { basics: "all" });
  for (const game of session.kingdoms) {
    for (const l of game.landscapes) {
      const slot = slotFor(l);
      ok(`${l.name} lights up ${slot}`, wanted.has(slot));
      ok(`${slot} names ${l.name} to pull`, wanted.get(slot).cards.has(l.name));
    }
  }
  // Every slot the session wants must exist in the seeded map, or the box view
  // cannot show it.
  const slots = new Set(map.boxes.flatMap((b) => b.slots));
  for (const key of wanted.keys()) ok(`${key} has a slot`, slots.has(key));
}

// ── Shipped box layouts ────────────────────────────────────────────

{
  // Base 2E matches the inlay reconstructed in research/06-box-layouts.md.
  // That is the "inlay" ordering; the default rule is plain A-Z.
  const box = seedBoxMap(db, [{ set: "Base", edition: 2 }], "per-set", "inlay").boxes[0];
  const cardSlots = box.slots.filter((x) => db.byName.get(x));
  eq("Base 2E has 33 card slots", cardSlots.length, 33);
  ok("plus a randomizer compartment", box.slots.length === 34);
  eq("Base 2E is two lanes", box.columns, 2);
  eq("Base 2E lane 1 holds 18", boxRows(box), 18);
  eq("Base 2E lane 2 holds 16", box.slots.length - boxRows(box), 16);
  eq("lane 1 starts at Artisan", box.slots[0], "Artisan");
  eq("lane 1 ends at Silver", box.slots[17], "Silver");
  eq("lane 2 starts at Poacher", box.slots[18], "Poacher");
  eq("lane 2 ends at Gold", box.slots[box.slots.length - 1], "Gold");
  eq("Copper sits after Council Room", box.slots[6], "Copper");
  eq("Curse sits after Vassal", box.slots[box.slots.indexOf("Vassal") + 1], "Curse");
  ok("Base 2E is not plain alphabetical",
    !box.slots.every((v, i) => i === 0 || box.slots[i - 1].localeCompare(v) <= 0));

  // Owning both editions means more piles than the tray was cut for, so the
  // fixed lane split must NOT be claimed.
  const both = seedBoxMap(db, [{ set: "Base", edition: 1 }, { set: "Base", edition: 2 }], "per-set", "inlay").boxes[0];
  ok("both editions give more than 33 piles", both.slots.length > 33);
  eq("an over-full box splits evenly instead", boxRows(both), Math.ceil(both.slots.length / 2));
  eq("the known order still leads", both.slots[0], "Artisan");

  // Unverified sets fall back to two alphabetical lanes.
  const unmeasuredBox = seedBoxMap(db, [{ set: "Intrigue", edition: 2 }], "per-set").boxes[0];
  eq("an unverified box is two lanes", unmeasuredBox.columns, 2);
  const unmeasuredCards = unmeasuredBox.slots.filter((x) => db.byName.get(x));
  ok("an unverified box is alphabetical",
    unmeasuredCards.every((v, i) => i === 0 || unmeasuredCards[i - 1].localeCompare(v) <= 0));

  // The list view must walk the boxes in the order the box view draws them,
  // or the two views disagree about where to go next.
  const ALL_MAP = seedBoxMap(db, ALL, "per-set");
  const session = generateSession(db, {
    owned: ALL, seed: 7, kingdoms: [{ players: 4 }, { players: 4 }],
  });
  const pl = buildPickList(db, session, ALL_MAP);
  for (const listed of pl.boxes) {
    const src = ALL_MAP.boxes.find((b) => b.name === listed.name);
    // A landscape stack wanted by two kingdoms gets a row each, keyed
    // "<slot> \u00b7 K1" and "\u00b7 K2", which never equals a slot name -- so
    // comparing keys to slot names quietly dropped those rows and passed.
    // Compare the slot each row sits in, which is the real invariant.
    const at = listed.rows.map((r) => r.slot);
    ok(`list order matches box order in ${listed.name}`,
      at.every((v, i) => i === 0 || at[i - 1] <= v), at.join(","));
    ok(`every row names the slot it sits in, in ${listed.name}`,
      listed.rows.every((r) => r.slotKey === src.slots[r.slot]
        || r.slotKey.startsWith(`${src.slots[r.slot]} \u00b7 K`)),
      listed.rows.map((r) => `${r.slotKey}@${r.slot}`).join(","));
  }
}

// ── Card art paths ─────────────────────────────────────────────────

{
  // A wrong path would silently 404 every card, so pin the scheme. The two
  // hex digits are the start of the MD5 of the filename -- these were checked
  // against the live wiki.
  eq("spaces become underscores", artFileName("Young Witch"), "Young_WitchArt.jpg");
  eq("a plain name", artFileName("Village"), "VillageArt.jpg");
  eq("a split pile uses its first half",
    artFileName("Patrician/Emporium"), "PatricianArt.jpg");
  eq("another split pile", artFileName("Sauna/Avanto"), "SaunaArt.jpg");

  const [thumb, full] = wikiUrls("VillageArt.jpg");
  eq("thumbnail url",
    thumb, "https://wiki.dominionstrategy.com/images/thumb/e/e6/VillageArt.jpg/320px-VillageArt.jpg");
  eq("full-size fallback",
    full, "https://wiki.dominionstrategy.com/images/e/e6/VillageArt.jpg");
  eq("two candidates, thumbnail first", wikiUrls("VillageArt.jpg").length, 2);

  // Known-good hashes from the set icons, which were fetched successfully.
  ok("hash dir matches a known file",
    wikiUrls("Alchemy_icon.png")[1].endsWith("/images/6/6a/Alchemy_icon.png"));
  ok("and another",
    wikiUrls("Dominion_icon.png")[1].endsWith("/images/b/b0/Dominion_icon.png"));

  // Cache names must be filesystem-safe, and must not collide.
  ok("cache path is slugged", cachePath("Young Witch").endsWith("young-witch.jpg"));
  ok("a slash never reaches the filename",
    !cachePath("Patrician/Emporium").split("/").pop().includes("/"));
  const slugs = new Set(db.kingdom.map((c) => cachePath(c.name)));
  eq("no two kingdom piles share a cache file", slugs.size, db.kingdom.length);
}

// ── Mixed piles ─────────────────────────────────────────────────────

{
  const parts = (n) => pileComponents(db, db.byName.get(n)).map((c) => c.name);

  // The Allies piles stack cheapest on top, which is the rulebook's order.
  eq("Clashes breaks down in pile order",
    parts("Clashes").join(", "), "Battle Plan, Archer, Warlord, Territory");
  eq("Augurs too",
    parts("Augurs").join(", "), "Herb Gatherer, Acolyte, Sorceress, Sibyl");
  eq("Wizards too",
    parts("Wizards").join(", "), "Student, Conjurer, Sorcerer, Lich");
  eq("each Allies pile has 4", parts("Forts").length, 4);
  eq("Odysseys has 4", parts("Odysseys").length, 4);
  eq("Townsfolk has 4", parts("Townsfolk").length, 4);

  // Split piles have no group type; they split on the name, cheaper first.
  eq("a split pile splits by name",
    parts("Catapult/Rocks").join(", "), "Catapult, Rocks");
  eq("the promo split pile too",
    parts("Sauna/Avanto").join(", "), "Sauna, Avanto");
  eq("Patrician/Emporium", parts("Patrician/Emporium").join(", "), "Patrician, Emporium");

  eq("Knights has 10", parts("Knights").length, 10);
  eq("Castles has 8", parts("Castles").length, 8);
  eq("Castles run cheapest first", parts("Castles")[0], "Humble Castle");
  eq("Ruins has 5", parts("Ruins").length, 5);
  eq("Shelters has 3", parts("Shelters").length, 3);
  ok("Shelters are the right three",
    SHELTER_NAMES.every((n) => parts("Shelters").includes(n)));
  eq("Boons has 12", parts("Boons").length, 12);
  eq("Hexes has 12", parts("Hexes").length, 12);
  ok("Loot has plenty", parts("Loot").length >= 15);

  // An ordinary pile is not a mixed pile.
  eq("Village has no components", parts("Village").length, 0);
  eq("Copper has no components", parts("Copper").length, 0);
  eq("an Event has no components", parts("Bury").length, 0);

  // No component is ever its own parent, and none leaks between groups.
  for (const n of ["Clashes", "Augurs", "Knights", "Castles", "Loot"]) {
    ok(`${n} excludes itself`, !parts(n).includes(n));
  }
  ok("Clash members are not in Augurs",
    !parts("Augurs").some((x) => parts("Clashes").includes(x)));

  // Shuffled piles are described differently from stacked ones.
  ok("Knights is shuffled", pileIsShuffled(db.byName.get("Knights")));
  ok("Ruins is shuffled", pileIsShuffled(db.byName.get("Ruins")));
  ok("Clashes is stacked, not shuffled", !pileIsShuffled(db.byName.get("Clashes")));

  // Every mixed-pile card in the data must belong to exactly one parent, or
  // the breakdown would silently drop cards.
  const parents = db.all.filter((c) => pileComponents(db, c).length);
  const owned = new Map();
  for (const p of parents) {
    for (const c of pileComponents(db, p)) {
      owned.set(c.name, (owned.get(c.name) || 0) + 1);
    }
  }
  const orphans = db.mixed.filter((c) => !owned.has(c.name)).map((c) => c.name);
  eq("no mixed-pile card is orphaned", orphans.join(", "), "");

  // The other direction: a pile whose only text is its Setup line says
  // nothing about what its cards do, so the Play tab lists its cards under
  // it. Every such pile must resolve to cards, or it shows just the setup.
  eq("Settlers/Bustling Village breaks down",
    parts("Settlers/Bustling Village").join(", "), "Settlers, Bustling Village");
  // Landscapes are not piles: Inherited is a Trait that is all setup.
  const setupOnly = db.all
    .filter((c) => c.purpose !== "Landscape")
    .filter((c) => /^Setup:/.test((c.instructions || "").trim()))
    .filter((c) => !pileComponents(db, c).length)
    .map((c) => c.name);
  eq("no setup-only pile is left without its cards", setupOnly.join(", "), "");
}

// ── Box ordering ────────────────────────────────────────────────

{
  // Seaside 2E, read off a photograph of the real tray. Every one of its 27
  // piles, strictly alphabetical down the first lane then the second, split
  // 17/10 -- not evenly, which is why lane capacity is a measured constant.
  const SEASIDE_LANE_1 = [
    "Astrolabe", "Bazaar", "Blockade", "Caravan", "Corsair", "Cutpurse",
    "Fishing Village", "Haven", "Island", "Lighthouse", "Lookout",
    "Merchant Ship", "Monkey", "Native Village", "Outpost", "Pirate", "Sailor",
  ];
  const SEASIDE_LANE_2 = [
    "Salvager", "Sea Chart", "Sea Witch", "Smugglers", "Tactician",
    "Tide Pools", "Treasure Map", "Treasury", "Warehouse", "Wharf",
  ];

  const box = seedBoxMap(db, [{ set: "Seaside", edition: 2 }], "per-set").boxes[0];
  const rows = boxRows(box);
  eq("Seaside 2E has 27 piles", box.slots.filter((x) => db.byName.get(x)).length, 27);
  eq("its first lane holds 17", rows, 17);
  eq("and the second holds 11", box.slots.length - rows, 11);
  eq("lane 1 matches the real tray", box.slots.slice(0, rows).join("|"), SEASIDE_LANE_1.join("|"));
  // The tray's randomizer compartment sits between Warehouse and Wharf.
  eq("lane 2 matches the real tray", box.slots.slice(rows).join("|"),
    [...SEASIDE_LANE_2.slice(0, 9), "\u00b7 Randomizers (Seaside)", "Wharf"].join("|"));
  ok("the real tray is not cost-ordered", (() => {
    const costs = [...SEASIDE_LANE_1, ...SEASIDE_LANE_2]
      .map((n) => db.byName.get(n).cost.coins);
    return costs.some((c, i) => i && costs[i - 1] > c);
  })());
  ok("Seaside 2E is a measured tray", box.measured);

  // The default rule is A-Z, and it is what produced the match above.
  eq("A-Z is the default", DEFAULT_BOX_ORDER, "name");
  ok("every advertised order works", Object.keys(BOX_ORDERS).every((o) => {
    const m = seedBoxMap(db, [{ set: "Seaside", edition: 2 }], "per-set", o);
    const piles = m.boxes[0].slots.filter((x) => db.byName.get(x));
    return m.order === o && piles.length === 27;
  }));

  // By cost is the other rule, and it must actually differ.
  const byCost = seedBoxMap(db, [{ set: "Seaside", edition: 2 }], "per-set", "cost").boxes[0];
  ok("cost order differs from A-Z", byCost.slots.join("|") !== box.slots.join("|"));
  // Component compartments are not cards, so they are not in the sort.
  const costs = byCost.slots
    .map((n) => db.byName.get(n))
    .filter((c) => c && c.purpose === "Kingdom Pile")
    .map((c) => c.cost.coins);
  ok("cost order really is by cost", costs.every((c, i) => i === 0 || costs[i - 1] <= c));

  // One rule for the whole collection: no box may be ordered differently.
  const many = seedBoxMap(db, ALL, "per-set", "name");
  eq("the order is recorded once", many.order, "name");
  for (const b of many.boxes) {
    const kingdomSlots = b.slots.filter((x) => {
      const c = db.byName.get(x);
      return c && c.purpose === "Kingdom Pile";
    });
    // A box whose exact slot sequence was measured follows the tray, not the
    // sort -- the Dominion tray parks Gardens with the Victory cards.
    if (!b.sequenced) {
      ok(`${b.name} is A-Z`, kingdomSlots.every(
        (v, i) => i === 0 || kingdomSlots[i - 1].localeCompare(v) <= 0));
    }
    // A measured tray uses its real split; an unmeasured one splits evenly
    // and must say it is a guess.
    if (b.measured) {
      // Measured means either a known tray shape or a known slot sequence.
      ok(`${b.name} is flagged as measured`,
        !!(KNOWN_TRAYS[b.id] || KNOWN_TRAYS[`${b.id}/1`] || KNOWN_TRAYS[`${b.id}/2`]
          || KNOWN_LAYOUTS[b.id] || KNOWN_LAYOUTS[`${b.id}/1`] || KNOWN_LAYOUTS[`${b.id}/2`]));
    } else {
      eq(`${b.name} uses the derived estimate`, boxRows(b), estimateRows(b.slots.length));
    }
  }
}

// ── Renaissance tray, and Artifacts ─────────────────────────────────

{
  // Read off a photograph of a real Renaissance tray. Renaissance has only
  // ever had one edition and is still alphabetical, which is why the rule is
  // not "1st edition sorts by cost" -- it is that the modern printings sort
  // by name.
  const ORDER = [
    "Acting Troupe", "Border Guard", "Cargo Ship", "Ducat", "Experiment",
    "Flag Bearer", "Hideout", "Improve", "Inventor", "Lackeys",
    "Mountain Village", "Old Witch", "Patron", "Priest", "Recruiter",
    "Research", "Scepter", "Scholar", "Sculptor", "Seer", "Silk Merchant",
    "Spices", "Swashbuckler", "Treasurer", "Villain",
  ];
  const box = seedBoxMap(db, [{ set: "Renaissance", edition: 1 }], "per-set").boxes[0];
  const kingdom = box.slots.filter((x) => {
    const c = db.byName.get(x);
    return c && c.purpose === "Kingdom Pile";
  });
  eq("all 25 Renaissance piles", kingdom.length, 25);
  eq("in the tray's order", kingdom.join("|"), ORDER.join("|"));
  const costs = ORDER.map((n) => db.byName.get(n).cost.coins);
  ok("the tray is not cost ordered", costs.some((c, i) => i && costs[i - 1] > c));

  // Artifacts are printed on their owner's label, so they are not slots.
  const artifacts = {
    Flag: "Flag Bearer",
    Horn: "Border Guard",
    Lantern: "Border Guard",
    Key: "Treasurer",
    "Treasure Chest": "Swashbuckler",
  };
  for (const [artifact, owner] of Object.entries(artifacts)) {
    eq(`${artifact} sits on ${owner}`, slotFor(db.byName.get(artifact)), owner);
    ok(`${artifact} is not a slot of its own`, !box.slots.includes(artifact));
  }
  ok("both Border Guard artifacts share one slot",
    slotFor(db.byName.get("Horn")) === slotFor(db.byName.get("Lantern")));

  // And a kingdom using one must still say which Artifact to pull.
  const session = generateSession(db, {
    owned: ALL, seed: 1,
    kingdoms: [{ players: 4, board: {
      kingdom: ["Border Guard", "Treasurer", "Village", "Market", "Smithy",
        "Militia", "Moat", "Cellar", "Laboratory", "Festival"]
        .map((n) => db.byName.get(n)),
      landscapes: [],
    } }],
  });
  const wanted = collectWanted(db, session, { basics: "all" });
  ok("Border Guard's slot is wanted", wanted.has("Border Guard"));
  const bg = wanted.get("Border Guard");
  ok("and it names the Horn", bg.cards.has("Horn"));
  ok("and the Lantern", bg.cards.has("Lantern"));
  ok("Treasurer names the Key", wanted.get("Treasurer").cards.has("Key"));
  ok("no stray Horn slot", !wanted.has("Horn"));
}

// ── Shelters and Colony each get their own randomizer ──────────────
//
// One card decides Shelters, a different card decides Colony. With half the
// kingdom from each set, a shared card could never give both; two cards do,
// about a quarter of the time.
{
  const from = (set) => db.kingdom.filter((c) => c.set === set).slice(0, 5);
  const kingdom = [...from("Dark Ages"), ...from("Prosperity")];
  let both = 0, shelters = 0, colony = 0;
  const N = 200;
  for (let seed = 1; seed <= N; seed++) {
    const g = generateSession(db, {
      owned: ALL, seed, kingdoms: [{ players: 4, board: { kingdom, landscapes: [] } }],
    }).kingdoms[0];
    if (g.useShelters) shelters++;
    if (g.useColony) colony++;
    if (g.useShelters && g.useColony) both++;
  }
  ok("a 5/5 kingdom sometimes gets Shelters and Colony together", both > 0, `${both}/${N}`);
  ok("Shelters about half the time", shelters > N * 0.35 && shelters < N * 0.65, `${shelters}/${N}`);
  ok("Colony about half the time", colony > N * 0.35 && colony < N * 0.65, `${colony}/${N}`);
}

// ── A profile's played cards are dealt last ───────────────────────
//
// With "work through every card" on, the cards a profile has played are
// passed to the engine as `avoid`. They go to the bottom of the deal: fresh
// cards first, and a played card only once the fresh ones run out.
{
  const owned = [{ set: "Base", edition: 2 }, { set: "Menagerie", edition: 1 }];
  const pool = eligible(db, owned);
  const deal = (avoid, seed) => generateSession(db, {
    owned, seed, avoid, kingdoms: [{ players: 4 }],
  }).kingdoms[0];
  const names = (g) => g.board.kingdom;

  const fresh10 = pool.kingdom.slice(0, 10).map((c) => c.name);
  const played = pool.kingdom.slice(10).map((c) => c.name);
  let allFresh = true;
  for (let seed = 1; seed <= 20; seed++) {
    const k = names(deal(played, seed));
    if (!fresh10.every((n) => k.includes(n))) allFresh = false;
  }
  ok("ten fresh cards left: the kingdom is exactly those ten", allFresh);

  const fresh4 = pool.kingdom.slice(0, 4).map((c) => c.name);
  const played4 = pool.kingdom.slice(4).map((c) => c.name);
  let topped = true;
  for (let seed = 1; seed <= 20; seed++) {
    const k = names(deal(played4, seed));
    if (k.length !== 10 || !fresh4.every((n) => k.includes(n))) topped = false;
  }
  ok("four fresh cards left: all four, topped up with played ones", topped);

  // Every landscape played: they still turn up, just with no fresh ones to
  // prefer. Pushing them below every kingdom card would deal none at all.
  const allLandscapes = pool.landscapes.map((c) => c.name);
  let sawLandscape = false;
  for (let seed = 1; seed <= 40 && !sawLandscape; seed++) {
    if (deal(allLandscapes, seed).landscapes.length) sawLandscape = true;
  }
  ok("landscapes still dealt when every one has been played", sawLandscape);

  eq("no avoid list: the same seed deals the same kingdom",
    names(deal([], 7)).join(), names(generateSession(db, {
      owned, seed: 7, kingdoms: [{ players: 4 }],
    }).kingdoms[0]).join());
}

// ── A landscape stack shared by two tables ──────────────────────────
//
// Each set's Ways are one stack, so a Way for each table comes out of the
// same slot. The pick list splits it into a row per table, so each row says
// which Way goes where.
{
  const board = (kingdom, landscapes) => ({ players: 4, board: {
    kingdom: kingdom.map((n) => db.byName.get(n)),
    landscapes: landscapes.map((n) => db.byName.get(n)),
  } });
  const session = generateSession(db, {
    owned: ALL, seed: 1,
    kingdoms: [
      board(["Village", "Market", "Smithy", "Militia", "Moat",
        "Cellar", "Laboratory", "Festival", "Library", "Chapel"], ["Way of the Owl"]),
      board(["Artisan", "Bandit", "Bureaucrat", "Council Room", "Gardens",
        "Harbinger", "Merchant", "Mine", "Moneylender", "Poacher"], ["Way of the Camel"]),
    ],
  });
  const slot = slotFor(db.byName.get("Way of the Owl"));
  const ways = buildPickList(db, session, seedBoxMap(db, ALL, "per-set"))
    .boxes.flatMap((b) => b.rows).filter((r) => r.slotKey.startsWith(slot));
  eq("the shared Ways stack splits into a row per table", ways.length, 2);
  eq("each row goes to one table, with its own Way",
    ways.map((r) => `K${r.kingdoms.join(",")}:${r.cards.join(",")}`).join(" "),
    "K1:Way of the Owl K2:Way of the Camel");
  eq("each row is ticked on its own", new Set(ways.map((r) => r.slotKey)).size, 2);
}

// ── The Renaissance tray's own compartments ─────────────────────────
//
// Re-measured from research/trays/renaissance.jpg, this time with the
// compartments that hold no cards. That is the whole point of the pass: the
// earlier model listed 27 card slots against a lane of 16, so the second
// lane ran out after eleven cells and the Projects stack -- which the tray
// puts in the bottom corner, beside the wooden cubes -- floated in the
// middle of the box.

{
  const box = seedBoxMap(db, [{ set: "Renaissance", edition: 1 }], "per-set").boxes[0];
  const [l1, l2] = boxLanes(box);

  eq("both Renaissance lanes are 18 deep", `${l1.length}+${l2.length}`, "18+18");
  eq("the tray is 36 compartments", box.slots.length, 36);

  // The corners, which are what a glance at the box checks.
  eq("Acting Troupe starts lane 1", l1[0], "Acting Troupe");
  eq("Scepter starts lane 2", l2[0], "Scepter");
  eq("the wooden cubes end lane 1", l1[17], "\u00b7 Wooden cubes (Renaissance)");
  eq("Projects ends lane 2", l2[17], "Projects (Renaissance)");

  // The token row, which is why the lanes are 18 rather than 17.
  eq("coin tokens sit at row 7 of lane 1", l1[6], "\u00b7 Coin tokens (Renaissance)");
  eq("the villager tokens face them", l2[6], "\u00b7 Villager tokens (Renaissance)");
  ok("and the villagers are flagged as read off the colour, not a word",
    (box.estimatedSlots || []).includes("\u00b7 Villager tokens (Renaissance)"));
  ok("the coin tokens are not a guess",
    !(box.estimatedSlots || []).includes("\u00b7 Coin tokens (Renaissance)"));

  // The randomizers, below Treasurer rather than beside Villain.
  eq("randomizers sit at row 10 of lane 2", l2[9],
    "\u00b7 Randomizers (Renaissance)");
  eq("Treasurer is directly above them", l2[8], "Treasurer");
  eq("Villain is two rows below", l2[11], "Villain");

  // Six compartments carry no printed name: the one under the randomizers
  // and the five blank scrolls between Villain and the Projects.
  const blanks = box.slots.filter(isBlankSlot);
  eq("six compartments are unlabelled", blanks.length, 6);
  ok("every blank is in the second lane", blanks.every((x) => l2.includes(x)));
  ok("a blank is a compartment first", blanks.every(isComponentSlot));
  eq("a blank has nothing to show", slotDisplay(db, blanks[0]).label, "");
  ok("a blank says so", slotDisplay(db, blanks[0]).blank);
  eq("row 11 of lane 2 is empty", l2[10], blanks[0]);
  for (let i = 12; i <= 16; i++) {
    ok(`row ${i + 1} of lane 2 is a blank scroll`, isBlankSlot(l2[i]), l2[i]);
  }

  // The four walls run straight across, which is the shape the photograph
  // shows: six piles, the tokens, four piles, six piles, then the closing
  // row. `gaps` names the first slot after each wall.
  const walls = new Set(box.gaps);
  for (const [lane, rows] of [[l1, [6, 7, 11, 17]], [l2, [6, 7, 11, 17]]]) {
    for (const r of rows) {
      ok(`a wall sits above row ${r + 1}`, walls.has(lane[r]), lane[r]);
    }
  }
  eq("and there are no others", walls.size, 8);
  ok("no wall falls mid-run", ![1, 2, 3, 4, 5, 8, 9, 10, 12, 13, 14, 15, 16]
    .some((r) => walls.has(l1[r]) || walls.has(l2[r])));

  // All 25 piles are still there, and none of the new compartments is one.
  eq("still 25 piles", box.slots.filter((x) => {
    const c = db.byName.get(x);
    return c && c.purpose === "Kingdom Pile";
  }).length, 25);
  eq("no slot is listed twice", new Set(box.slots).size, box.slots.length);
}

// ── Tray shapes ────────────────────────────────────────────────────

{
  const boxOf = (set, edition = 2) =>
    seedBoxMap(db, [{ set, edition }], "per-set").boxes[0];

  // The four trays that have been seen keep their measured split.
  eq("Base 2E first lane", boxRows(boxOf("Base", 2)), 18);
  eq("Seaside 2E first lane", boxRows(boxOf("Seaside", 2)), 17);
  eq("Renaissance first lane", boxRows(boxOf("Renaissance", 1)), 18);
  eq("Rising Sun first lane", boxRows(boxOf("Rising Sun", 1)), 17);
  for (const [set, ed] of [["Base", 2], ["Seaside", 2], ["Renaissance", 1], ["Rising Sun", 1]]) {
    ok(`${set} is marked measured`, boxOf(set, ed).measured);
  }

  // Menagerie, read off a photo. The Events stack ends the first lane, Horse
  // has its own compartment part-way down the second, and Ways ends it.
  const men = boxOf("Menagerie", 1);
  eq("Menagerie first lane", boxRows(men), 17);
  ok("Menagerie is marked measured", men.measured);
  const [menL1, menL2] = boxLanes(men);
  eq("Menagerie has 30 piles", men.slots.filter((x) => {
    const c = db.byName.get(x);
    return c && c.purpose === "Kingdom Pile";
  }).length, 30);
  eq("Events ends lane 1", menL1[menL1.length - 1], "Events (Menagerie)");
  eq("Ways ends lane 2", menL2[menL2.length - 1], "Ways (Menagerie)");
  eq("Horse follows Sanctuary", menL2[menL2.indexOf("Sanctuary") + 1], "Horse");
  ok("Horse is not at the end", menL2.indexOf("Horse") < menL2.length - 2);

  // Plunder, photographed: two lanes of 20, A-L then M-W.
  const plunder = boxOf("Plunder", 1);
  eq("Plunder has two lanes", plunder.columns, 2);
  ok("Plunder is marked measured", plunder.measured);
  eq("Plunder first lane", boxRows(plunder), 22);
  const plKingdom = plunder.slots.filter((x) => {
    const c = db.byName.get(x);
    return c && c.purpose === "Kingdom Pile";
  });
  eq("Plunder has 40 piles", plKingdom.length, 40);
  // The photo's own order: Loot and Traits sit between Fortune Hunter and
  // Frigate, and Events between Shaman and Silver Mine. A plain sort would
  // put all three after the kingdom cards, which is what this guards.
  const [plL1, plL2] = boxLanes(plunder);
  eq("Loot follows Fortune Hunter", plL1[plL1.indexOf("Fortune Hunter") + 1], "Loot");
  eq("Traits follows Loot", plL1[plL1.indexOf("Loot") + 1], "Traits (Plunder)");
  eq("Frigate follows Traits", plL1[plL1.indexOf("Traits (Plunder)") + 1], "Frigate");
  eq("lane 1 still ends at Longship", plL1[plL1.length - 1], "Longship");
  eq("Events sits mid lane 2", plL2[plL2.indexOf("Shaman") + 2], "Events (Plunder)");
  eq("Silver Mine follows Events", plL2[plL2.indexOf("Events (Plunder)") + 1], "Silver Mine");
  eq("lane 2 ends at Wealthy Village", plL2[plL2.length - 1], "Wealthy Village");
  ok("none of the three is dumped at the end",
    !["Loot", "Traits (Plunder)", "Events (Plunder)"].includes(plL2[plL2.length - 1]));

  // The tray's randomizer compartment is drawn but is never a pile to pull.
  ok("Plunder has a randomizer compartment",
    plunder.slots.some((x) => x.startsWith("\u00b7 ")));

  // Every tray that has been photographed turned out to be two lanes, so the
  // default of two is evidence rather than assumption.
  for (const [set, ed] of [["Base", 2], ["Seaside", 2], ["Renaissance", 1],
    ["Rising Sun", 1], ["Menagerie", 1], ["Plunder", 1]]) {
    eq(`${set} is two lanes`, boxOf(set, ed).columns, 2);
  }

  // Everything else is an honest even split over two lanes, flagged as a guess.
  const unmeasured = [["Intrigue", 2], ["Alchemy", 1], ["Prosperity", 2],
    ["Cornucopia & Guilds", 2], ["Nocturne", 1]];
  for (const [set, ed] of unmeasured) {
    const b = boxOf(set, ed);
    eq(`${set} defaults to two lanes`, b.columns, 2);
    ok(`${set} is not claimed as measured`, !b.measured);
    eq(`${set} uses the derived estimate`, boxRows(b), estimateRows(b.slots.length));
  }

  // Lanes must account for every slot exactly once -- no slot lost off the
  // end, none drawn twice, and no phantom extra lane. A measured tray's lanes
  // are uneven, so this cannot be left to an even split.
  for (const set of SET_ORDER) {
    const ed = ["Base", "Intrigue", "Seaside", "Prosperity",
      "Cornucopia & Guilds", "Hinterlands"].includes(set) ? 2 : 1;
    const b = boxOf(set, ed);
    if (!b) continue;
    const lanes = boxLanes(b);
    eq(`${set} uses its lane count`, lanes.length, b.columns);
    eq(`${set} lanes hold every slot`,
      lanes.reduce((n, l) => n + l.length, 0), b.slots.length);
    eq(`${set} lanes in order`, lanes.flat().join("|"), b.slots.join("|"));
    ok(`${set} has no empty lane`, lanes.every((l) => l.length > 0));
    eq(`${set} first lane matches boxRows`, lanes[0].length, boxRows(b));
  }

  // Menagerie is the case that exposed this: 33 slots, first lane 16, so an
  // even split or a 16-row grid would both be wrong.
  const menLanes = boxLanes(boxOf("Menagerie", 1));
  eq("Menagerie lanes", menLanes.map((l) => l.length).join("/"), "17/17");
  eq("Plunder lanes", boxLanes(boxOf("Plunder", 1)).map((l) => l.length).join("/"), "22/22");

  // Empires, read off research/trays/empires.jpg. Two lanes of 17 and 10,
  // alphabetical -- except Castles, which leaves the run and sits low in the
  // second lane in its own block, the way Horse and Loot do in theirs.
  const emp = boxOf("Empires", 1);
  ok("Empires is marked measured", emp.measured);
  const [empL1, empL2] = boxLanes(emp);
  eq("Empires lanes", `${empL1.length}/${empL2.length}`, "17/10");
  eq("lane 1 runs Archive to Overlord, then Landmarks",
    empL1.join("|"),
    ["Archive", "Capital", "Catapult/Rocks", "Chariot Race", "Charm",
      "City Quarter", "Crown", "Encampment/Plunder", "Enchantress", "Engineer",
      "Farmers' Market", "Forum", "Gladiator/Fortune", "Groundskeeper",
      "Legionary", "Overlord", "Landmarks (Empires)"].join("|"));
  eq("lane 2 runs Patrician to Events, with Castles out of order",
    empL2.join("|"),
    ["Patrician/Emporium", "Royal Blacksmith", "Sacrifice",
      "Settlers/Bustling Village", "Temple", "Villa", "Wild Hunt",
      "\u00b7 Randomizers (Empires)", "Castles", "Events (Empires)"].join("|"));

  // The thing a sort would get wrong: Castles is third alphabetically and
  // would head lane 1, but the tray puts it ninth in lane 2.
  ok("Castles is not in the alphabetical run", !empL1.includes("Castles"));
  ok("Castles sits below Wild Hunt", empL2.indexOf("Castles") > empL2.indexOf("Wild Hunt"));
  eq("all 24 Empires piles", emp.slots.filter((x) => {
    const c = db.byName.get(x);
    return c && c.purpose === "Kingdom Pile";
  }).length, 24);

  // Its randomizer compartment is in the photo, so it is not a guess.
  ok("the Empires compartment is not flagged estimated",
    !(emp.estimatedSlots || []).some((x) => x.startsWith("\u00b7 ")));

  // And the estimate this replaces had already predicted the lane feet --
  // which is the point of keeping the estimator honest.
  eq("Landmarks still ends lane 1", empL1[empL1.length - 1], "Landmarks (Empires)");
  eq("Events still ends lane 2", empL2[empL2.length - 1], "Events (Empires)");

  // Hinterlands 2E, read off research/trays/hinterlands-2e.jpg. Two lanes of
  // 17 and 10, strictly alphabetical -- nothing leaves the run, and the box
  // has no landscapes. The one thing the photo moved was the randomizer.
  const hint = boxOf("Hinterlands", 2);
  ok("Hinterlands 2E is marked measured", hint.measured);
  const [hL1, hL2] = boxLanes(hint);
  eq("Hinterlands lanes", `${hL1.length}/${hL2.length}`, "17/10");
  eq("lane 1 runs Berserker to Scheme",
    hL1.join("|"),
    ["Berserker", "Border Village", "Cartographer", "Cauldron", "Crossroads",
      "Develop", "Farmland", "Fool's Gold", "Guard Dog", "Haggler", "Highway",
      "Inn", "Jack of All Trades", "Margrave", "Nomads", "Oasis",
      "Scheme"].join("|"));
  eq("lane 2 runs Souk to Witch's Hut",
    hL2.join("|"),
    ["Souk", "Spice Merchant", "Stables", "Trader", "Trail", "Tunnel",
      "Weaver", "Wheelwright", "\u00b7 Randomizers (Hinterlands)",
      "Witch's Hut"].join("|"));
  eq("all 26 Hinterlands 2E piles", hint.slots.filter((x) => {
    const c = db.byName.get(x);
    return c && c.purpose === "Kingdom Pile";
  }).length, 26);
  // The compartment is in the photo, between Wheelwright and Witch's Hut.
  ok("the Hinterlands compartment is not flagged estimated",
    !(hint.estimatedSlots || []).some((x) => x.startsWith("\u00b7 ")));
  eq("and it sits second from the foot of lane 2",
    hL2.indexOf("\u00b7 Randomizers (Hinterlands)"), hL2.length - 2);

  // Allies, read off research/trays/allies.jpg. Two lanes of 17 and 16, all
  // 31 piles alphabetical -- and the Allies stack ends the FIRST lane, which
  // is the lane the estimate did not pick.
  const ally = boxOf("Allies", 1);
  ok("Allies is marked measured", ally.measured);
  const [aL1, aL2] = boxLanes(ally);
  eq("Allies lanes", `${aL1.length}/${aL2.length}`, "17/16");
  eq("the Allies stack ends lane 1", aL1[aL1.length - 1], "Allies (Allies)");
  ok("and is not in lane 2", !aL2.includes("Allies (Allies)"));
  eq("lane 1 starts at Augurs", aL1[0], "Augurs");
  eq("lane 2 starts at Innkeeper", aL2[0], "Innkeeper");
  eq("lane 2 ends at Wizards", aL2[aL2.length - 1], "Wizards");
  eq("all 31 Allies piles", ally.slots.filter((x) => {
    const c = db.byName.get(x);
    return c && c.purpose === "Kingdom Pile";
  }).length, 31);
  ok("the Allies compartment is not flagged estimated",
    !(ally.estimatedSlots || []).some((x) => x.startsWith("\u00b7 ")));

  // Dark Ages, read off research/trays/dark-ages.jpg. Two lanes of 20 and
  // 19, and not alphabetical: the piles that make Ruins, Madman, Mercenary
  // and Spoils leave the run to sit beside them.
  const da = boxOf("Dark Ages", 1);
  ok("Dark Ages is marked measured", da.measured);
  const [dL1, dL2] = boxLanes(da);
  eq("Dark Ages lanes", `${dL1.length}/${dL2.length}`, "20/19");
  eq("lane 1 runs Altar to Mystic", `${dL1[0]}..${dL1.at(-1)}`, "Altar..Mystic");
  eq("lane 2 runs Pillage to Spoils", `${dL2[0]}..${dL2.at(-1)}`, "Pillage..Spoils");
  eq("Ruins has its own compartment after Forager",
    dL1.slice(10, 13).join("|"), "Forager|Ruins|Fortress");
  ok("with walls either side", da.gaps.includes("Ruins") && da.gaps.includes("Fortress"));
  eq("the Hermit block", dL2.slice(8, 12).join("|"), "Hermit|Urchin|Rats|Shelters");
  eq("the randomizers head the last block of lane 2",
    dL2[12], "\u00b7 Randomizers (Dark Ages)");
  eq("all 35 Dark Ages piles", da.slots.filter((x) => {
    const c = db.byName.get(x);
    return c && c.purpose === "Kingdom Pile";
  }).length, 35);
  eq("Madman shares Hermit's compartment", slotFor(db.byName.get("Madman")), "Hermit");
  eq("Mercenary shares Urchin's", slotFor(db.byName.get("Mercenary")), "Urchin");
  ok("neither is a slot of its own",
    !da.slots.includes("Madman") && !da.slots.includes("Mercenary"));

  // Adventures, read off research/trays/adventures.jpg. Lanes of 18 and 16.
  // Each Traveller line's upgrades share one bin at the foot of its lane,
  // after Page or Peasant, so the bin is the slot and the cards go in it.
  const adv = boxOf("Adventures", 1);
  ok("Adventures is marked measured", adv.measured);
  const [advL1, advL2] = boxLanes(adv);
  eq("Adventures lanes are level", `${advL1.length}/${advL2.length}`, "18/18");
  eq("lane 1 runs Amulet to Page upgrades", `${advL1[0]}..${advL1.at(-1)}`,
    "Amulet..Page upgrades (Adventures)");
  eq("lane 2 runs Messenger to Peasant upgrades", `${advL2[0]}..${advL2.at(-1)}`,
    "Messenger..Peasant upgrades (Adventures)");
  eq("the randomizers head lane 1's middle block",
    advL1.slice(5, 8).join("|"), "Distant Lands|\u00b7 Randomizers (Adventures)|Dungeon");
  eq("an empty space beside the randomizers", advL2[6], advL1[6].replace(
    "\u00b7 Randomizers", "\u00b7 \u00b7 1"));
  eq("Events close lane 2's middle block, two rows deep",
    advL2.slice(7, 12).join("|"),
    "Relic|Royal Carriage|\u00b7 \u00b7 2 (Adventures)|Events (Adventures)|Storyteller");
  eq("Storyteller level with Guide", advL2.indexOf("Storyteller"), advL1.indexOf("Guide"));
  eq("the two upgrade bins level", advL2.indexOf("Peasant upgrades (Adventures)"),
    advL1.indexOf("Page upgrades (Adventures)"));
  eq("Page's upgrades follow Page", advL1.slice(16).join("|"),
    "Page|Page upgrades (Adventures)");
  eq("Peasant's upgrades follow Peasant", advL2.slice(16).join("|"),
    "Peasant|Peasant upgrades (Adventures)");
  for (const n of ["Treasure Hunter", "Warrior", "Hero", "Champion"]) {
    eq(`${n} lives in Page's bin`, slotFor(db.byName.get(n)), "Page upgrades (Adventures)");
  }
  for (const n of ["Soldier", "Fugitive", "Disciple", "Teacher"]) {
    eq(`${n} lives in Peasant's bin`, slotFor(db.byName.get(n)), "Peasant upgrades (Adventures)");
  }
  eq("all 30 Adventures piles have a slot", adv.slots.filter((x) => {
    const c = db.byName.get(x);
    return c && c.purpose === "Kingdom Pile";
  }).length, 30);

  // A kingdom with Page: the pick list asks for the bin, naming the cards.
  {
    const owned = [{ set: "Adventures", edition: 1 }];
    const pageBoard = ["Page", "Amulet", "Artificer", "Bridge Troll", "Caravan Guard",
      "Coin of the Realm", "Distant Lands", "Dungeon", "Duplicate", "Gear"];
    const session = generateSession(db, { owned, seed: 1, kingdoms: [{ players: 4, board: {
      kingdom: pageBoard.map((n) => db.byName.get(n)), landscapes: [] } }] });
    const rows = buildPickList(db, session, seedBoxMap(db, owned, "per-set"))
      .boxes.flatMap((b) => b.rows);
    const bin = rows.find((r) => r.slotKey === "Page upgrades (Adventures)");
    ok("the pick list asks for Page upgrades", !!bin);
    if (bin) {
      eq("labelled as the bin", bin.name, "Page upgrades");
      eq("naming what to take out", bin.cards.join(", "),
        "Champion, Hero, Treasure Hunter, Warrior");
    }
    ok("no row for a single upgrade", !rows.some((r) => r.name === "Warrior"));
  }

  // A single landscape stack is at a lane's foot in both trays that have
  // one, but in different lanes -- Renaissance's in the second, Allies' in
  // the first. The rule claims the foot, not the lane, and these two are
  // why. If a third single-stack tray ever settles it, change the rule.
  const ren = boxLanes(boxOf("Renaissance", 1));
  eq("Renaissance puts its one stack at the foot of lane 2",
    ren[ren.length - 1].at(-1), "Projects (Renaissance)");
  eq("Allies puts its one stack at the foot of lane 1",
    boxLanes(boxOf("Allies", 1))[0].at(-1), "Allies (Allies)");

  // Base 2E was reconstructed from the rulebook artwork and later
  // photographed. The photo agreed with all 34 slots, so the compartment
  // whose place had only been inferred is no longer flagged as a guess.
  const base = boxOf("Base", 2);
  ok("Base 2E is marked measured", base.measured);
  ok("its compartment is no longer a guess",
    !(base.estimatedSlots || []).some((x) => x.startsWith("\u00b7 ")));
  const [bL1, bL2] = boxLanes(base);
  eq("Base 2E lanes", `${bL1.length}/${bL2.length}`, "18/16");
  eq("the compartment sits between Witch and Workshop",
    bL2.slice(bL2.indexOf("Witch"), bL2.indexOf("Witch") + 3).join("|"),
    ["Witch", "\u00b7 Randomizers (Base)", "Workshop"].join("|"));
  // Silver and Gold close their lanes behind a compartment wall, measured
  // off the photo at 1.41x and 1.51x the local step.
  for (const slot of ["Silver", "Gold", "Copper", "Curse"]) {
    ok(`${slot} has a wall before it`, (base.gaps || []).includes(slot));
  }

  // Every modelled compartment whose position was actually seen falls in the
  // band the estimate is derived from. If a new tray breaks this, the
  // constant above needs rederiving rather than the test relaxing.
  // Adventures is the one exception: its compartment is in the first lane,
  // six piles down. The estimate only ever places one in the last lane, so
  // there is no lane-2 depth to fold in; ten of eleven trays still agree.
  for (const [key, L] of Object.entries(KNOWN_LAYOUTS)) {
    const i = L.order.findIndex((x) => x.startsWith("\u00b7 "));
    if (i < 0 || key === "Adventures") continue;
    if ((L.estimatedSlots || []).some((x) => x.startsWith("\u00b7 "))) continue;
    const within = i - L.rows;
    ok(`${key} keeps its compartment in lane 2`, within >= 0);
    const depth = within / (L.order.length - L.rows);
    ok(`${key} compartment depth is in the measured band`,
      depth >= 0.52 && depth <= 0.82, depth.toFixed(3));
  }
}

// ── A measured tray beats the sorting rule ──────────────────────────────

{
  // Under plain A-Z the base cards would bunch at the end. The real tray puts
  // Copper after Council Room and Silver at the foot of the first lane, so
  // that is what the app draws.
  const box = seedBoxMap(db, [{ set: "Base", edition: 2 }], "per-set", "name").boxes[0];
  const [lane1, lane2] = boxLanes(box);
  ok("Base follows its measured sequence", box.sequenced);
  eq("lane 1 ends at Silver", lane1[lane1.length - 1], "Silver");
  eq("lane 2 ends at Gold", lane2[lane2.length - 1], "Gold");
  eq("Copper follows Council Room", lane1[lane1.indexOf("Council Room") + 1], "Copper");
  eq("Curse follows Vassal", lane2[lane2.indexOf("Vassal") + 1], "Curse");
  ok("Gardens sits with the Victory cards",
    lane2.indexOf("Gardens") > lane2.indexOf("Workshop"));

  // Sorting by cost is a deliberate departure, so it ignores the sequence.
  const byCost = seedBoxMap(db, [{ set: "Base", edition: 2 }], "per-set", "cost").boxes[0];
  ok("by cost does not follow the tray", !byCost.sequenced);

  // An unmeasured box still just sorts.
  const intrigue = seedBoxMap(db, [{ set: "Intrigue", edition: 2 }], "per-set", "name").boxes[0];
  ok("Intrigue has no measured sequence", !intrigue.sequenced);
}

// ── Estimating an unphotographed tray ──────────────────────────────

{
  // The estimate is only worth drawing if it reproduces the trays that were
  // measured. Totals include each tray's randomizer compartment.
  const MEASURED = [
    // Renaissance's measured lane is 18 because two of its compartments
    // hold tokens and cubes rather than cards. The estimator only ever sees
    // card slots, so it cannot know that and is one short here -- which is
    // the honest comparison to make.
    ["Base", 34, 18], ["Seaside", 28, 17], ["Renaissance", 27, 18],
    ["Rising Sun", 28, 17], ["Menagerie", 34, 17], ["Plunder", 44, 22],
  ];
  let exact = 0;
  for (const [name, total, actual] of MEASURED) {
    const predicted = estimateRows(total);
    const off = Math.abs(predicted - actual);
    ok(`${name} estimate is within one slot`, off <= 1, `predicted ${predicted}, actual ${actual}`);
    if (off === 0) exact++;
  }
  ok("the estimate is exact on most measured trays", exact >= 4, `${exact} of 6`);

  // An even split would be materially worse, which is why this rule exists.
  const evenError = MEASURED.reduce(
    (n, [, t, a]) => n + Math.abs(Math.ceil(t / 2) - a), 0);
  const ruleError = MEASURED.reduce((n, [, t, a]) => n + Math.abs(estimateRows(t) - a), 0);
  ok("the rule beats an even split", ruleError < evenError, `${ruleError} vs ${evenError}`);

  // No box may end up with an empty lane, which a flat cap would cause.
  for (const total of [1, 2, 5, 13, 14, 17, 18, 27, 34, 35, 44, 56]) {
    const r = estimateRows(total);
    ok(`${total} slots leaves no empty lane`, r > 0 && r < total || total === 1);
    ok(`${total} slots fits in two lanes`, r * 2 >= total);
  }
  eq("the standard lane is 17", ESTIMATED_LANE, 17);

  // Every box gets a randomizer compartment, measured or estimated, since
  // every tray photographed has one.
  for (const set of SET_ORDER) {
    const ed = ["Base", "Intrigue", "Seaside", "Prosperity",
      "Cornucopia & Guilds", "Hinterlands"].includes(set) ? 2 : 1;
    const b = seedBoxMap(db, [{ set, edition: ed }], "per-set").boxes[0];
    if (!b) continue;
    ok(`${set} has a randomizer compartment`,
      b.slots.some((x) => x.startsWith("\u00b7 Randomizers")));
    ok(`${set} has no empty lane`, boxLanes(b).every((l) => l.length > 0));
  }
}

// ── Where an estimated randomizer compartment goes ─────────────────────

{
  // Across the photographed trays the compartment sits between 0.50 and
  // 0.82 of the way down the second lane. Never at the foot, which is where
  // simply appending it put it. Match the randomizer slot by name, not by
  // the component prefix: Renaissance's lane also holds tokens and blanks.
  for (const set of SET_ORDER) {
    const ed = ["Base", "Intrigue", "Seaside", "Prosperity",
      "Cornucopia & Guilds", "Hinterlands"].includes(set) ? 2 : 1;
    const b = seedBoxMap(db, [{ set, edition: ed }], "per-set").boxes[0];
    if (!b) continue;
    // The one photographed tray with its compartment in the first lane, six
    // piles down. Measured, so the estimate's rule does not apply to it.
    if (set === "Adventures") continue;
    const lanes = boxLanes(b);
    const lane2 = lanes[lanes.length - 1];
    const at = lane2.findIndex((x) => x.startsWith("\u00b7 Randomizers"));
    ok(`${set} puts the compartment in the last lane`, at !== -1);
    if (at === -1) continue;
    ok(`${set} does not put it at the foot`, at < lane2.length - 1,
      `at ${at + 1} of ${lane2.length}`);
    const depth = at / lane2.length;
    ok(`${set} places it in the measured range`, depth >= 0.4 && depth <= 0.85,
      `${depth.toFixed(2)}`);
  }

  // An estimated position is flagged as such; a measured one is not.
  const nocturne = seedBoxMap(db, [{ set: "Nocturne", edition: 1 }], "per-set").boxes[0];
  ok("an estimated compartment is flagged",
    (nocturne.estimatedSlots || []).some((x) => x.startsWith("\u00b7 ")));
  const plunder = seedBoxMap(db, [{ set: "Plunder", edition: 1 }], "per-set").boxes[0];
  ok("a photographed compartment is not flagged",
    !(plunder.estimatedSlots || []).some((x) => x.startsWith("\u00b7 ")));
}

// ── Landscape stacks sit at a lane's foot ───────────────────────────────────
//
// Every photographed tray that holds landscape stacks puts them at the foot of
// a lane (Renaissance, Menagerie, Rising Sun) or at the same depth down both
// lanes (Plunder, the oversized box), and none puts two in one lane. Sorting
// them inline instead buried them: Empires had both of its at the foot of the
// second lane with none in the first. Adventures, photographed later, is the
// exception -- its Events sit mid-lane, after Royal Carriage -- and is tested
// with the other measured trays.

{
  const boxOf = (set, edition = 1) =>
    seedBoxMap(db, [{ set, edition }], "per-set").boxes[0];

  // Empires: two stacks, so one ends each lane rather than both piling up at
  // the end of the second.
  const emp = boxOf("Empires");
  const [empL1, empL2] = boxLanes(emp);
  eq("Landmarks ends the first Empires lane", empL1[empL1.length - 1],
    "Landmarks (Empires)");
  eq("Events ends the second", empL2[empL2.length - 1], "Events (Empires)");
  ok("Empires keeps every kingdom pile", emp.slots.filter((x) => {
    const c = db.byName.get(x);
    return c && c.purpose === "Kingdom Pile";
  }).length === 24, `${emp.slots.length} slots`);

  // And the rule holds for every unmeasured box, not just those two.
  for (const set of SET_ORDER) {
    const ed = ["Base", "Intrigue", "Seaside", "Prosperity",
      "Cornucopia & Guilds", "Hinterlands"].includes(set) ? 2 : 1;
    const b = seedBoxMap(db, [{ set, edition: ed }], "per-set").boxes[0];
    if (!b || b.measured) continue;
    const lanes = boxLanes(b);
    for (const [i, lane] of lanes.entries()) {
      const stacks = lane.filter(isLandscapeStack);
      ok(`${set} lane ${i + 1} holds at most one stack`, stacks.length <= 1,
        stacks.join(", "));
      if (!stacks.length) continue;
      eq(`${set} lane ${i + 1} ends with its stack`, lane[lane.length - 1],
        stacks[0]);
    }
    // No box may lose or duplicate a slot in the rearranging.
    eq(`${set} keeps every slot exactly once`,
      new Set(b.slots).size, b.slots.length);
    eq(`${set} lanes hold every slot`,
      lanes.flat().join("|"), b.slots.join("|"));
  }
}

// ── Base cards across every player count ─────────────────────────────────────
//
// The picker no longer asks how many are playing, so the base-card table has
// to answer for all of them -- and Sun tokens have to be in it, since they
// scale with the table exactly as the base cards do.

{
  eq("five player counts", PLAYER_COUNTS.join(","), "2,3,4,5,6");

  const session = generateSession(db, { owned: ALL, seed: 11, kingdoms: [{ players: 4 }] });
  const pl = buildPickList(db, session, seedBoxMap(db, ALL, "per-set"));
  const row = (name) => pl.baseCards.find((r) => r.name === name);

  for (const r of pl.baseCards) {
    ok(`${r.name} has a count for every player count`,
      PLAYER_COUNTS.every((n) => Number.isInteger(r.uniform ? r.counts[n]
        : r.perKingdom[0].counts[n])),
      JSON.stringify(r.uniform ? r.counts : r.perKingdom[0].counts));
  }

  // The rulebook numbers, which is the whole point of the table.
  const curse = row("Curse");
  ok("Curse is in the table", !!curse);
  if (curse && curse.uniform) {
    eq("10 Curses at two players", curse.counts[2], 10);
    eq("20 at three", curse.counts[3], 20);
    eq("30 at four", curse.counts[4], 30);
    eq("40 at five", curse.counts[5], 40);
    eq("50 at six", curse.counts[6], 50);
  }

  const province = row("Province");
  if (province && province.uniform) {
    eq("8 Provinces at two players", province.counts[2], 8);
    eq("12 at four", province.counts[4], 12);
    eq("15 at five", province.counts[5], 15);
    eq("18 at six", province.counts[6], 18);
  }

  const estate = row("Estate");
  if (estate && estate.uniform) {
    // The Supply pile alone; the starting decks' Estates are extra.
    eq("8 Estates at two players", estate.counts[2], 8);
    eq("12 at three", estate.counts[3], 12);
    eq("12 at four", estate.counts[4], 12);
  }

  const duchy = row("Duchy");
  if (duchy && duchy.uniform) {
    eq("8 Duchies at two players", duchy.counts[2], 8);
    eq("12 at six", duchy.counts[6], 12);
  }

  const copper = row("Copper");
  if (copper && copper.uniform) {
    ok("Copper does not change with the table",
      PLAYER_COUNTS.every((n) => copper.counts[n] === copper.counts[2]),
      JSON.stringify(copper.counts));
  }
}

// Sun tokens appear exactly when a Prophecy does, and carry the right counts.
{
  let withProphecy = null;
  let without = null;
  for (let seed = 1; seed < 150 && (!withProphecy || !without); seed++) {
    const session = generateSession(db, { owned: ALL, seed, kingdoms: [{ players: 4 }] });
    const pl = buildPickList(db, session, seedBoxMap(db, ALL, "per-set"));
    if (session.kingdoms[0].prophecy) withProphecy = withProphecy || pl;
    else without = without || pl;
  }

  ok("found a kingdom with a Prophecy to check", !!withProphecy);
  ok("found one without", !!without);

  if (withProphecy) {
    const sun = withProphecy.baseCards.find((r) => r.name === "Sun tokens");
    ok("a Prophecy puts Sun tokens in the base-card table", !!sun);
    if (sun && sun.uniform) {
      eq("5 Sun tokens at two players", sun.counts[2], SUN_TOKENS[2]);
      eq("8 at three", sun.counts[3], SUN_TOKENS[3]);
      eq("10 at four", sun.counts[4], SUN_TOKENS[4]);
      eq("12 at five", sun.counts[5], SUN_TOKENS[5]);
      eq("13 at six", sun.counts[6], SUN_TOKENS[6]);
    }
    ok("Sun tokens are marked as a token, not a pile",
      !!(sun && sun.token));
  }
  if (without) {
    ok("no Prophecy means no Sun tokens row",
      !without.baseCards.some((r) => r.name === "Sun tokens"));
  }
}

// A base card that differs between tables says why, since the reason sits
// elsewhere on the page and nobody should have to go and find it.
{
  let shelterMix = null;
  let heirloomSplit = null;
  for (let seed = 1; seed <= 60 && (!shelterMix || !heirloomSplit); seed++) {
    const session = generateSession(db, {
      owned: ALL, seed, kingdoms: [{ players: 4 }, { players: 4 }],
    });
    const pl = buildPickList(db, session, seedBoxMap(db, ALL, "per-set"));
    const estate = pl.baseCards.find((r) => r.name === "Estate");
    const copper = pl.baseCards.find((r) => r.name === "Copper");
    const [a, z] = session.kingdoms;
    if (!!a.useShelters !== !!z.useShelters) shelterMix = shelterMix || estate;
    if (copper && !copper.uniform) heirloomSplit = heirloomSplit || { copper, session };
  }

  // Shelters replace starting Estates, not the pile, so the row never splits.
  ok("found one table with Shelters and one without", !!shelterMix);
  if (shelterMix) {
    ok("Shelters do not change the Estate pile", shelterMix.uniform);
    eq("12 Estates at both tables", shelterMix.counts?.[4], 12);
  }

  if (heirloomSplit) {
    const { copper, session } = heirloomSplit;
    for (const k of copper.perKingdom) {
      const game = session.kingdoms.find((g) => g.index === k.kingdom);
      if (game.heirlooms.length === 1) {
        eq(`K${k.kingdom} names its heirloom`, k.reason, game.heirlooms[0].name);
      } else if (game.heirlooms.length > 1) {
        eq(`K${k.kingdom} counts its heirlooms`, k.reason,
          `${game.heirlooms.length} Heirlooms`);
      } else {
        eq(`K${k.kingdom} has no reason to give`, k.reason, null);
      }
    }
  }

  // A row that does not split carries no reasons to explain.
  const session = generateSession(db, { owned: ALL, seed: 2, kingdoms: [{ players: 4 }] });
  const pl = buildPickList(db, session, seedBoxMap(db, ALL, "per-set"));
  ok("a single kingdom never splits a row", pl.baseCards.every((r) => r.uniform));
}

// Empty boxes are kept, so a shared pick list can say "nothing from this one".
{
  const session = generateSession(db, { owned: ALL, seed: 21, kingdoms: [{ players: 4 }] });
  const map = seedBoxMap(db, ALL, "per-set");
  const pl = buildPickList(db, session, map);
  eq("every box in the map is listed", pl.boxes.length, map.boxes.length);
  ok("and at least one of them is empty",
    pl.boxes.some((b) => !b.rows.length),
    `${pl.boxes.filter((b) => !b.rows.length).length} empty`);
  ok("the ones with rows still have them", pl.boxes.some((b) => b.rows.length));
}

// ── Ways limit ───────────────────────────────────────────────────────────────

// Menagerie alone has 20 Ways among its landscapes, so with room for three
// landscapes, two or more Ways turn up often unless the limit stops them.
{
  const MENAGERIE = [{ set: "Base", edition: 2 }, { set: "Menagerie", edition: 1 }];
  const waysIn = (g) => g.landscapes.filter((c) => c.types.includes("Way")).length;
  const most = {};
  for (const maxWays of [undefined, 0, 1, 2, 3]) {
    let top = 0;
    for (let s = 0; s < 300; s++) {
      const g = generateSession(db, {
        owned: MENAGERIE, kingdoms: [{ players: 4 }], seed: s, maxLandscapes: 3,
        ...(maxWays === undefined ? {} : { maxWays }),
      }).kingdoms[0];
      top = Math.max(top, waysIn(g));
      ok(`max ${maxWays ?? "default"} Ways`, waysIn(g) <= (maxWays ?? 1), `seed ${s} had ${waysIn(g)}`);
      ok("still no more than 3 landscapes", g.landscapes.length <= 3, `seed ${s}`);
    }
    most[maxWays ?? "default"] = top;
  }
  eq("Ways default to at most 1", most.default, 1);
  eq("0 means no Ways", most[0], 0);
  eq("the limit of 2 is reached", most[2], 2);
  ok("with a limit of 3, more than one Way turns up", most[3] >= 2, `most was ${most[3]}`);
}

// ── The "!" on Victory piles ─────────────────────────────────────────────────

for (const name of ["Distant Lands", "Gardens", "Nobles", "Harem", "Mill", "Island", "Castles"]) {
  const count = victoryPileCount(db.byName.get(name));
  ok(`${name} says how many to put out`, count?.short === "8 for 2 players · 12 for 3+", count?.short);
}
for (const name of ["Village", "Port", "Rats", "Province", "Estate", "Humble Castle"]) {
  eq(`${name} is not marked`, victoryPileCount(db.byName.get(name)), null);
}

// ── Report ───────────────────────────────────────────────────────────────────

console.log(`${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails.slice(0, 40)) console.log("  FAIL " + f);
  if (fails.length > 40) console.log(`  …and ${fails.length - 40} more`);
  process.exit(1);
}
