# Kingdom construction: the rules spec

Sources: official Rio Grande rulebooks (Dominion 2E, Prosperity 2E, Empires,
Plunder — text extracted directly from the PDFs), plus the `dominion-setup`
reference implementation. Quotes below are verbatim from the rulebooks.

## 1. The core shape of a kingdom

From the Dominion 2nd Edition rulebook:

> Place 17 face-up piles of cards on the table: the 7 Base card piles, which are
> always used, and always the same, and 10 Kingdom card piles, which vary from
> game to game. The full set of cards available this game is called the Supply.

> Choose 10 Kingdom cards to use, however you like; the others will not be used
> this game. You can pick the Kingdom cards randomly by shuffling the randomizer
> cards — the cards with the blue framed backs — and turning over 10 of them.

So: **10 Kingdom piles + 7 Base piles**, and the method of choosing is
explicitly up to the players. That's the licence for this app to exist.

Each player starts with **7 Coppers + 3 Estates**.

## 2. Pile sizes

### Base cards

> **Copper, Silver, Gold:** Use every copy you have of these (except Coppers players already have).
> **Estate, Duchy, Province:** Use 8 copies of each for a 2-player game, 12 copies for 3-4 players.
> **Curse:** Use 10 with 2 players, 20 with 3 players, all 30 with 4 players.

Generalised (and matching the reference implementation):

| Pile | Count |
| --- | --- |
| Copper | 60 − (7 − heirlooms) × players |
| Silver | 40 |
| Gold | 30 |
| Estate / Duchy | 8 (2p), 12 (3p+) |
| Province | 8 (2p), 12 (3–4p), **15 (5p), 18 (6p)** |
| Curse | 10 × (players − 1) |
| Ruins | 10 × (players − 1) |
| Platinum | all 12, any player count |
| Colony | 8 (2p), 12 (3p+) |

### Kingdom piles

- Standard: **10 cards**.
- Victory-type Kingdom cards: **8 for 2 players, 12 for 3+**. Rulebook: "When a
  Victory Kingdom card is used (e.g. Gardens), it gets 8 copies for 2 players,
  12 copies for 3-4 players, as with the other Victory cards." This also covers
  Castles.
- Exceptions by name:

| Pile | Size | Notes |
| --- | --- | --- |
| Port | 12 | |
| Rats | 20 | |
| Knights | 10 | 10 unique cards, shuffled |
| Catapult/Rocks, Encampment/Plunder, Gladiator/Fortune, Patrician/Emporium, Settlers/Bustling Village | 10 | 5 + 5 split |
| Sauna/Avanto | 10 | 5 + 5 split |
| Augurs, Clashes, Forts, Odysseys, Townsfolk, Wizards | 16 | 4 × 4 split (Allies) |
| Loot | 30 | shuffled face-down, non-Supply |
| Boons | 12 | non-Supply deck |
| Hexes | 12 | non-Supply deck |

### Split-pile stacking (matters for the pick list)

Empires rulebook:

> Five Kingdom Card piles in Empires have two cards in them, with 5 copies of
> each […] During set-up, always put the cheaper card on top, e.g. Patrician
> (cost $2) above Emporium (cost $5). To mark the pile, turn the bottom half
> sideways.

The Allies 4×4 piles (Augurs etc.) stack cheapest-on-top in the same way. A
pick list therefore needs **stacking order**, not just a card name.

## 3. Conditional setup — "if X then also Y"

This is the part a naive randomizer gets wrong, and the part that costs real
table time. 41 cards in the dataset carry an explicit `Setup:` line.

### Determined by the composition of the kingdom

**Platinum / Colony** (Prosperity 2E, verbatim):

> You can include them whenever you want to; they are always used together. If
> you want to determine when to use them randomly, choose a random Kingdom card
> being used, and if it is from Prosperity, use Platinum and Colony. When used,
> they are in the Supply and can be bought and gained, but they do not take the
> place of Kingdom cards; you still have the usual 10 Kingdom cards.

So it's a 1-in-10 weighted coin flip proportional to how much Prosperity is in
the kingdom — *not* "always on if any Prosperity card appears".

**Shelters** (Dark Ages) works the same way: pick a random Kingdom card in use,
and if it's from Dark Ages, use Shelters. Each player then starts with Hovel +
Necropolis + Overgrown Estate instead of 3 Estates.

**Potion** — included whenever any Kingdom card in use has `P` in its cost
(Alchemy).

Note from both Empires and Plunder: landscape cards are **skipped** when drawing
the random card for the Platinum/Colony or Shelters determination.

### Extra Kingdom piles

| Trigger | Add | In Supply? |
| --- | --- | --- |
| Young Witch | extra Kingdom pile costing $2–$3 (the **Bane**) | yes |
| Ferryman | extra Kingdom pile costing $3–$4 | no |
| Approaching Army (Prophecy) | an **Attack** Kingdom pile | yes |
| Way of the Mouse | set aside one non-Duration Action costing $2–$3 | no, single card |
| Riverboat | set aside one non-Duration Action costing $5 | no, single card |

Events and Landmarks "cannot be Young Witch's bane".

### Non-Supply piles pulled in by a trigger

| Trigger | Set out |
| --- | --- |
| Hermit | Madman |
| Urchin | Mercenary |
| Bandit Camp / Marauder / Pillage | Spoils |
| Page | Treasure Hunter, Warrior, Hero, Champion |
| Peasant | Soldier, Fugitive, Disciple, Teacher |
| any **Fate** card | Boons deck, Will-o'-Wisp |
| any **Doom** card | Hexes deck, Deluded, Miserable |
| Necromancer | Zombie Apprentice, Zombie Mason, Zombie Spy (into the trash) |
| Fool | Lost in the Woods |
| Vampire | Bat |
| Leprechaun / Secret Cave | Wish |
| Devil's Workshop / Tormentor | Imp |
| Cemetery | Ghost |
| Exorcist | Will-o'-Wisp, Imp, Ghost |
| Flag Bearer | Flag |
| Border Guard | Horn, Lantern |
| Treasurer | Key |
| Swashbuckler | Treasure Chest |
| Tournament | the 5 Prizes |
| "gain a Loot" | Loot pile (shuffled face down) |
| "gains N Horses" | Horse pile |
| any Heirloom-bearing card | that Heirloom replaces a starting Copper |

### Mats and tokens

Triggered by text patterns: Island mat, Pirate Ship mat, Native Village mat,
Trade Route mat, Tavern mat, Coffers/Villagers mat, Exile mat, Favors mat;
VP tokens, Coin tokens, Embargo tokens, the Adventures +1 Card/+1 Action/+1
Buy/+1 Coin/Trashing/−1 Card/−1 Coin/Journey/Estate tokens, Debt tokens,
wooden cubes (Renaissance), Sun tokens.

## 4. Landscapes

Events, Landmarks, Projects, Ways and Traits are the five **selectable**
landscape types — they're drawn alongside the kingdom. Allies and Prophecies are
**not** drawn; they're conditional on card types.

Plunder rulebook:

> Events and Traits can be shuffled into the randomizer deck (despite having a
> different back). They are not part of the 10 Kingdom cards used in a game;
> when an Event or Trait is turned over, put it on the table but keep turning
> over cards until you get 10 Kingdom cards. **For normal play we recommend
> using at most 2 such cards**; with other expansions that includes Events,
> Traits, Landmarks, Projects, and Ways. Skip any further landscape cards turned
> over.

> Another approach some people may prefer is to shuffle Events and Traits (and
> Landmarks, Projects, and Ways) separately into their own deck, and always play
> with one or two of them.

Both methods should be options in the app. Default: max 2 landscapes.

### Conditional landscapes

| Condition | Result |
| --- | --- |
| any **Liaison** card in the kingdom | deal exactly **1 Ally**; each player gets a Favors mat |
| any **Omen** card in the kingdom | deal exactly **1 Prophecy**, with Sun tokens on it |

Sun tokens by player count: **5 (2p), 8 (3p), 10 (4p), 12 (5p), 13 (6p)**.

### Attachments to piles

- **Trait** — goes on a random Action or Treasure Kingdom pile. Plunder: "pick a
  random Treasure or Action from the dealt-out Kingdom cards and put the Trait
  under it, so the text is showing; **do not put two Traits on the same pile**."
- **Obelisk** (Landmark) — names a random Action Supply pile.
- **Approaching Army** — marks the Attack pile it added.

## 5. Randomizer mechanics

- One randomizer card per Kingdom **pile**, not per card: a split pile has a
  single randomizer showing both cards.
- Non-Supply piles (Madman, Spoils, Horse, Prizes, Boons, Hexes, Loot, Travellers
  past the first) have **no** randomizer — they're never drawn, only triggered.
- Landscapes have different backs but can be shuffled into the randomizer deck.
- Randomizer cards never go into the piles themselves.

## 6. The 9-step setup pipeline

The order a correct generator has to run in (mirrors `dominion-setup`):

1. Draw the 10 Kingdom cards + landscapes (honouring includes/excludes/requirements).
2. Resolve extra Kingdom piles (Bane, Ferryman, …), Prophecy, Black Market deck.
3. Deal cards triggered by specific cards (Druid's 3 Boons, the Ally, Trait piles).
4. Add non-Supply piles.
5. Add Basic Supply piles + Heirlooms.
6. Resolve Obelisk's pile.
7. Collect mats and tokens.
8. Collect `Setup:` instructions.
9. Compute pile sizes from player count.

Steps 2–8 are all *consequences* of step 1, which is why the app should model a
`Board` (the choices) separately from the `Game` (the full resolved setup) — that
also makes a kingdom shareable as a short URL code.

## 7. Player count

2–6 players. Affects Victory pile sizes, Curse/Ruins counts, Province counts at
5–6p, Copper pile size, Sun tokens, and per-player VP token placement on some
Landmarks ("Some Landmarks start with 6 VP tokens on them per player").
