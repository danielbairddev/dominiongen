# The box map and the pick list

This is the part no existing tool does, and the reason to build this. Everything
in [04-prior-art.md](04-prior-art.md) ends at "here are 10 names". The real cost
is the **retrieval walk**: finding 10 piles among ~500, in boxes, by hand — and
doing it N times when you're setting up several tables.

## How Dominion is actually stored

### Official: one tray + inlay per box

Every modern expansion ships "1 Plastic organizer tray" and "1 Organizing Inlay"
(confirmed in the Dominion 2E, Prosperity 2E, Empires and Plunder component
lists). The base rulebook is explicit that this is meant to be a persistent
index, not just shipping packaging:

> Before the first game, carefully place the cards in the organizer tray — do not shuffle them!

> Now unwrap the card decks and place the cards in the slots of the Plastic
> organizer tray next to the matching names on the Organizing Inlay. When playing
> a game, you will remove only the cards used in that game and then return them
> to their appropriate slots after each game. By doing so, you will always be
> able to easily and quickly set up a new game.

So the publisher's own model is exactly ours: **a box is an ordered set of named
slots, and setup is a retrieval walk over slots.**

The inlay for the base game labels a slot per Kingdom card plus the base cards
(Copper, Silver, Gold, Estate, Duchy, Province, Curse) and Gardens. Slot labels
carry the card's cost next to the name. The physical arrangement is a grid,
broadly alphabetical; I could not reconstruct the exact row/column grid reliably
from the PDF's text ordering, so **the shipped default should be "alphabetical
within the box" and the user should be able to correct it.**

### Community: consolidated storage

Once people own 5+ expansions they usually abandon per-box storage:

- **By expansion, then alphabetical within expansion** — wooden dividers between
  expansions, a divider card per Kingdom pile. Spreads across 2–4 boxes as the
  collection grows. This is the most common pattern.
- **Fully alphabetical across the whole collection** — ignores expansion
  entirely. Fastest to search, and it makes the pick list trivially ordered.
- **Big Box / Dominionizer-style wooden cases** — advertised around 5,300 cards
  with dividers, though sleeving blows the capacity and forces a second box.
- Commercial divider sets (e.g. dominioncaddy) give a title card per expansion
  plus one divider per Kingdom pile. Worth noting: dividers for the **base cards**
  (Treasure / Victory / Curse) are often sold separately and missing.

### Consequence for the data model

Storage is **per-household and arbitrary**. So the box layout has to be user
data, not a constant:

```
Collection
  └── Box (name, e.g. "Big Box 1", ordering: alphabetical | manual)
        └── Slot (index, label, pileId?)
```

Ship sensible seeds — "one box per expansion, alphabetical" and "all owned
expansions, one alphabetical run" — and let the user fix reality. Store it
locally; it's a one-time setup that pays off forever.

A flat ordered list is enough to *order* a pick list, but not to *draw* a box.
For a top-down view each box also needs geometry: how many lanes it has, and
whether slots run down each lane or across each row. A standard Dominion tray is
two long lanes of upright piles running front to back, so the default is two
lanes filled downwards — but, like the slot order, it has to be per-box and
editable, because big-box and third-party inserts are shaped differently.

## Two views of the same thing

### The box view

The one that matters. Draw each box from above as a grid of slots in physical
order, and light up the ones to pull, colour-coded by kingdom. You are not
reading names off a list and then hunting for them — you are looking at a
picture of your own box with the answers highlighted. Slots you don't need stay
visible but dim, so the lit cells keep their real positions and you can count
along the lane. A pile wanted by two tables gets a split colour band.

### The pick list

The same data as an ordered checklist, for when you'd rather read than look.
Given M kingdoms and a box layout, emit **one list in physical slot order**:

```
BIG BOX 1
  ☐ Bandit .............. → K2
  ☐ Cellar .............. → K1
  ☐ Council Room ........ → K1, K3
  ☐ Militia ............. → K2
  …
BIG BOX 2  (Seaside / Prosperity)
  ☐ Bank ................ → K3
  ☐ Lighthouse .......... → K1
```

Design points that fall out of the rules:

- **A pile can serve several kingdoms.** Nothing stops Village appearing in K1
  and K3. With 10 copies per pile you physically cannot split it — so either
  dedupe across kingdoms (an option: "no repeated piles across kingdoms") or
  flag the conflict loudly. **This is the single most important multi-kingdom
  constraint and no existing tool handles it**, because no existing tool knows
  you're building two kingdoms from one collection.
- **Base cards are shared too.** Two tables both want Copper/Silver/Gold/Estate/
  Duchy/Province/Curse, and one Dominion box has 60 Copper, 40 Silver, 30 Gold,
  24 Estate, 12 Duchy, 12 Province, 30 Curse. On paper two 4-player tables want
  120 Copper from 60. **Decided: don't warn about this.** Nobody owns a second
  base set, so a shortage banner would fire on every multi-kingdom session and
  tell you nothing you can act on — in practice groups just split the base cards
  between the tables and run short piles. What is useful is the *split*, so the
  app shows the per-table counts and leaves the arithmetic to the players.
- **Extra piles are extra trips.** A Bane, a Ferryman pile, an Approaching Army
  Attack pile, Platinum/Colony, Shelters, Ruins, Boons, Hexes, Loot, Horse,
  Spoils, Prizes, Travellers — these all live somewhere in a box and must appear
  in the pick list, grouped with their trigger so it's obvious why.
- **Split piles need stacking order**, cheapest on top, bottom half turned
  sideways (Empires rule). The pick list should say "Patrician/Emporium —
  Patrician on top".
- **Mats and tokens** are a separate shopping list per kingdom, not per box.
- **Return trip.** The rulebook's whole premise is that cards go back to their
  slots. The same list sorted by slot works as a put-away list; a "teardown"
  view is nearly free to build. *(Built, then removed: it showed only the
  piles you had ticked, so it depended on ticking everything as you pulled.
  Once the progress counter went, nothing encouraged that, and it would
  increasingly have shown an empty list. The ordinary list does the job.)*

## Per-kingdom breakdown

The other half of the ask. Each table wants a single card they can hold:

- the 10 piles with cost and set,
- landscapes, Ally/Prophecy, Trait attachments,
- extra and non-Supply piles,
- base cards with exact counts for the player count at *that* table,
- mats/tokens,
- the `Setup:` instruction lines, verbatim.

Different tables can have different player counts, which changes pile sizes — so
player count belongs per kingdom, not globally.

## Suggested generation flow

1. Pick owned expansions/editions (once, persisted).
2. Set up the box map (once, persisted).
3. "Generate 3 kingdoms, 4 players, 2 players, 4 players."
4. Resolve each kingdom fully (all 9 steps), with a cross-kingdom uniqueness
   setting, and shows how base cards split across the tables.
5. Output: a pick list per box in slot order, plus N per-kingdom cards.
6. Print / phone view. Checkboxes that survive a refresh.
