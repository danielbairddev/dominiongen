// Dominion setup rules engine.
//
// Pure functions over the card data. No DOM, no storage, no network.
// The pipeline follows research/01-kingdom-rules.md section 6:
//   1 draw kingdom + landscapes        6 obelisk
//   2 extra piles, prophecy, ally      7 materials
//   3 cards dealt for specific cards   8 setup instructions
//   4 non-supply piles                 9 pile sizes
//   5 basic supply + heirlooms
//
// A Board is the set of *choices*; a Game is the fully resolved setup derived
// from it. Re-rolling one pile means editing the Board and re-deriving.

export const KINGDOM_PILE_COUNT = 10;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const STARTING_COPPER = 7;
export const STARTING_ESTATES = 3;

export const SETS_WITH_SECOND_EDITION = new Set([
  "Base", "Intrigue", "Seaside", "Prosperity", "Cornucopia & Guilds", "Hinterlands",
]);

export const SET_ORDER = [
  "Base", "Intrigue", "Seaside", "Alchemy", "Prosperity", "Cornucopia & Guilds",
  "Hinterlands", "Dark Ages", "Adventures", "Empires", "Nocturne", "Renaissance",
  "Menagerie", "Allies", "Plunder", "Rising Sun", "Arcana", "Promo",
];

// Landscape types that are drawn alongside the kingdom. Ally and Prophecy are
// landscapes too but are never drawn -- they are conditional on card types.
// The symbol printed in the corner of every card of a set, plus a short code
// and colour to go with it. The icons are the real ones, from the Dominion
// Strategy Wiki -- they are black line art, so the UI inverts them for the
// dark theme. The code is the fallback when an icon will not load.
export const SET_META = {
  "Base": { code: "DOM", color: "#c08a4e", icon: "icons/base.png" },
  "Intrigue": { code: "INT", color: "#9a6fb0", icon: "icons/intrigue.png" },
  "Seaside": { code: "SEA", color: "#3f8fc4", icon: "icons/seaside.png" },
  "Alchemy": { code: "ALC", color: "#6fae5e", icon: "icons/alchemy.png" },
  "Prosperity": { code: "PRO", color: "#d4a53a", icon: "icons/prosperity.png" },
  "Cornucopia & Guilds": { code: "C&G", color: "#d6713f", icon: "icons/cornucopia-guilds.png" },
  "Hinterlands": { code: "HIN", color: "#8a9a4a", icon: "icons/hinterlands.png" },
  "Dark Ages": { code: "DA", color: "#8b8d96", icon: "icons/dark-ages.png" },
  "Adventures": { code: "ADV", color: "#4aa8a0", icon: "icons/adventures.png" },
  "Empires": { code: "EMP", color: "#c0524f", icon: "icons/empires.png" },
  "Nocturne": { code: "NOC", color: "#7a7fd0", icon: "icons/nocturne.png" },
  "Renaissance": { code: "REN", color: "#c98bb0", icon: "icons/renaissance.png" },
  "Menagerie": { code: "MEN", color: "#b9924a", icon: "icons/menagerie.png" },
  "Allies": { code: "ALY", color: "#4f9e6a", icon: "icons/allies.png" },
  "Plunder": { code: "PLU", color: "#a8713c", icon: "icons/plunder.png" },
  "Rising Sun": { code: "RS", color: "#e0803a", icon: "icons/rising-sun.png" },
  // Announced but not out: no icon file yet, so this one falls back to the
  // code, which is what the fallback is for.
  "Arcana": { code: "ARC", color: "#6d5bb5" },
  "Promo": { code: "PMO", color: "#8f8f8f", icon: "icons/promo.png" },
};

const SELECTABLE_LANDSCAPE_TYPES = new Set(["Event", "Landmark", "Project", "Way", "Trait"]);

// ── Random ───────────────────────────────────────────────────────────────────

// Deterministic PRNG so a seed reproduces a session exactly.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed() {
  return Math.floor(Math.random() * 0xffffffff) >>> 0;
}

function shuffled(items, rng) {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pick(items, rng) {
  return items.length ? items[Math.floor(rng() * items.length)] : null;
}

// ── Cost ─────────────────────────────────────────────────────────────────────

export function costString(cost) {
  if (!cost) return "";
  let s = "";
  if (cost.coins != null) s += `$${cost.coins}`;
  if (cost.potion) s += "P";
  if (cost.debt) s += `${cost.debt}D`;
  if (cost.extra) s += cost.extra;
  return s || "$0";
}

function costIsCoins(cost, ...values) {
  return !cost.potion && !cost.debt && values.includes(cost.coins);
}

export function costSortKey(cost) {
  return [cost.coins || 0, cost.potion ? 1 : 0, cost.debt || 0];
}

// ── Database ─────────────────────────────────────────────────────────────────

export function slugify(name) {
  return name.toLowerCase().replace(/'/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function buildDb(cards) {
  const db = {
    all: cards,
    byName: new Map(cards.map((c) => [c.name, c])),
    bySlug: new Map(),
    kingdom: [], landscape: [], basic: [], nonSupply: [], status: [], mixed: [],
  };
  for (const c of cards) {
    db.bySlug.set(slugify(c.name), c);
    for (const old of c.old_names || []) db.bySlug.set(slugify(old), c);
    if (c.purpose === "Kingdom Pile") db.kingdom.push(c);
    else if (c.purpose === "Landscape") db.landscape.push(c);
    else if (c.purpose === "Basic") db.basic.push(c);
    else if (c.purpose === "Non-Supply") db.nonSupply.push(c);
    else if (c.purpose === "Status") db.status.push(c);
    else if (c.purpose === "Mixed Pile Card") db.mixed.push(c);
  }
  return db;
}

const has = (card, type) => card.types.includes(type);

// `owned` is a list of {set, edition}. A set without a second edition is
// always edition 1 in the data.
export function ownsCard(owned, card) {
  return owned.some((o) => o.set === card.set && card.editions.includes(o.edition));
}

export function eligible(db, owned) {
  const kingdom = db.kingdom.filter((c) => ownsCard(owned, c));
  const landscapes = db.landscape.filter(
    (c) => ownsCard(owned, c) && c.types.some((t) => SELECTABLE_LANDSCAPE_TYPES.has(t)),
  );
  return { kingdom, landscapes };
}

// ── Mixed piles ─────────────────────────────────────────────────────────────

// A pile made of several different cards. The parent carries the group's own
// type (Clashes is a Clash, Knights is a Knight), so its members are the
// mixed-pile cards sharing that type. The Empires and Promo split piles have
// no such type -- their name is literally "A/B" -- so those split by name.
const MIXED_GROUP_TYPES = new Set([
  "Knight", "Castle", "Augur", "Clash", "Fort", "Odyssey", "Townsfolk",
  "Wizard", "Ruins", "Loot", "Boon", "Hex", "Shelter",
]);

export function pileComponents(db, card) {
  if (!card) return [];
  if (card.name.includes("/")) {
    return card.name
      .split("/")
      .map((n) => db.byName.get(n.trim()))
      .filter(Boolean);
  }
  const group = card.types.find((t) => MIXED_GROUP_TYPES.has(t));
  if (!group) return [];
  return db.mixed
    .filter((c) => c.name !== card.name && c.types.includes(group))
    .sort((a, b) => compareCost(a, b) || a.name.localeCompare(b.name));
}

// Whether the pile is shuffled rather than stacked in a fixed order, which
// changes what the breakdown should say about it.
export function pileIsShuffled(card) {
  return /[Ss]huffle/.test(card.instructions || "");
}

// ── Kingdom requirements ─────────────────────────────────────────────────────

const PLUS_ACTIONS = /\+\d+ Actions?\b/;
const PLUS_CARDS = /\+\d+ Cards?\b/;
const PLUS_BUYS = /\+\d+ Buys?\b/;
// "trash a card from your hand" counts; "trash this" (Feast), "the trash"
// (Rogue) and "they trash" (Saboteur) do not.
const TRASHING = /(?<!the )(?<![Tt]hey )\b[Tt]rash (?!this\b(?! or\b))/;

export const REQUIREMENTS = {
  "+Action": (c) => PLUS_ACTIONS.test(c.instructions),
  "+Card": (c) => PLUS_CARDS.test(c.instructions),
  "+Buy": (c) => PLUS_BUYS.test(c.instructions),
  "Attack": (c) => has(c, "Attack"),
  "Reaction": (c) => has(c, "Reaction"),
  "Trashing": (c) => TRASHING.test(c.instructions),
};

function unmetRequirements(cards, required) {
  return required.filter((r) => REQUIREMENTS[r] && !cards.some(REQUIREMENTS[r]));
}

// ── 2. Extra kingdom piles ───────────────────────────────────────────────────

const EXTRA_PILE_RULES = [
  {
    trigger: "Young Witch", mark: "Bane", inSupply: true, extraPile: true,
    requirement: "Kingdom pile costing $2-$3",
    eligible: (c) => costIsCoins(c.cost, 2, 3),
  },
  {
    trigger: "Ferryman", mark: "Ferryman", inSupply: false, extraPile: true,
    requirement: "Kingdom pile costing $3-$4",
    eligible: (c) => costIsCoins(c.cost, 3, 4),
  },
  {
    trigger: "Approaching Army", mark: "Approaching Army", inSupply: true, extraPile: true,
    requirement: "Attack kingdom pile",
    eligible: (c) => has(c, "Attack"),
  },
  {
    trigger: "Way of the Mouse", mark: "Way of the Mouse", inSupply: false, singleCard: true,
    requirement: "non-Duration Action costing $2-$3",
    eligible: (c) => costIsCoins(c.cost, 2, 3) && has(c, "Action") && !has(c, "Duration"),
  },
  {
    trigger: "Riverboat", mark: "Riverboat", inSupply: false, singleCard: true,
    requirement: "non-Duration Action costing $5",
    eligible: (c) => costIsCoins(c.cost, 5) && has(c, "Action") && !has(c, "Duration"),
  },
];

// ── 4. Non-supply piles pulled in by a trigger ───────────────────────────────

// [trigger, [card names]]. A trigger is a card name, or `type:X` for any card
// in use with that type.
const COMPANIONS = [
  // Arcana. A Learning card names its Study on the card itself, and the
  // Study comes out with it; Witch's Apprentice brings the two cards it
  // tells you to start with. Only the previewed ones are here -- the other
  // five Studies arrive with the cards that name them, once those are known.
  ["Archivist", ["Art of Memory"]],
  ["Footman", ["Hunting"]],
  ["Potter", ["Pottery"]],
  ["Witch's Apprentice", ["Herb Garden", "Witch's Tower"]],
  ["Hermit", ["Madman"]],
  ["Urchin", ["Mercenary"]],
  ["Bandit Camp", ["Spoils"]],
  ["Marauder", ["Spoils"]],
  ["Pillage", ["Spoils"]],
  ["Page", ["Treasure Hunter", "Warrior", "Hero", "Champion"]],
  ["Peasant", ["Soldier", "Fugitive", "Disciple", "Teacher"]],
  ["type:Fate", ["Boons", "Will-o'-Wisp"]],
  ["type:Doom", ["Hexes", "Deluded", "Miserable"]],
  ["Necromancer", ["Zombie Apprentice", "Zombie Mason", "Zombie Spy"]],
  ["Fool", ["Lost in the Woods"]],
  ["Vampire", ["Bat"]],
  ["Leprechaun", ["Wish"]],
  ["Secret Cave", ["Wish"]],
  ["Devil's Workshop", ["Imp"]],
  ["Tormentor", ["Imp"]],
  ["Cemetery", ["Ghost"]],
  ["Exorcist", ["Will-o'-Wisp", "Imp", "Ghost"]],
  ["Flag Bearer", ["Flag"]],
  ["Border Guard", ["Horn", "Lantern"]],
  ["Treasurer", ["Key"]],
  ["Swashbuckler", ["Treasure Chest"]],
  ["Tournament", ["Bag of Gold", "Diadem", "Followers", "Princess", "Trusty Steed"]],
  ["Joust", ["Coronet", "Courser", "Demesne", "Housecarl", "Huge Turnip", "Renown"]],
];

const GAIN_LOOT = /[gG]ain a Loot/;
const GAIN_HORSES = /[gG]ains? (?:a|that many|\d+) Horses?/;

function companionCards(db, cardsInUse) {
  const names = new Set();
  const byName = new Set(cardsInUse.map((c) => c.name));
  const types = new Set(cardsInUse.flatMap((c) => c.types));
  for (const [trigger, companions] of COMPANIONS) {
    const hit = trigger.startsWith("type:") ? types.has(trigger.slice(5)) : byName.has(trigger);
    if (hit) for (const n of companions) names.add(n);
  }
  const text = cardsInUse.map((c) => c.instructions).join("\n");
  if (GAIN_LOOT.test(text)) names.add("Loot");
  if (GAIN_HORSES.test(text)) names.add("Horse");
  // Heirlooms go into starting decks, handled separately.
  return [...names].map((n) => db.byName.get(n)).filter(Boolean);
}

// ── 5. Basic supply & heirlooms ──────────────────────────────────────────────

// The six that are in every single game, so they live on the table rather
// than being fetched. Curse, Potion, Platinum, Colony, Ruins and Shelters are
// basic cards too, but they are conditional -- those do have to be fetched.
export const ALWAYS_OUT_BASICS = ["Copper", "Silver", "Gold", "Estate", "Duchy", "Province"];
const DEFAULT_BASIC = ALWAYS_OUT_BASICS;
const GIVES_CURSE = /\bCurses?\b/;

// Whether anything on the board can hand out a Curse: a card's own text, or
// a card inside one of its mixed piles (Hexes, Wizards, Catapult/Rocks...).
export function boardGivesCurses(db, cards) {
  return cards.some((c) => c.name !== "Curse" && (GIVES_CURSE.test(c.instructions || "")
    || pileComponents(db, c).some((p) => GIVES_CURSE.test(p.instructions || ""))));
}
const HEIRLOOM = /Heirloom: (.*)$/m;
export const SHELTER_NAMES = ["Hovel", "Necropolis", "Overgrown Estate"];

function heirlooms(db, cardsInUse) {
  const out = [];
  for (const c of cardsInUse) {
    const m = c.instructions.match(HEIRLOOM);
    if (m) {
      const h = db.byName.get(m[1].trim());
      if (h) out.push({ heirloom: h, from: c.name });
    }
  }
  return out;
}

// ── 7. Materials ─────────────────────────────────────────────────────────────

const MATERIAL_RULES = [
  ["Island mat", (c) => c.name === "Island"],
  ["Pirate Ship mat", (c) => c.name === "Pirate Ship"],
  ["Native Village mat", (c) => c.name === "Native Village"],
  ["Trade Route mat", (c) => c.name === "Trade Route"],
  ["Tavern mat", (c) => has(c, "Reserve")],
  ["Coffers / Villagers mat", (c) => /\+\d+ (Coffers|Villagers?)/.test(c.instructions)],
  ["Exile mat", (c) => /Exile/.test(c.instructions)],
  ["Favors mat", (c) => has(c, "Liaison")],
  ["Victory tokens", (c) => /\+\d+ VP|Put \d+ VP/.test(c.instructions)],
  ["Coin tokens", (c) => /Coin tokens?/.test(c.instructions)],
  ["Embargo tokens", (c) => c.name === "Embargo"],
  ["Debt tokens", (c) => !!c.cost.debt || /\d+D\b/.test(c.instructions)],
  ["Wooden cubes", (c) => has(c, "Project")],
  ["Journey token", (c) => /Journey token/.test(c.instructions)],
  ["+1 Card token", (c) => /\+1 Card token/.test(c.instructions)],
  ["+1 Action token", (c) => /\+1 Action token/.test(c.instructions)],
  ["+1 Buy token", (c) => /\+1 Buy token/.test(c.instructions)],
  ["+1 Coin token", (c) => /\+\$1 token/.test(c.instructions)],
  ["-1 Card token", (c) => /-1 Card token/.test(c.instructions)],
  ["-$1 token", (c) => /-\$1 token/.test(c.instructions)],
  ["Trashing token", (c) => /Trashing token/.test(c.instructions)],
  ["Estate token", (c) => /Estate token/.test(c.instructions)],
];

function materials(cardsInUse, prophecy) {
  const out = [];
  for (const [name, test] of MATERIAL_RULES) {
    if (cardsInUse.some(test)) out.push(name);
  }
  if (prophecy) out.push("Sun tokens");
  return out;
}

export const SUN_TOKENS = { 2: 5, 3: 8, 4: 10, 5: 12, 6: 13 };

// ── 9. Pile sizes ────────────────────────────────────────────────────────────

const MIXED_PILE_SIZES = {
  "Knights": 10,
  "Catapult/Rocks": 10, "Encampment/Plunder": 10, "Gladiator/Fortune": 10,
  "Patrician/Emporium": 10, "Settlers/Bustling Village": 10, "Sauna/Avanto": 10,
  "Augurs": 16, "Clashes": 16, "Forts": 16, "Odysseys": 16, "Townsfolk": 16, "Wizards": 16,
  "Boons": 12, "Hexes": 12, "Loot": 30,
};
const PROVINCE_COUNTS = { 5: 15, 6: 18 };

export function pileSize(card, players, heirloomCount = 0) {
  if (card.name === "Shelters" || has(card, "Heirloom")) return null;
  if (card.name === "Curse" || card.name === "Ruins") return 10 * (players - 1);
  if (card.name === "Copper") return card.quantity - (STARTING_COPPER - heirloomCount) * players;
  if (card.name === "Province" && PROVINCE_COUNTS[players]) return PROVINCE_COUNTS[players];
  if (card.name === "Platinum") return 12;
  if (has(card, "Victory") && (card.purpose === "Basic" || card.purpose === "Kingdom Pile")) {
    return players === 2 ? 8 : 12;
  }
  return MIXED_PILE_SIZES[card.name] ?? card.quantity;
}

// Kingdom piles are 10 cards, but one with the Victory type -- Gardens, and
// the easily missed ones like Distant Lands, Nobles or Harem -- is 8 or 12.
// The count to put out, for a pile that needs saying; null for the rest.
export function victoryPileCount(card) {
  if (!card || card.purpose !== "Kingdom Pile" || !has(card, "Victory")) return null;
  const two = pileSize(card, 2), more = pileSize(card, 3);
  return {
    short: `${two} for 2 players · ${more} for 3+`,
    long: `Put out ${two} copies for 2 players, ${more} for 3 or more`
      + (card.name === "Castles" ? " (for 2, one of each Castle)." : ", not the usual 10."),
  };
}

// ── Setup instructions ───────────────────────────────────────────────────────

const SETUP_LINE = /Setup: ([\s\S]*)$/;
const VP_PER_PLAYER = /Put (\d+) VP here per player\./;

// `done` maps a card name to what the engine already did for its setup line.
// Printing the card's own "Add an Attack kingdom card pile to the Supply"
// reads at the table as a step still to do, so a resolved line says what was
// chosen instead.
function setupInstructions(cardsInUse, players, done = new Map()) {
  const out = [];
  for (const c of cardsInUse) {
    if (done.has(c.name)) {
      out.push({ label: c.name, text: done.get(c.name), resolved: true });
      continue;
    }
    const m = c.instructions.match(SETUP_LINE);
    if (!m) continue;
    let text = m[1].trim().replace(/\s+/g, " ");
    const vp = text.match(VP_PER_PLAYER);
    if (vp && players) {
      text += ` (${Number(vp[1]) * players} VP for ${players} players.)`;
    }
    out.push({ label: c.name, text });
  }
  return out;
}

// ── Generation ───────────────────────────────────────────────────────────────

const MAX_DRAW_ATTEMPTS = 300;

// Draw one kingdom: shuffle kingdom cards and landscapes together, turn them
// over, collect landscapes (up to maxLandscapes) and keep going until 10
// kingdom cards -- the rulebook method. Ways count toward the landscapes, and
// past maxWays a Way is passed over like a landscape past the limit.
//
// Cards named in opts.avoid -- ones a profile has already played -- go to
// the bottom: each kind is turned over fresh cards first, so a played card
// is dealt again only once every fresh one of its kind is out. Kingdom cards
// and landscapes are kept apart for this, so running out of fresh
// landscapes never pushes landscapes out of the deal.
function drawOne(pool, opts, rng) {
  let deck = shuffled([...pool.kingdom, ...pool.landscapes], rng);
  if (opts.avoid && opts.avoid.size) {
    const freshFirst = (cards) => [
      ...cards.filter((c) => !opts.avoid.has(c.name)),
      ...cards.filter((c) => opts.avoid.has(c.name)),
    ];
    const isLandscape = (c) => c.purpose === "Landscape";
    const ks = freshFirst(deck.filter((c) => !isLandscape(c)));
    const ls = freshFirst(deck.filter(isLandscape));
    deck = deck.map((c) => (isLandscape(c) ? ls : ks).shift());
  }
  const kingdom = [];
  const landscapes = [];
  const maxWays = opts.maxWays ?? DEFAULT_OPTIONS.maxWays;
  let ways = 0;
  for (const card of deck) {
    if (kingdom.length === KINGDOM_PILE_COUNT) break;
    if (card.purpose === "Landscape") {
      if (landscapes.length >= opts.maxLandscapes) continue;
      if (has(card, "Way")) {
        if (ways >= maxWays) continue;
        ways++;
      }
      landscapes.push(card);
    } else {
      kingdom.push(card);
    }
  }
  return { kingdom, landscapes };
}

function drawKingdom(pool, opts, rng) {
  if (pool.kingdom.length < KINGDOM_PILE_COUNT) {
    throw new Error(
      `Only ${pool.kingdom.length} kingdom piles available; need ${KINGDOM_PILE_COUNT}. ` +
      `Pick more expansions, or generate fewer kingdoms at once.`,
    );
  }
  let last = null;
  for (let i = 0; i < MAX_DRAW_ATTEMPTS; i++) {
    const draw = drawOne(pool, opts, rng);
    last = draw;
    if (unmetRequirements(draw.kingdom, opts.required).length === 0) return draw;
  }
  // Could not satisfy the requirements; return the last draw and let the
  // caller warn, rather than failing outright.
  last.unmet = unmetRequirements(last.kingdom, opts.required);
  return last;
}

// Resolve steps 2-9 for one kingdom.
function resolveKingdom(db, owned, board, players, opts, rng, claimed) {
  const warnings = [];
  const kingdomPiles = board.kingdom.map((card) => ({ card, marks: [] }));
  const landscapes = board.landscapes.slice();
  const inKingdom = new Set(board.kingdom.map((c) => c.name));

  // Cards that may be drawn for an extra pile: owned, not in this kingdom,
  // and -- for simultaneous play -- not claimed by another kingdom.
  const availableFor = (test) =>
    db.kingdom.filter(
      (c) => ownsCard(owned, c) && !inKingdom.has(c.name) && !claimed.has(c.name) && test(c),
    );

  const pileByName = (name) => kingdomPiles.find((p) => p.card.name === name);

  // ── 2. Ally, Prophecy and extra kingdom piles ──
  //
  // These depend on each other, so they are resolved to a fixed point rather
  // than in one pass: a Bane can itself be a Liaison or an Omen (which then
  // calls for an Ally or a Prophecy), and the Approaching Army Prophecy adds
  // a further pile, which can in turn be a Liaison.
  let ally = board.ally || null;
  let prophecy = board.prophecy || null;
  let triedAlly = false;
  let triedProphecy = false;
  const extraPiles = [];
  const setAside = [];
  const resolvedTriggers = new Set();

  for (let pass = 0; pass < EXTRA_PILE_RULES.length + 2; pass++) {
    let changed = false;

    // Cards that are actually in the Supply this game: the 10, plus any extra
    // pile that joined it. Set-aside cards are not in the Supply.
    const supplyCards = [
      ...board.kingdom,
      ...extraPiles.filter((e) => e.inSupply).map((e) => e.card),
    ];

    if (!ally && !triedAlly && supplyCards.some((c) => has(c, "Liaison"))) {
      triedAlly = true;
      const allies = db.landscape.filter((c) => has(c, "Ally") && ownsCard(owned, c));
      ally = pick(allies, rng);
      if (!ally) warnings.push("A Liaison is in the Supply but you own no Ally cards (Allies).");
      else changed = true;
    }
    if (!prophecy && !triedProphecy && supplyCards.some((c) => has(c, "Omen"))) {
      triedProphecy = true;
      const prophecies = db.landscape.filter((c) => has(c, "Prophecy") && ownsCard(owned, c));
      prophecy = pick(prophecies, rng);
      if (!prophecy) warnings.push("An Omen is in the Supply but you own no Prophecy cards (Rising Sun).");
      else changed = true;
    }

    const triggerNames = new Set([
      ...supplyCards.map((c) => c.name),
      ...setAside.map((e) => e.card.name),
      ...landscapes.map((c) => c.name),
      ...(prophecy ? [prophecy.name] : []),
      ...(ally ? [ally.name] : []),
    ]);

    for (const rule of EXTRA_PILE_RULES) {
      if (resolvedTriggers.has(rule.trigger) || !triggerNames.has(rule.trigger)) continue;
      resolvedTriggers.add(rule.trigger);
      const given = board.extraPiles && board.extraPiles[rule.mark];
      const card = given || pick(availableFor(rule.eligible), rng);
      if (!card) {
        warnings.push(`${rule.trigger} needs an unused ${rule.requirement}, and none is available.`);
        continue;
      }
      claimed.add(card.name);
      const entry = { card, mark: rule.mark, inSupply: !!rule.inSupply, trigger: rule.trigger };
      if (rule.singleCard) entry.singleCard = true;
      (rule.singleCard ? setAside : extraPiles).push(entry);
      changed = true;
    }

    if (!changed) break;
  }

  // All kingdom piles including extras that joined the Supply.
  const supplyKingdom = [
    ...kingdomPiles,
    ...extraPiles.filter((e) => e.inSupply).map((e) => ({ card: e.card, marks: [e.mark] })),
  ];

  // ── 2c. Traits attach to a random Action or Treasure kingdom pile ──
  const traitAssignments = [];
  const traitable = supplyKingdom.filter(
    (p) => has(p.card, "Action") || has(p.card, "Treasure"),
  );
  const takenByTrait = new Set();
  for (const trait of landscapes.filter((c) => has(c, "Trait"))) {
    const given = board.traits && board.traits[trait.name];
    const options = traitable.filter((p) => !takenByTrait.has(p.card.name));
    const target = (given && supplyKingdom.find((p) => p.card.name === given)) || pick(options, rng);
    if (!target) {
      warnings.push(`${trait.name} (Trait) needs an Action or Treasure pile, and none is free.`);
      continue;
    }
    takenByTrait.add(target.card.name);
    target.marks.push(`${trait.name} (Trait)`);
    traitAssignments.push({ trait: trait.name, pile: target.card.name });
  }

  // ── 3. Druid boons ──
  let druidBoons = [];
  if (inKingdom.has("Druid")) {
    const boons = db.all.filter((c) => has(c, "Boon") && c.name !== "Boons");
    druidBoons = (board.druidBoons && board.druidBoons.length)
      ? board.druidBoons
      : shuffled(boons, rng).slice(0, 3);
  }

  // ── 6. Obelisk names a random Action supply pile ──
  let obelisk = null;
  if (landscapes.some((c) => c.name === "Obelisk")) {
    const actions = supplyKingdom.filter((p) => has(p.card, "Action"));
    const given = board.obelisk && supplyKingdom.find((p) => p.card.name === board.obelisk);
    const target = given || pick(actions, rng);
    if (target) {
      target.marks.push("Obelisk");
      obelisk = target.card.name;
    }
  }

  // ── Black Market deck ──
  let blackMarket = [];
  if (inKingdom.has("Black Market")) {
    const unused = db.kingdom.filter(
      (c) => ownsCard(owned, c) && !inKingdom.has(c.name) && !claimed.has(c.name),
    );
    blackMarket = shuffled(unused, rng).slice(0, opts.blackMarketSize);
    for (const c of blackMarket) claimed.add(c.name);
  }

  // ── Colony / Shelters determination ──
  // "choose a random Kingdom card being used, and if it is from Prosperity,
  // use Platinum and Colony" -- landscapes are skipped for this draw. Each
  // question gets its own randomizer: the first card turned decides
  // Shelters, a different second card decides Colony. Sharing one card
  // would tie them, so a Dark Ages hit could never also be a Prosperity one.
  const [sheltersPile, colonyPile] = shuffled(board.kingdom, rng);
  const ownsProsperity = owned.some((o) => o.set === "Prosperity");
  const ownsDarkAges = owned.some((o) => o.set === "Dark Ages");
  const darkAgesPiles = board.kingdom.filter((c) => c.set === "Dark Ages").length;
  const useShelters = board.useShelters != null
    ? board.useShelters
    // all-Dark Ages kingdoms always use Shelters; otherwise proportional.
    : ownsDarkAges && (darkAgesPiles === KINGDOM_PILE_COUNT
      || sheltersPile?.set === "Dark Ages");
  const useColony = board.useColony != null
    ? board.useColony
    : ownsProsperity && (colonyPile ?? sheltersPile)?.set === "Prosperity";

  // ── 4. Non-supply piles ──
  const allKingdomCards = supplyKingdom.map((p) => p.card)
    .concat(setAside.map((e) => e.card));
  const cardsInUse = [
    ...allKingdomCards, ...landscapes,
    ...(ally ? [ally] : []), ...(prophecy ? [prophecy] : []),
  ];
  const nonSupply = companionCards(db, cardsInUse);

  // ── 5. Basic supply & heirlooms ──
  const heirloomList = heirlooms(db, cardsInUse);
  const basicNames = DEFAULT_BASIC.slice();
  if (boardGivesCurses(db, [...cardsInUse, ...nonSupply, ...blackMarket,
    ...heirloomList.map((h) => h.heirloom)])) basicNames.push("Curse");
  if (cardsInUse.some((c) => c.cost.potion)) basicNames.push("Potion");
  if (useColony) basicNames.push("Platinum", "Colony");
  if (cardsInUse.some((c) => has(c, "Looter"))) basicNames.push("Ruins");
  if (useShelters) basicNames.push("Shelters");
  const basicPiles = basicNames
    .map((n) => db.byName.get(n))
    .filter(Boolean)
    .map((card) => ({ card, size: pileSize(card, players, heirloomList.length) }));

  // ── 9. Pile sizes ──
  for (const p of supplyKingdom) p.size = pileSize(p.card, players);
  for (const e of extraPiles) {
    if (!e.inSupply) e.size = pileSize(e.card, players);
  }

  // ── 7 & 8 ──
  const mats = materials(cardsInUse.concat(nonSupply), prophecy);
  const done = new Map();
  for (const e of extraPiles) {
    done.set(e.trigger, e.inSupply
      ? `${e.card.name} is added to the Supply as an extra pile${e.mark === "Bane" ? "; its cards are Banes" : ""}.`
      : `Set out the ${e.card.name} pile beside the Supply (not in it); `
        + `gain one when you gain a ${e.trigger}.`);
  }
  // A split pile such as Patrician/Emporium sets aside its top card.
  for (const e of setAside) done.set(e.trigger, `Set aside one ${e.card.name.split("/")[0]}.`);
  if (obelisk) done.set("Obelisk", `${obelisk} is the Obelisk pile.`);
  // A Trait has no Setup line of its own (bar Inherited), but it still has
  // to be put on a pile, so it gets one.
  for (const a of traitAssignments) {
    const trait = landscapes.find((c) => c.name === a.trait);
    const own = trait && trait.instructions.match(SETUP_LINE);
    done.set(a.trait, `Put it on the ${a.pile} pile.`
      + (own ? ` ${own[1].trim().replace(/\s+/g, " ")}` : ""));
  }
  // Landmarks and the like that act on particular piles: name them.
  const supplyPiles = [...supplyKingdom.map((p) => p.card), ...basicPiles.map((p) => p.card)];
  const pileList = (cards) => cards.map((c) => c.name).join(", ");
  if (landscapes.some((c) => c.name === "Defiled Shrine")) {
    const piles = supplyPiles.filter((c) => has(c, "Action") && !has(c, "Gathering"));
    if (piles.length) done.set("Defiled Shrine", `Put 2 VP on each of: ${pileList(piles)}.`);
  }
  if (allKingdomCards.some((c) => c.name === "Trade Route")) {
    const piles = supplyPiles.filter((c) => has(c, "Victory"));
    if (piles.length) {
      done.set("Trade Route", `Put a Coin token on each of: ${pileList(piles)}; `
        + "move it to the Trade Route mat when a card is gained from that pile.");
    }
  }
  if (druidBoons.length) {
    done.set("Druid", `Set aside ${druidBoons.map((b) => b.name).join(", ")} face up.`);
  }
  if (blackMarket.length) {
    done.set("Black Market", `Make the Black Market deck from these ${blackMarket.length} cards: `
      + `${blackMarket.map((c) => c.name).join(", ")}.`);
  }
  const setup = setupInstructions(cardsInUse, players, done);

  const startingDeck = useShelters
    ? `${STARTING_COPPER - heirloomList.length} Copper + ${SHELTER_NAMES.join(", ")}`
    : `${STARTING_COPPER - heirloomList.length} Copper + ${STARTING_ESTATES} Estate`;

  return {
    players,
    kingdomPiles: supplyKingdom.sort(bySortOrder(opts.sortOrder)),
    landscapes,
    ally, prophecy, druidBoons, obelisk, traitAssignments,
    extraPiles, setAside, nonSupply, basicPiles,
    heirlooms: heirloomList,
    useColony, useShelters,
    blackMarket,
    materials: mats,
    setup,
    startingDeck,
    sunTokens: prophecy ? SUN_TOKENS[players] : null,
    sets: [...new Set(cardsInUse.map((c) => c.set))].sort(
      (a, b) => SET_ORDER.indexOf(a) - SET_ORDER.indexOf(b),
    ),
    warnings,
    board: {
      kingdom: board.kingdom.map((c) => c.name),
      landscapes: landscapes.map((c) => c.name),
      useColony, useShelters,
    },
  };
}

function bySortOrder(order) {
  if (order === "name") return (a, b) => a.card.name.localeCompare(b.card.name);
  if (order === "set") {
    return (a, b) =>
      SET_ORDER.indexOf(a.card.set) - SET_ORDER.indexOf(b.card.set) ||
      compareCost(a.card, b.card) || a.card.name.localeCompare(b.card.name);
  }
  return (a, b) => compareCost(a.card, b.card) || a.card.name.localeCompare(b.card.name);
}

function compareCost(a, b) {
  const [ac, ap, ad] = costSortKey(a.cost);
  const [bc, bp, bd] = costSortKey(b.cost);
  return ac - bc || ap - bp || ad - bd;
}

export const DEFAULT_OPTIONS = {
  owned: [],
  kingdoms: [{ players: 4 }],
  // No pile may appear in two kingdoms. On by default: two tables playing at
  // once physically cannot share a pile, and even played one after another,
  // unique kingdoms give a more varied evening. Turn it off to let piles
  // repeat across a batch.
  uniquePiles: true,
  maxLandscapes: 2,
  // Ways (Menagerie) among those landscapes. Two Ways on one table is a lot
  // to keep in mind, so one by default.
  maxWays: 1,
  required: [],
  bans: [],
  // Cards to deal only once every other card of their kind is out.
  avoid: [],
  sortOrder: "cost",
  blackMarketSize: 15,
  seed: null,
};

export function generateSession(db, options = {}) {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  opts.avoid = new Set(options.avoid || []);
  const seed = opts.seed == null ? randomSeed() : opts.seed;
  const rng = makeRng(seed);
  const banned = new Set(opts.bans);

  const pool = eligible(db, opts.owned);
  pool.kingdom = pool.kingdom.filter((c) => !banned.has(c.name));
  pool.landscapes = pool.landscapes.filter((c) => !banned.has(c.name));

  const unique = opts.uniquePiles !== false;
  const claimed = new Set();
  const kingdoms = [];
  const warnings = [];

  // Cards pinned by a caller-supplied board are claimed up front, so an
  // unpinned kingdom in the same session can never draw them -- whatever
  // order the kingdoms are resolved in.
  for (const spec of opts.kingdoms) {
    const b = spec.board;
    if (!b) continue;
    for (const c of b.landscapes || []) claimed.add(c.name);
    if (unique) for (const c of b.kingdom || []) claimed.add(c.name);
  }

  for (let i = 0; i < opts.kingdoms.length; i++) {
    const spec = opts.kingdoms[i];
    const players = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, spec.players || 4));

    // With unique piles on, each kingdom draws from what is left.
    const available = unique
      ? {
          kingdom: pool.kingdom.filter((c) => !claimed.has(c.name)),
          landscapes: pool.landscapes.filter((c) => !claimed.has(c.name)),
        }
      : pool;

    // A kingdom whose cards the caller pinned is not drawn again -- that is
    // how re-rolling a single pile leaves the rest of the session alone.
    const pinned = spec.board && spec.board.kingdom && spec.board.kingdom.length;
    let draw;
    if (pinned) {
      draw = { kingdom: spec.board.kingdom, landscapes: spec.board.landscapes || [] };
    } else {
      draw = drawKingdom(available, opts, rng);
      if (draw.unmet && draw.unmet.length) {
        warnings.push(
          `Kingdom ${i + 1}: could not satisfy ${draw.unmet.join(", ")} after ${MAX_DRAW_ATTEMPTS} attempts.`,
        );
      }
      // Landscapes are single cards, so they are never shared, whatever the mode.
      for (const c of draw.landscapes) claimed.add(c.name);
      if (unique) for (const c of draw.kingdom) claimed.add(c.name);
    }

    const board = { ...(spec.board || {}), kingdom: draw.kingdom, landscapes: draw.landscapes };
    const game = resolveKingdom(db, opts.owned, board, players, opts, rng, claimed);
    game.index = i + 1;
    kingdoms.push(game);
    warnings.push(...game.warnings.map((w) => `Kingdom ${i + 1}: ${w}`));
  }

  return { seed, uniquePiles: unique, kingdoms, warnings };
}

// Everything that was chosen for one kingdom, by name. Feeding this back in
// reproduces the kingdom exactly -- not just the ten piles, but the Bane, the
// Ally, which pile a Trait landed on, Colony and Shelters. A seed alone would
// not, because it only reproduces the draw for the same collection.
export function boardOf(k) {
  const extraPiles = {};
  for (const e of [...k.extraPiles, ...k.setAside]) extraPiles[e.mark] = e.card.name;
  const traits = {};
  for (const a of k.traitAssignments) traits[a.trait] = a.pile;
  return {
    kingdom: k.board.kingdom.slice(),
    landscapes: k.board.landscapes.slice(),
    ally: k.ally ? k.ally.name : null,
    prophecy: k.prophecy ? k.prophecy.name : null,
    extraPiles,
    traits,
    obelisk: k.obelisk || null,
    druidBoons: k.druidBoons.map((c) => c.name),
    useColony: k.useColony,
    useShelters: k.useShelters,
  };
}
