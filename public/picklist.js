// Box map and pick list.
//
// A box map is the user's own storage: an ordered list of boxes, each an
// ordered list of slots. The pick list walks that order once and says, for
// every pile to pull, which kingdom(s) it goes to -- so you make one pass
// through the boxes instead of one pass per kingdom.

import {
  SET_ORDER, STARTING_COPPER, ALWAYS_OUT_BASICS,
  pileSize, victoryPileCount, SUN_TOKENS,
} from "./engine.js";

// Purposes that correspond to something you physically pick up. Mixed-pile
// cards (the individual Knights, Augurs, split-pile halves) live inside their
// parent pile, so they are not slots of their own.
const GRABBABLE = new Set(["Kingdom Pile", "Landscape", "Basic", "Non-Supply", "Status"]);

// A Dominion tray is two long lanes of upright piles running front to back, so
// a top-down view defaults to two columns filled down one lane then the other.
// Both are per-box settings, because storage is nobody's business but yours.
export const DEFAULT_GEOMETRY = { columns: 2, fill: "column" };

// Trays whose shape has actually been seen, rather than assumed. `rows` is
// how many slots the first lane holds before the next one starts; leaving it
// out means the lanes are split evenly.
//
// Everything here came from a photograph of a real tray. All six are two
// lanes, so two is a well-supported default rather than an assumption; what
// varies is where the first lane ends, which is why each was measured. Boxes
// nobody has photographed split evenly and say so in the UI -- a guess that
// announces itself beats a guess that looks authoritative.
// Estimating an unphotographed tray. Every tray seen is two lanes, and the
// standard-size boxes fill the first to about 17 before starting the second;
// the oversized ones (Plunder) split evenly. Checked against all six measured
// trays, this is exact on four and one position out on the other two -- good
// enough to be worth drawing, which an even split (out by up to three) is not.
export const ESTIMATED_LANE = 17;
const OVERSIZED_BOX = 34;

export function estimateRows(total) {
  // A small box still has two lanes, just shorter ones -- filling the first
  // to 17 would leave the second empty, which no tray looks like.
  if (total <= ESTIMATED_LANE) return Math.ceil(total / 2);
  if (total > OVERSIZED_BOX) return Math.ceil(total / 2);
  return ESTIMATED_LANE;
}

export const KNOWN_TRAYS = {
  "Base/2": { columns: 2, rows: 18 },
  "Seaside/2": { columns: 2, rows: 17 },
  "Renaissance": { columns: 2, rows: 18 },
  "Rising Sun": { columns: 2, rows: 16 },
  "Menagerie": { columns: 2, rows: 16 },
  "Plunder": { columns: 2, rows: 20 },
  "Empires": { columns: 2, rows: 17 },
  "Hinterlands/2": { columns: 2, rows: 17 },
  "Allies": { columns: 2, rows: 17 },
  "Dark Ages": { columns: 2, rows: 20 },
  "Adventures": { columns: 2, rows: 18 },
};

function knownTray(set, owned) {
  for (const o of owned) {
    if (o.set !== set) continue;
    const hit = KNOWN_TRAYS[`${set}/${o.edition}`];
    if (hit) return hit;
  }
  return KNOWN_TRAYS[set] || null;
}

// Bumped whenever the slot vocabulary changes, so a stored box map built
// against the old rules is re-seeded instead of silently failing to match.
// 2: landscapes collapsed into one stack per type per set.
// 3: the Base box follows the real inlay order rather than plain A-Z.
// 4: one ordering rule applies to every box.
// 5: lane capacity of 17, measured off real trays.
// 6: Artifacts live on their owner's slot, as the tray prints them.
// 7: per-box tray shapes; Plunder has three lanes.
// 8: Menagerie measured.
// 9: a measured slot sequence wins over the sorting rule.
// 10: Plunder measured at two lanes, not three.
// 11: measured slot sequences for Plunder, Menagerie and Rising Sun.
// 12: Seaside and Renaissance sequences, with their randomizer compartments.
// 13: estimated lane splits and randomizer compartments everywhere.
// 14: the estimated randomizer sits inside lane two, not at its foot.
// 15: Intrigue 1E and Prosperity 1E measured.
// 16: estimated boxes put each landscape stack at the foot of a lane.
// 17: Empires measured.
// 18: Hinterlands 2E measured.
// 19: Allies measured.
// 20: Base 2E confirmed by photo; its last two compartment walls drawn.
// 21: Renaissance re-measured; its token, cube and blank compartments drawn.
// 22: Farm goes by its first-edition name, Harem.
// 23: Dark Ages measured; Madman and Mercenary share Hermit's and Urchin's slots.
// 24: Adventures measured; each Traveller line's upgrades share one bin.
// 25: Adventures lanes level: lane 2's two empty spaces drawn.
// 26: Arcana added, partly revealed: its unpreviewed piles drawn as blanks.
// 27: a box padded out to an announced size says so.
export const BOX_MAP_VERSION = 27;

// Landscapes are not stored one slot per card -- an expansion's 20 Ways live in
// the box as a single stack. So a landscape's slot is its type's pile, and the
// slot says which card to pull out of it.
export const LANDSCAPE_GROUPS = {
  Event: "Events",
  Landmark: "Landmarks",
  Project: "Projects",
  Way: "Ways",
  Trait: "Traits",
  Ally: "Allies",
  Prophecy: "Prophecies",
};

// Layouts read off the official Organizing Inlay artwork in the rulebooks, so
// the default box matches the tray the cards actually ship in. See
// research/06-box-layouts.md. Anything owned but not listed is appended
// alphabetically, and the user can rearrange it all anyway.
// Names one of a tray's unlabelled compartments. Spelt out rather than built
// from BLANK_PREFIX because the layouts below are built before that constant
// exists; a function declaration is hoisted, a const is not.
function blank(set, n) {
  return `\u00b7 \u00b7 ${n} (${set})`;
}

// Sets that are announced and partly previewed, but not published. The totals
// are the publisher's own, off the box's contents list; the named cards are
// whatever has been revealed so far. The app draws the difference as empty
// compartments, so the box is the size it is really going to be and you can
// watch it fill in as previews land.
//
// This is deliberately not in KNOWN_LAYOUTS or KNOWN_TRAYS. Those two say a
// tray has been photographed, and no Arcana tray has -- the box does not
// exist yet. Unmeasured (we do not know the tray's shape) and unrevealed (we
// do not know what goes in a slot) are different kinds of not knowing, and
// mixing them would quietly turn a guess into a measurement.
export const UNREVEALED = {
  // Arcana, the 17th expansion, previews running from 21 December 2026.
  // 500 cards: 37 kingdom piles, 8 Studies, "11+" Projects, and six each of
  // Herb Garden and Witch's Tower.
  //
  // Only the kingdom piles are counted here, because only they take a slot of
  // their own. A Study rides with the Learning card that names it, the way an
  // Artifact rides with its card above, so the five Studies nobody has seen
  // will arrive inside kingdom slots that are already drawn blank. The
  // Projects share the one stack every landscape type gets, and "11+" is not
  // a number to cut compartments from anyway.
  "Arcana": {
    counts: { "Kingdom Pile": 37 },
    source: "wiki.dominionstrategy.com/index.php/Arcana, read 22 December 2026",
  },
};

export const KNOWN_LAYOUTS = {
  // Intrigue 1st edition, from a photograph. Its Victory kingdom piles --
  // Great Hall, Nobles, Duke and Harem (the app keeps its first-edition name
  // rather than the later Farm) -- are parked with the base Victory cards
  // rather than left in the alphabetical run, exactly as Gardens is in the
  // Dominion tray.
  "Intrigue/1": {
    columns: 2,
    fill: "column",
    rows: 16,
    // The tray also has slots for Copper, Silver, Curse and the Victory base
    // cards, but those belong to the Base set here and so live in that box.
    rowsNote: "16 kingdom piles; the tray's own base-card slots are not modelled",
    order: [
      "Baron", "Bridge", "Conspirator", "Coppersmith", "Courtyard",
      "Ironworks", "Masquerade", "Mining Village", "Minion", "Pawn",
      "Saboteur", "Scout", "Secret Chamber", "Shanty Town", "Steward",
      "Swindler",
      "Torturer", "Trading Post", "Tribute", "Upgrade", "Wishing Well",
      "Great Hall", "Nobles", "\u00b7 Randomizers (Intrigue)", "Harem", "Duke",
    ],
    gaps: ["Masquerade", "Saboteur", "Great Hall", "Harem"],
  },

  // Prosperity 1st edition, from a photograph. Strictly alphabetical; it has
  // no Victory kingdom piles to park.
  "Prosperity/1": {
    columns: 2,
    fill: "column",
    rows: 16,
    // Platinum and Colony are Prosperity's own base cards so they are here;
    // Copper, Silver, Curse and the rest belong to the Base box.
    order: [
      "Bank", "Bishop", "City", "Contraband", "Counting House", "Expand",
      "Forge", "Goons", "Grand Market", "Hoard", "King's Court",
      "Loan", "Mint", "Monument", "Mountebank", "Peddler",
      "Quarry", "Rabble", "Royal Seal", "Talisman", "Trade Route", "Vault",
      "Venture", "Watchtower", "\u00b7 Randomizers (Prosperity)",
      "Worker's Village", "Platinum", "Colony",
    ],
    gaps: ["Forge", "King's Court", "Venture", "Worker's Village", "Platinum"],
  },

  // Seaside 2E, from a photograph. The randomizer compartment sits between
  // Warehouse and Wharf.
  "Seaside/2": {
    columns: 2,
    fill: "column",
    rows: 17,
    order: [
      "Astrolabe", "Bazaar", "Blockade", "Caravan", "Corsair", "Cutpurse",
      "Fishing Village", "Haven", "Island", "Lighthouse", "Lookout",
      "Merchant Ship", "Monkey", "Native Village", "Outpost", "Pirate",
      "Sailor",
      "Salvager", "Sea Chart", "Sea Witch", "Smugglers", "Tactician",
      "Tide Pools", "Treasure Map", "Treasury", "Warehouse",
      "\u00b7 Randomizers (Seaside)", "Wharf",
    ],
    gaps: [
      "Fishing Village", "Lookout",
      "Treasury", "\u00b7 Randomizers (Seaside)", "Wharf",
    ],
  },

  // Renaissance, re-measured from a photograph (research/trays/renaissance.jpg).
  // Two lanes of 18, and this is the first tray measured with its
  // non-card compartments in place, which is what finally makes the drawing
  // line up: the earlier pass listed only the 25 piles, the randomizers and
  // the Projects stack, so lane two ran out after eleven cells and Projects
  // floated in the middle of a lane the tray ends at the bottom.
  //
  // The four compartment walls run straight across both lanes, at the same
  // four rows -- 6|7, 7|8, 11|12 and 17|18 -- so the tray is five bands:
  // six piles, a row of tokens, four more piles, six more piles, and a
  // closing row holding the cubes and the Projects.
  //
  // Lane two is one label short of lane one: row 11, below the randomizers,
  // is an empty compartment, and rows 13-17 are blank scrolls the inlay
  // prints with a coin ornament and no name at all. Those are left blank
  // here too rather than guessed at.
  "Renaissance": {
    columns: 2,
    fill: "column",
    rows: 18,
    order: [
      "Acting Troupe", "Border Guard", "Cargo Ship", "Ducat", "Experiment",
      "Flag Bearer",
      "\u00b7 Coin tokens (Renaissance)",
      "Hideout", "Improve", "Inventor", "Lackeys",
      "Mountain Village", "Old Witch", "Patron", "Priest", "Recruiter",
      "Research",
      "\u00b7 Wooden cubes (Renaissance)",

      "Scepter", "Scholar", "Sculptor", "Seer", "Silk Merchant", "Spices",
      "\u00b7 Villager tokens (Renaissance)",
      "Swashbuckler", "Treasurer", "\u00b7 Randomizers (Renaissance)",
      blank("Renaissance", 1),
      "Villain",
      blank("Renaissance", 2), blank("Renaissance", 3),
      blank("Renaissance", 4), blank("Renaissance", 5),
      blank("Renaissance", 6),
      "Projects (Renaissance)",
    ],
    gaps: [
      "\u00b7 Coin tokens (Renaissance)", "Hideout", "Mountain Village",
      "\u00b7 Wooden cubes (Renaissance)",
      "\u00b7 Villager tokens (Renaissance)", "Swashbuckler", "Villain",
      "Projects (Renaissance)",
    ],
    // The tokens' own compartment is real and measured; its name is not
    // printed. The inlay leaves that scroll blank and only tints it purple,
    // which is Renaissance's colour for Villagers -- read off the artwork,
    // not off a word, so it is flagged as a guess.
    estimatedSlots: ["\u00b7 Villager tokens (Renaissance)"],
  },

  // Plunder, from a photograph. The Loot pile and the Traits stack sit in the
  // middle of the first lane, and the Events stack in the middle of the
  // second -- not after the kingdom cards, which is where a plain sort puts
  // them.
  "Plunder": {
    columns: 2,
    fill: "column",
    rows: 22,
    order: [
      "Abundance", "Buried Treasure", "Cabin Boy", "Cage", "Crew", "Crucible",
      "Cutthroat", "Enlarge", "Figurine", "First Mate", "Flagship",
      "Fortune Hunter", "Loot", "Traits (Plunder)", "Frigate", "Gondola",
      "Grotto", "Harbor Village", "Jewelled Egg", "King's Cache",
      "Landing Party", "Longship",
      "Mapmaker", "Maroon", "Mining Road", "Pendant", "Pickaxe", "Pilgrim",
      "Quartermaster", "Rope", "Sack of Loot", "Search", "Secluded Shrine",
      "Shaman", "\u00b7 Randomizers (Plunder)", "Events (Plunder)", "Silver Mine", "Siren",
      "Stowaway", "Swamp Shacks", "Taskmaster", "Tools", "Trickster",
      "Wealthy Village",
    ],
    gaps: [
      "Cabin Boy", "Cutthroat", "Flagship", "Loot", "Traits (Plunder)",
      "Frigate", "Grotto", "Jewelled Egg", "Landing Party",
      "Mining Road", "Quartermaster", "Secluded Shrine", "\u00b7 Randomizers (Plunder)",
      "Events (Plunder)", "Silver Mine", "Stowaway", "Taskmaster", "Trickster",
    ],
  },

  // Menagerie, from a photograph. Horse takes its own compartment part-way
  // down the second lane, and the Events and Ways stacks sit at the foot of
  // one lane each.
  "Menagerie": {
    columns: 2,
    fill: "column",
    rows: 17,
    order: [
      "Animal Fair", "Barge", "Black Cat", "Bounty Hunter", "Camel Train",
      "Cardinal", "Cavalry", "Coven", "Destrier", "Displace", "Falconer",
      "Fisherman", "Gatekeeper", "Goatherd", "Groom", "Hostelry",
      "Events (Menagerie)",
      "Hunting Lodge", "Kiln", "Livery", "Mastermind", "Paddock", "Sanctuary",
      "Horse", "Scrap", "Sheepdog", "\u00b7 Randomizers (Menagerie)", "Sleigh",
      "Snowy Village", "Stockpile", "Supplies", "Village Green", "Wayfarer",
      "Ways (Menagerie)",
    ],
    gaps: [
      "Cavalry", "Falconer", "Events (Menagerie)",
      "Horse", "Scrap", "Sleigh", "Ways (Menagerie)",
    ],
  },

  // Rising Sun, from a photograph cropped at the top. The Prophecies stack
  // ends the first lane and the Events stack the second.
  "Rising Sun": {
    columns: 2,
    fill: "column",
    rows: 17,
    order: [
      "Alley", "Aristocrat", "Artist", "Change", "Craftsman", "Daimyo",
      "Fishmonger", "Gold Mine", "Imperial Envoy", "Kitsune", "Litter",
      "Mountain Shrine", "Ninja", "Poet", "Rice", "Rice Broker",
      "Prophecies (Rising Sun)",
      "River Shrine", "Riverboat", "Ronin", "Root Cellar", "Rustic Village",
      "Samurai", "Snake Witch", "Tanuki", "\u00b7 Randomizers (Rising Sun)", "Tea House",
      "Events (Rising Sun)",
    ],
    gaps: [
      "Fishmonger", "Litter", "Prophecies (Rising Sun)",
      "Snake Witch", "\u00b7 Randomizers (Rising Sun)", "Tea House", "Events (Rising Sun)",
    ],
  },

  // Allies, from a photograph (research/trays/allies.jpg). Two lanes of 17
  // and 16, all 31 piles alphabetical down the first then the second.
  //
  // The Allies stack ends the FIRST lane, not the second. That is the one
  // thing the estimate got wrong here, and it is worth keeping in view: a
  // box with a single landscape stack now has Renaissance putting it at the
  // foot of lane two and Allies at the foot of lane one, so which lane gets
  // it is a coin flip the evidence cannot call. The stack is at a lane's
  // foot either way, which is the part the rule does get right.
  "Allies": {
    columns: 2,
    fill: "column",
    rows: 17,
    order: [
      "Augurs", "Barbarian", "Bauble", "Broker", "Capital City", "Carpenter",
      "Clashes", "Contract", "Courier", "Emissary",
      "Forts", "Galleria", "Guildmaster", "Highwayman", "Hunter", "Importer",
      "Allies (Allies)",
      "Innkeeper", "Marquis", "Merchant Camp", "Modify", "Odysseys",
      "Royal Galley", "Sentinel",
      "Skirmisher", "Specialist", "\u00b7 Randomizers (Allies)",
      "Swap", "Sycophant", "Town", "Townsfolk", "Underling", "Wizards",
    ],
    gaps: [
      "Clashes", "Forts", "Allies (Allies)",
      "Skirmisher", "Swap",
    ],
  },

  // Hinterlands 2nd edition, from a photograph
  // (research/trays/hinterlands-2e.jpg). Two lanes of 17 and 10, strictly
  // alphabetical all the way down -- no pile leaves the run, and the box has
  // no landscapes to stack. The estimate already had all 26 piles in the
  // right lane in the right order; the only thing the photo moved was the
  // randomizer compartment, two slots lower than the derived position.
  //
  // The tray prints blank banners either side of the named slots, and a
  // coloured one at the foot of the first block in each lane. None is a pile,
  // so none is modelled.
  "Hinterlands/2": {
    columns: 2,
    fill: "column",
    rows: 17,
    order: [
      "Berserker", "Border Village", "Cartographer", "Cauldron", "Crossroads",
      "Develop",
      "Farmland", "Fool's Gold", "Guard Dog", "Haggler",
      "Highway", "Inn", "Jack of All Trades", "Margrave", "Nomads", "Oasis",
      "Scheme",
      "Souk", "Spice Merchant", "Stables", "Trader", "Trail", "Tunnel",
      "Weaver", "Wheelwright", "\u00b7 Randomizers (Hinterlands)",
      "Witch's Hut",
    ],
    gaps: [
      "Farmland", "Highway", "Scheme",
      "Weaver", "Witch's Hut",
    ],
  },

  // Empires, from a photograph (research/trays/empires.jpg). Two lanes of
  // 17 and 10, alphabetical down the first then the second -- except Castles,
  // which leaves the run entirely and sits low in the second lane with its
  // own block of compartments either side. That is the Horse and Loot
  // treatment: a pile of eight different Victory cards needs the depth.
  //
  // Landmarks ends the first lane and Events the second, which is the same
  // one-stack-per-lane shape as Menagerie and Rising Sun.
  //
  // The tray also prints compartments this does not model: VP tokens at the
  // foot of the first block in lane one, Debt tokens in the same place in
  // lane two, and several blank banners around Castles. Only the randomizer
  // compartment is modelled, as in every other tray here, and here it was
  // seen rather than derived -- the Dominion card back is in the photo.
  "Empires": {
    columns: 2,
    fill: "column",
    rows: 17,
    order: [
      "Archive", "Capital", "Catapult/Rocks", "Chariot Race", "Charm",
      "City Quarter",
      "Crown", "Encampment/Plunder", "Enchantress", "Engineer",
      "Farmers' Market", "Forum", "Gladiator/Fortune", "Groundskeeper",
      "Legionary", "Overlord",
      "Landmarks (Empires)",
      "Patrician/Emporium", "Royal Blacksmith", "Sacrifice",
      "Settlers/Bustling Village", "Temple", "Villa",
      "Wild Hunt", "\u00b7 Randomizers (Empires)",
      "Castles",
      "Events (Empires)",
    ],
    gaps: [
      "Crown", "Farmers' Market", "Landmarks (Empires)",
      "Wild Hunt", "Castles", "Events (Empires)",
    ],
  },

  // Dark Ages, from a photograph (research/trays/dark-ages.jpg). Two lanes
  // of 20 and 19, and the first tray measured that is not alphabetical down
  // the lanes: Altar-Mystic runs down lane one and Pillage-Squire down lane
  // two, but the rest is pulled out of the run into blocks of its own.
  //
  // Lane one: eight piles, a wall, Cultist, Death Cart and Forager, a wall,
  // Ruins alone in a deep compartment, a wall, then Fortress-Mystic.
  // Lane two: eight piles, a wall, the Hermit/Madman, Urchin/Mercenary, Rats
  // and Shelters block, a wall, then the randomizers above Storeroom,
  // Vagrant, Wandering Minstrel, Feodum, Knights and Spoils. Cultist, Death
  // Cart, Forager, Hermit, Urchin and Rats are the piles that make Ruins,
  // Madman, Mercenary and Spoils -- they sit beside what they need.
  //
  // Lane two's last block prints seven labels across the depth of lane one's
  // eight. No eighth compartment is drawn, so the renderer pads its foot.
  "Dark Ages": {
    columns: 2,
    fill: "column",
    rows: 20,
    order: [
      "Altar", "Armory", "Band of Misfits", "Bandit Camp", "Beggar",
      "Catacombs", "Count", "Counterfeit",
      "Cultist", "Death Cart", "Forager",
      "Ruins",
      "Fortress", "Graverobber", "Hunting Grounds", "Ironmonger",
      "Junk Dealer", "Marauder", "Market Square", "Mystic",

      "Pillage", "Poor House", "Procession", "Rebuild", "Rogue", "Sage",
      "Scavenger", "Squire",
      "Hermit", "Urchin", "Rats", "Shelters",
      "\u00b7 Randomizers (Dark Ages)", "Storeroom", "Vagrant",
      "Wandering Minstrel", "Feodum", "Knights", "Spoils",
    ],
    gaps: [
      "Cultist", "Ruins", "Fortress",
      "Hermit", "\u00b7 Randomizers (Dark Ages)",
    ],
  },

  // Adventures, from photographs (research/trays/adventures.jpg). Each lane
  // is three compartment blocks: an alphabetical run, a short middle block,
  // then a run that ends with the Traveller line. Each line's upgrades share
  // one bin after Page or Peasant, a slot of its own (see UPGRADE_BINS).
  // The two lanes are the same depth: lane 2 has an empty space beside the
  // randomizers, and its Events compartment is two rows deep, level with
  // Gear and Giant. Both are drawn blank so the bins line up at the foot.
  "Adventures": {
    columns: 2,
    fill: "column",
    rows: 18,
    order: [
      "Amulet", "Artificer", "Bridge Troll", "Caravan Guard",
      "Coin of the Realm", "Distant Lands",
      "\u00b7 Randomizers (Adventures)", "Dungeon", "Duplicate", "Gear", "Giant",
      "Guide", "Haunted Woods", "Hireling", "Lost City", "Magpie", "Page",
      "Page upgrades (Adventures)",

      "Messenger", "Miser", "Port", "Ranger", "Ratcatcher", "Raze",
      blank("Adventures", 1),
      "Relic", "Royal Carriage", blank("Adventures", 2), "Events (Adventures)",
      "Storyteller", "Swamp Hag", "Transmogrify", "Treasure Trove",
      "Wine Merchant", "Peasant",
      "Peasant upgrades (Adventures)",
    ],
    gaps: [
      "\u00b7 Randomizers (Adventures)", "Guide",
      blank("Adventures", 1), "Storyteller",
    ],
  },

  // Dominion 2nd edition: two lanes, 18 then 16. Kingdom cards run A-M down
  // the first lane and P-W down the second; the base cards have their own
  // wider slots rather than sitting in the alphabetical run.
  //
  // Reconstructed from the rulebook's inlay artwork by position, then
  // confirmed slot for slot by a photograph of the tray
  // (research/trays/base-2e.jpg) -- including the randomizer compartment,
  // whose place had been inferred from a 24pt gap in the artwork rather than
  // seen. It really does sit between Witch and Workshop.
  "Base/2": {
    columns: 2,
    fill: "column",
    // The first lane holds 18 and the second 15; an even split would be wrong.
    rows: 18,
    // Slots preceded by extra space on the inlay -- the tray's compartment
    // walls. Measured from the artwork: the median step between labels is
    // 6.1pt, and these are 1.4x to 4x that.
    // Silver and Gold were added from the photo: the artwork's own step
    // analysis did not flag them, but measured off the tray the steps before
    // them are 1.41x and 1.51x the local norm, over the same 1.4x line the
    // other seven walls were found with. They are 40- and 30-card piles, so
    // a deep slot is what you would expect.
    gaps: ["Copper", "Festival", "Market", "Silver", "Curse", "Village",
      "\u00b7 Randomizers (Base)", "Workshop", "Duchy", "Gold"],
    order: [
      "Artisan", "Bandit", "Bureaucrat", "Cellar", "Chapel", "Council Room",
      "Copper", "Festival", "Harbinger", "Laboratory", "Library", "Market",
      "Merchant", "Militia", "Mine", "Moat", "Moneylender", "Silver",
      "Poacher", "Remodel", "Sentry", "Smithy", "Throne Room", "Vassal",
      "Curse", "Village", "Witch", "\u00b7 Randomizers (Base)", "Workshop",
      "Duchy", "Gardens", "Province", "Estate", "Gold",
    ],
  },
};

// The layout to use for a set, given the editions owned of it.
function knownLayout(set, owned) {
  for (const o of owned) {
    if (o.set !== set) continue;
    const hit = KNOWN_LAYOUTS[`${set}/${o.edition}`];
    if (hit) return hit;
  }
  // Sets with a single edition are keyed by name alone.
  return KNOWN_LAYOUTS[set] || null;
}

// How the slots in every box are ordered. One rule for the whole collection,
// because the point is to sort your shelves once and have the app agree.
//
// The two sort keys are not inventions -- they are the factory's own. The
// first-edition trays run by cost then alphabetically within each cost (read
// off a German Dominion/Intrigue/Seaside inlay, where all 24 base-game cards
// fit that sequence exactly). The second-edition trays dropped cost and went
// straight alphabetical (read off the Dominion 2E rulebook artwork). Both put
// the base cards in their own slots rather than in the run, which is why they
// sit at the end here.
export const BOX_ORDERS = {
  name: {
    label: "A to Z",
    hint: "What the modern trays do. Measured trays keep their exact slot order.",
  },
  cost: {
    label: "By cost, then A to Z",
    hint: "What the 1st edition trays do.",
  },
  inlay: {
    label: "Match the factory tray where known",
    hint: "Same as A to Z today, since measured trays are already followed.",
  },
};
export const DEFAULT_BOX_ORDER = "name";

// Kingdom piles first, then each landscape stack, then the shared piles --
// base cards, Ruins, Boons and the like, which the factory also keeps apart.
function slotRank(db, slot) {
  const card = db.byName.get(slot);
  if (isUpgradeBin(slot)) return 2;         // non-supply, like its cards
  if (!card) return 1;                      // a landscape stack
  if (card.purpose === "Kingdom Pile") return 0;
  if (card.purpose === "Landscape") return 1;
  return 2;
}

function slotSorter(db, order) {
  return (a, b) => {
    const ra = slotRank(db, a);
    const rb = slotRank(db, b);
    if (ra !== rb) return ra - rb;
    if (order === "cost" && ra === 0) {
      const ca = db.byName.get(a).cost;
      const cb = db.byName.get(b).cost;
      const d = (ca.coins || 0) - (cb.coins || 0)
        || (ca.potion ? 1 : 0) - (cb.potion ? 1 : 0)
        || (ca.debt || 0) - (cb.debt || 0);
      if (d) return d;
    }
    return a.localeCompare(b);
  };
}

// The box slot a card lives in. Everything but a landscape is its own slot.
// A landscape's slot is qualified by its set, because five expansions have
// Events and they are different stacks sitting in different boxes.
export function slotFor(card) {
  if (card && ARTIFACT_PARENTS[card.name]) return ARTIFACT_PARENTS[card.name];
  if (card && UPGRADE_BINS[card.name]) return `${UPGRADE_BINS[card.name]} (${card.set})`;
  if (card && card.purpose === "Landscape") {
    for (const t of card.types) {
      if (LANDSCAPE_GROUPS[t]) return `${LANDSCAPE_GROUPS[t]} (${card.set})`;
    }
  }
  return card ? card.name : null;
}

// The Renaissance tray prints each Artifact on its owner's label -- "Border
// Guard / Horn/Lantern" is one slot, not three -- because that is where the
// card physically lives. Read off a photograph of the tray. The Dark Ages
// tray does the same for two non-supply piles: "Hermit/Madman" and
// "Urchin/Mercenary" are one compartment each.
const ARTIFACT_PARENTS = {
  "Flag": "Flag Bearer",
  "Horn": "Border Guard",
  "Lantern": "Border Guard",
  "Key": "Treasurer",
  "Treasure Chest": "Swashbuckler",
  "Madman": "Hermit",
  "Mercenary": "Urchin",
  // Arcana: a Study comes out with the Learning card that names it, and
  // Witch's Apprentice brings its two starting cards.
  "Art of Memory": "Archivist",
  "Hunting": "Footman",
  "Pottery": "Potter",
  "Herb Garden": "Witch's Apprentice",
  "Witch's Tower": "Witch's Apprentice",
};

// The Adventures tray keeps each Traveller line's upgrades together in one
// bin, labelled "Page Upgrades" or "Peasant Upgrades", so the pick list asks
// for the bin and names the cards to take out of it, as it does for a
// landscape stack.
const UPGRADE_BINS = {
  "Treasure Hunter": "Page upgrades",
  "Warrior": "Page upgrades",
  "Hero": "Page upgrades",
  "Champion": "Page upgrades",
  "Soldier": "Peasant upgrades",
  "Fugitive": "Peasant upgrades",
  "Disciple": "Peasant upgrades",
  "Teacher": "Peasant upgrades",
};
const UPGRADE_BIN_NAMES = new Set(Object.values(UPGRADE_BINS));

function isUpgradeBin(slot) {
  const m = /^(.+) \((.+)\)$/.exec(slot);
  return !!m && UPGRADE_BIN_NAMES.has(m[1]);
}

// A tray has compartments for things that are not card piles -- the
// randomizer/divider cards, the coin tokens, the wooden cubes. They are drawn
// so the picture matches the box, but they are never something to pull.
export const COMPONENT_PREFIX = "\u00b7 ";
export function isComponentSlot(slot) {
  return typeof slot === "string" && slot.startsWith(COMPONENT_PREFIX);
}

// Some compartments carry no name at all. The Renaissance inlay ends its
// second lane with five blank scrolls and leaves one row unused, and those
// seven empty compartments are the whole reason Projects sits at the foot of
// the lane rather than halfway up it. Drawing them keeps the picture honest
// and the lanes the length the tray really is. A blank is a compartment
// first, so it keeps the component prefix and everything that follows from
// it; the extra marker only says there is nothing written on it.
export const BLANK_PREFIX = COMPONENT_PREFIX + "\u00b7 ";
export function isBlankSlot(slot) {
  return typeof slot === "string" && slot.startsWith(BLANK_PREFIX);
}

const GROUP_SLOT = /^(.+) \((.+)\)$/;
const GROUP_NAMES = new Set(Object.values(LANDSCAPE_GROUPS));

// A landscape stack -- "Events (Menagerie)", "Ways (Menagerie)" -- as opposed
// to a card pile or a compartment. The trays treat these as a thing of their
// own, so the box map has to be able to pick them out.
export function isLandscapeStack(slot) {
  if (isComponentSlot(slot)) return false;
  const m = GROUP_SLOT.exec(slot);
  return !!m && GROUP_NAMES.has(m[1]);
}

// How a slot should read on screen: its short label and which set it is from.
export function slotDisplay(db, slot) {
  if (isBlankSlot(slot)) {
    return { label: "", set: null, component: true, blank: true };
  }
  if (isComponentSlot(slot)) {
    // Qualified by set so two boxes' compartments are different slots.
    const bare = slot.slice(COMPONENT_PREFIX.length);
    const q = GROUP_SLOT.exec(bare);
    return q
      ? { label: q[1], set: q[2], component: true }
      : { label: bare, set: null, component: true };
  }
  const m = GROUP_SLOT.exec(slot);
  if (m && (GROUP_NAMES.has(m[1]) || UPGRADE_BIN_NAMES.has(m[1]))) {
    return { label: m[1], set: m[2], group: true };
  }
  const card = db.byName.get(slot);
  return { label: slot, set: card ? card.set : null, group: false };
}

const SETUP_LINE = /Setup: ([\s\S]*)$/;

// Stacking / shuffling notes worth repeating on the pick list, because they
// have to happen while the cards are in your hand.
function handlingNote(card) {
  if (!card) return null;
  const m = card.instructions && card.instructions.match(SETUP_LINE);
  if (!m) return null;
  const text = m[1].trim().replace(/\s+/g, " ");
  if (/starts the game with|Sort the Castle|Shuffle the/i.test(text)) return text;
  return null;
}

export function seedBoxMap(db, owned, style = "per-set", order = DEFAULT_BOX_ORDER) {
  const grabbable = db.all.filter(
    (c) => GRABBABLE.has(c.purpose) &&
      owned.some((o) => o.set === c.set && c.editions.includes(o.edition)),
  );
  const byName = (a, b) => a.name.localeCompare(b.name);

  // Collapse each set's landscapes into one slot per type, and drop duplicates.
  const sorter = slotSorter(db, order);
  // Every tray that has been photographed has a compartment for the
  // randomizer and divider cards, so an unphotographed one is given one too.
  // Never at the bottom, though: across the ten trays where the compartment
  // was actually seen it sits between 0.52 and 0.82 of the way down the
  // second lane.
  //
  // 0.73 is the value that fits those ten best -- it lands on the exact slot
  // five times and is eleven slots out in total, against the median 0.70's
  // three and twelve, and the 0.64 this started as, which was never exact
  // and thirteen out. It is chosen to fit rather than derived, so a new tray
  // can move it; what it is worst at is long lanes, and Plunder's 22 and
  // Menagerie's 17 carry most of the remaining error. Both are measured.
  const RANDOMIZER_DEPTH = 0.73;

  // Lay an estimated box out the way the measured trays are laid out: the
  // card piles fill the lanes in order, and the landscape stacks sit at the
  // foot of a lane rather than wherever the alphabet drops them.
  //
  // All five photographed trays that hold landscape stacks agree on this.
  // Renaissance, Menagerie, Rising Sun and Empires put every stack at a
  // lane's foot; Plunder, the oversized box, puts its two at the same depth
  // down both lanes. None of the five puts two stacks in one lane, and none
  // buries a stack in the card run -- which is what sorting them inline
  // does, leaving Menagerie's Events and Ways at slots 14 and 15 of a
  // 16-slot lane.
  //
  // Replayed against those five as though they had never been measured, this
  // is exact on Renaissance, Menagerie and Empires, puts Rising Sun's two in
  // the right lanes but the wrong way round, and gets Plunder's lanes right
  // at the wrong depth. The old rule was no better anywhere and worse on
  // four. Empires is the one that was predicted before it was photographed.
  const withLaneFeet = (list, rows, randomizer) => {
    const stacks = list.filter(isLandscapeStack);
    const piles = list.filter((x) => !isLandscapeStack(x));
    // Which stack heads lane one is the thinnest part of this: Rising Sun,
    // Plunder and Empires keep Events for the last lane, Menagerie does not.
    // Three of four.
    const head = stacks.length > 1
      ? [stacks.find((x) => !x.startsWith("Events ")) || stacks[0]]
      : [];
    const tail = stacks.filter((x) => !head.includes(x));

    const laneOne = [...piles.slice(0, Math.max(0, rows - head.length)), ...head];
    const rest = piles.slice(Math.max(0, rows - head.length));
    const laneTwoLength = rest.length + tail.length + 1;
    // The compartment keeps its measured depth, but never below the stacks.
    const at = Math.min(rest.length, Math.floor(laneTwoLength * RANDOMIZER_DEPTH));
    return [...laneOne, ...rest.slice(0, at), randomizer, ...rest.slice(at), ...tail];
  };
  const toSlots = (cards) => {
    const seen = new Set();
    const out = [];
    for (const c of cards.slice().sort(byName)) {
      const slot = slotFor(c);
      if (seen.has(slot)) continue;
      seen.add(slot);
      out.push(slot);
    }
    return out.sort(sorter);
  };

  if (style === "alphabetical") {
    return {
      style,
      order,
      version: BOX_MAP_VERSION,
      boxes: [{
        id: "all",
        name: "Collection (A-Z)",
        ...DEFAULT_GEOMETRY,
        slots: toSlots(grabbable),
      }],
    };
  }

  const bySet = new Map();
  for (const c of grabbable) {
    if (!bySet.has(c.set)) bySet.set(c.set, []);
    bySet.get(c.set).push(c);
  }
  const boxes = [...bySet.entries()]
    .sort((a, b) => SET_ORDER.indexOf(a[0]) - SET_ORDER.indexOf(b[0]))
    .map(([set, cards]) => {
      let slots = toSlots(cards);
      // An announced set is short of most of its cards, so the box it builds
      // would be a fraction of the real one. Pad it to the announced size
      // with empty compartments: the tray is then the shape it will be, and
      // the gaps are the cards still to be previewed.
      const pending = UNREVEALED[set];
      if (pending) {
        let n = 0;
        for (const [purpose, total] of Object.entries(pending.counts)) {
          const have = cards.filter((c) => c.purpose === purpose).length;
          for (let i = have; i < total; i++) slots.push(blank(set, ++n));
        }
      }
      // Where a tray's exact slot sequence has been measured, use it. That is
      // not a competing preference, it is the box: the Dominion tray really
      // does put Copper after Council Room and Silver at the foot of the
      // first lane, however you would otherwise sort. The one exception is
      // sorting by cost, which is a deliberate departure from the tray.
      const layout = order === "cost" ? null : knownLayout(set, owned);
      if (!layout) {
        const tray = knownTray(set, owned);
        const columns = (tray && tray.columns) || DEFAULT_GEOMETRY.columns;
        // Work the lanes out from the card slots plus the one compartment,
        // then place the compartment inside the second lane.
        const rows = tray && tray.rows ? tray.rows : estimateRows(slots.length + 1);
        const randomizer = `${COMPONENT_PREFIX}Randomizers (${set})`;
        slots = withLaneFeet(slots, rows, randomizer);
        return {
          id: set,
          name: set,
          fill: DEFAULT_GEOMETRY.fill,
          columns,
          rows,
          measured: !!tray,
          unreleased: !!pending,
          // Its position is derived, not seen. The whole box is already
          // flagged unmeasured, so the stacks need no separate mark.
          estimatedSlots: [randomizer],
          slots,
        };
      }
      // Known order first, in the tray's own sequence; anything else after it.
      // Component compartments exist only in the layout, so add any the
      // tray has before ordering.
      for (const slot of layout.order) {
        if (isComponentSlot(slot) && !slots.includes(slot)) slots.push(slot);
      }
      const estimatedSlots = layout.estimatedSlots || [];
      const rank = (slot) => {
        const i = layout.order.indexOf(slot);
        return i === -1 ? layout.order.length : i;
      };
      slots.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
      // The fixed lane split only describes the real tray. Owning cards it was
      // never cut for -- both editions, say -- means more piles than slots, so
      // fall back to an even split rather than claiming a shape that is wrong.
      const exact = slots.length === layout.order.length;
      return {
        id: set,
        name: set,
        columns: layout.columns,
        fill: layout.fill,
        rows: exact ? layout.rows : undefined,
        gaps: layout.gaps,
        measured: true,
        unreleased: !!pending,
        estimatedSlots,
        // The slot sequence itself was measured, so sorting does not apply.
        sequenced: true,
        slots,
      };
    });
  return { style, order, version: BOX_MAP_VERSION, boxes };
}

// How many slots the box's first lane holds. An explicit `rows` wins, because
// a real tray's lanes are not always the same length; otherwise split evenly.
export function boxRows(box) {
  if (box.rows) return Math.max(1, box.rows);
  const cols = Math.max(1, box.columns || DEFAULT_GEOMETRY.columns);
  return Math.max(1, Math.ceil(box.slots.length / cols));
}

// The box's slots split into its lanes, as they sit in the tray.
//
// Lanes are built explicitly rather than left to CSS grid, because a measured
// tray's lanes are uneven -- Menagerie's first holds 16 of 33 -- and a grid
// told to use 16 rows would quietly start a third column for the leftovers.
// The last lane absorbs whatever remains, which is what a real tray does.
export function boxLanes(box) {
  const cols = Math.max(1, box.columns || DEFAULT_GEOMETRY.columns);
  const slots = box.slots || [];
  if (cols === 1) return [slots.slice()];

  const lanes = [];
  let at = 0;
  if (box.rows) {
    lanes.push(slots.slice(0, box.rows));
    at = box.rows;
  }
  const remainingLanes = cols - lanes.length;
  if (remainingLanes > 0) {
    const left = Math.max(0, slots.length - at);
    const per = Math.ceil(left / remainingLanes);
    for (let i = 0; i < remainingLanes; i++) {
      // The final lane takes everything still unplaced.
      const end = i === remainingLanes - 1 ? slots.length : Math.min(slots.length, at + per);
      lanes.push(slots.slice(at, end));
      at = end;
    }
  }
  return lanes;
}

// Where a card sits in the box map: [boxIndex, slotIndex], or null.
function locate(boxMap, name) {
  for (let b = 0; b < boxMap.boxes.length; b++) {
    const s = boxMap.boxes[b].slots.indexOf(name);
    if (s !== -1) return [b, s];
  }
  return null;
}

// Everything one kingdom needs you to physically fetch, other than base cards.
function itemsFor(game) {
  const items = [];
  const add = (name, note, count) => items.push({ name, note: note || null, count: count || null });

  for (const pile of game.kingdomPiles) {
    const marks = pile.marks.filter((m) => m !== "Obelisk");
    add(pile.card.name, marks.length ? marks.join(", ") : null, victoryPileCount(pile.card));
  }
  for (const e of game.extraPiles) {
    if (!e.inSupply) {
      add(e.card.name, `${e.mark} pile (${e.trigger}) - not in the Supply`, victoryPileCount(e.card));
    }
  }
  for (const e of game.setAside) {
    add(e.card.name, `set aside 1 card for ${e.trigger}`);
  }
  // The slot label already says Events / Ways / Traits, so the type is not
  // worth repeating; the card name carries the information.
  for (const l of game.landscapes) {
    const assigned = game.traitAssignments.find((a) => a.trait === l.name);
    add(l.name, assigned ? `goes on ${assigned.pile}` : null);
  }
  if (game.ally) add(game.ally.name, null);
  if (game.prophecy) add(game.prophecy.name, `${game.sunTokens} Sun tokens`);
  for (const c of game.nonSupply) add(c.name, "non-Supply");
  for (const h of game.heirlooms) add(h.heirloom.name, `Heirloom (${h.from})`);
  if (game.useShelters) add("Shelters", "replaces starting Estates");
  for (const b of game.druidBoons) add(b.name, "Druid boon");
  return items;
}

// Every pile the session needs, keyed by the BOX SLOT it comes out of:
// slot -> { kingdoms, notes, cards }. For a kingdom pile the slot is the card
// itself; for a landscape it is that type's stack, and `cards` names the ones
// to pull out of it.
// `basics` says which base cards to light up in place:
//   "none"        -- the list view keeps them all in its own table
//   "conditional" -- only the ones a game might not use: Potion, Platinum,
//                    Colony, Ruins, Shelters. The seven that are out every
//                    game are already on the table, so lighting them is noise
//   "all"         -- every base card
export function collectWanted(db, session, { basics = "none" } = {}) {
  const wanted = new Map();
  const want = (cardName, kingdom, note, count = null) => {
    const card = db.byName.get(cardName);
    const slot = slotFor(card) || cardName;
    if (!wanted.has(slot)) {
      wanted.set(slot, {
        kingdoms: new Set(), notes: new Set(), cards: new Set(), cardKingdoms: new Map(),
      });
    }
    const e = wanted.get(slot);
    e.kingdoms.add(kingdom);
    e.cards.add(cardName);
    // A landscape stack can serve several tables at once -- an Event for one,
    // a Way for another -- so each card remembers which table it goes to,
    // and stackParts can split the stack into a row per table.
    if (!e.cardKingdoms.has(cardName)) e.cardKingdoms.set(cardName, new Set());
    e.cardKingdoms.get(cardName).add(kingdom);
    if (note) e.notes.add(note);
    // Set for a Victory pile, whose size is not the usual 10.
    if (count) e.count = count;
    const handling = handlingNote(card);
    if (handling) e.notes.add(handling);
  };

  for (const game of session.kingdoms) {
    for (const item of itemsFor(game)) want(item.name, game.index, item.note, item.count);
    if (basics !== "none") {
      for (const p of game.basicPiles) {
        if (basics === "conditional" && ALWAYS_OUT_BASICS.includes(p.card.name)) continue;
        want(p.card.name, game.index, p.size ? `×${p.size}` : null);
      }
    }
  }
  return wanted;
}

// The rows a wanted slot is pulled as. A landscape stack serving several
// tables -- an Event for K1, a Way for K2 -- splits into one row per table,
// each naming only that table's cards, so nobody has to work out which card
// goes where. Each row is ticked on its own, under its own key.
export function stackParts(slot, entry, group) {
  const ks = [...entry.kingdoms].sort((a, b) => a - b);
  const cards = [...entry.cards].sort((a, b) => a.localeCompare(b));
  if (!group || ks.length < 2) return [{ key: slot, kingdoms: ks, cards }];
  return ks.map((k) => ({
    key: `${slot} · K${k}`,
    kingdoms: [k],
    cards: cards.filter((n) => entry.cardKingdoms.get(n).has(k)),
  }));
}

export function buildPickList(db, session, boxMap) {
  const wanted = collectWanted(db, session);
  // The pick list heads each box with its name, so it carries the box's
  // "not out yet" mark too: the box and list views are two readings of the
  // same screen and should not disagree about what is on the shelf.
  const boxes = boxMap.boxes.map((box) => ({
    name: box.name, unreleased: !!box.unreleased, rows: [],
  }));
  const unplaced = [];

  for (const [slot, entry] of wanted) {
    const card = db.byName.get(slot);
    const where = locate(boxMap, slot);
    const { label, set, group } = slotDisplay(db, slot);
    for (const part of stackParts(slot, entry, group)) {
      const { cards } = part;
      const row = {
        name: label,
        slotKey: part.key,
        // For a landscape stack, which cards to pull out of it.
        cards: group || cards.length > 1 || cards[0] !== label ? cards : [],
        cost: card ? card.cost : null,
        set,
        kingdoms: part.kingdoms,
        notes: [...entry.notes],
        count: entry.count || null,
        slot: where ? where[1] : -1,
      };
      if (where) boxes[where[0]].rows.push(row);
      else unplaced.push(row);
    }
  }

  for (const box of boxes) box.rows.sort((a, b) => a.slot - b.slot);
  unplaced.sort((a, b) => a.name.localeCompare(b.name));

  // Boxes with nothing in them are kept, not dropped. Walking the shelf, you
  // want each box to tell you something -- "nothing from this one" is an
  // answer, and it is the one that stops you opening it to check.
  return {
    boxes,
    unplaced,
    baseCards: baseCardDemand(db, session),
    totalPiles: wanted.size,
  };
}

// Base cards are shared by every table, so they get their own section with the
// count each kingdom needs and the total to pull.
const BASE_CARD_ORDER = ["Copper", "Silver", "Gold", "Estate", "Duchy", "Province", "Curse",
  "Potion", "Platinum", "Colony", "Ruins"];

// How many of each base card one table needs, at every player count, rather
// than at a single count chosen up front. A table of five looks up its own
// column; nobody has to re-generate to find out.
export const PLAYER_COUNTS = [2, 3, 4, 5, 6];

function sameCounts(a, b) {
  return PLAYER_COUNTS.every((n) => a[n] === b[n]);
}

function baseCardDemand(db, session) {
  const byName = new Map();

  const add = (name, kingdom, counts, { reason = null, ...extra } = {}) => {
    if (!byName.has(name)) byName.set(name, { name, perKingdom: [], ...extra });
    byName.get(name).perKingdom.push({ kingdom, counts, reason });
  };

  // When two tables need different numbers of the same base card, it is
  // always because something replaced part of a starting deck. Say which,
  // so the row explains itself instead of sending you up the page to the
  // Heirlooms to work it out.
  const whyDifferent = (card, game) => {
    if (card.name === "Copper" && game.heirlooms.length) {
      return game.heirlooms.length === 1
        ? game.heirlooms[0].name
        : `${game.heirlooms.length} Heirlooms`;
    }
    return null;
  };

  for (const game of session.kingdoms) {
    for (const { card } of game.basicPiles) {
      if (card.name === "Shelters") continue;
      const counts = {};
      for (const players of PLAYER_COUNTS) {
        // Recomputed per player count rather than read off the generated
        // pile, whose size was fixed at one count.
        const size = pileSize(card, players, game.heirlooms.length) || 0;
        // Copper is the whole stack, starting decks and all. Estate is the
        // Supply pile alone, as the rulebook gives it: 8 for two players.
        const starting = card.name === "Copper"
          ? (STARTING_COPPER - game.heirlooms.length) * players
          : 0;
        counts[players] = size + starting;
      }
      add(card.name, game.index, counts, { reason: whyDifferent(card, game) });
    }

    // Sun tokens are not a pile, so they never appeared here -- but their
    // number depends on the player count just as the base cards do, which is
    // exactly what this table is for.
    if (game.prophecy) {
      const counts = {};
      for (const players of PLAYER_COUNTS) counts[players] = SUN_TOKENS[players];
      add("Sun tokens", game.index, counts, { token: true });
    }
  }

  const rank = (name) => {
    if (name === "Sun tokens") return BASE_CARD_ORDER.length + 1;
    const i = BASE_CARD_ORDER.indexOf(name);
    return i === -1 ? BASE_CARD_ORDER.length : i;
  };

  return [...byName.values()]
    .map((row) => {
      // Heirlooms can make two tables differ on the same card,
      // so a row only collapses to one line when every kingdom agrees.
      const first = row.perKingdom[0].counts;
      const uniform = row.perKingdom.every((k) => sameCounts(k.counts, first));
      return { ...row, uniform, counts: uniform ? first : null };
    })
    .sort((a, b) => rank(a.name) - rank(b.name));
}
