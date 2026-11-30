# What a Dominion box actually looks like inside

The box view needs real geometry, not a guess. This is how it was established.

## Method

Every modern Dominion rulebook reproduces the **Organizing Inlay** — the
printed sheet that labels each slot of the plastic tray. A flat text dump of
the PDF gives the labels in a jumbled order, because PDF text is stored in
drawing order, not reading order. But PDF text operators carry position: the
CTM (`q`/`Q`/`cm`) and the text matrices (`BT`/`Tm`/`Td`/`TD`/`T*`). Tracking
both recovers an `(x, y, label)` triple per label, and from that the actual
2-D layout.

Scripts: `coords.py` (position-aware extractor) and `inlay.py` (clusters labels
into lanes), in the scratchpad. Source PDF: the official Dominion 2nd edition
rulebook from Rio Grande Games.

## Result: the base box is two lanes

Verified, not assumed. The labels cluster into exactly **two x positions**, and
within each, labels step down in even ~5.8pt increments — two parallel lanes of
upright piles running front to back, which is what you see looking into the box
from above.

**Lane 1 — 18 slots, top to bottom**

```
Artisan  Bandit  Bureaucrat  Cellar  Chapel  Council Room  [Copper]
Festival  Harbinger  Laboratory  Library  Market  Merchant  Militia
Mine  Moat  Moneylender  [Silver]
```

**Lane 2 — 15 slots, top to bottom**

```
Poacher  Remodel  Sentry  Smithy  Throne Room  Vassal  [Curse]
Village  Witch  Workshop  [Duchy]  [Gardens]  [Province]  [Estate]  [Gold]
```

33 slots: 26 Kingdom piles + 7 base cards. The rulebook's own instruction
agrees with the reconstruction — *"with Artisan at the top of the plastic
tray"* — and Artisan is indeed the first label in lane 1.

### Three things that were not obvious

1. **The lanes are uneven: 18 and 15.** Splitting 33 slots evenly across two
   lanes would be wrong, so a box layout needs an explicit row count, not just
   a column count.
2. **Kingdom cards are alphabetical, but only within a lane.** A–M runs down
   lane 1, P–W down lane 2. It is not one alphabetical run wrapping across.
3. **Base cards are not in the alphabetical run.** Copper, Silver, Curse,
   Duchy, Province, Estate and Gold sit in their own slots at fixed positions,
   and Gardens is parked with the Victory cards rather than under G in lane 1.

The gaps between labels confirm the base cards get **physically wider slots**:
normal neighbours are ~5.8pt apart, but Copper→Festival is 16.5pt and
Curse→Village 15.4pt. That matches the rulebook telling you to seat the inlay
*"such that the largest storage space is on the left"* — 60 Coppers need more
room than 10 Cellars.

## What could not be verified

- **Expansion inlays.** The Prosperity, Plunder and Empires rulebooks
  reproduce card art rather than their inlay, so the same extraction finds no
  label grid. Their trays are the same moulding, so two lanes is the sensible
  default, but the slot order is unconfirmed and those boxes fall back to
  alphabetical.
- **Third-party and big-box storage.** Inserts differ widely — Feldherr
  advertises 3 holders of 27 slots, Folded Space uses stacked trays, printable
  designs store cards flat in 3 columns. This is exactly why lanes, fill
  direction and slot order are per-box settings rather than constants.

## What shipped

`KNOWN_LAYOUTS` in [public/picklist.js](../public/picklist.js) carries the
verified Base 2nd edition layout: 2 lanes, 18 rows, the slot order above. Any
owned card not in the list is appended alphabetically, and every other set
falls back to two alphabetical lanes.

The fixed 18/15 lane split is only claimed when the box holds exactly the 33
piles the tray was cut for. Owning both editions of Base gives 39 piles, which
no longer fits that moulding, so the box falls back to an even split rather
than asserting a shape that is wrong. Base 1st edition has different cards
(Adventurer, Chancellor, Woodcutter…) so it is not covered by the 2E layout and
falls back too.

Changing the slot vocabulary or a shipped layout bumps `BOX_MAP_VERSION`, which
re-seeds a stored box map rather than letting it silently stop matching.

## Set symbols

The box view shows each set's real symbol, the one printed in the corner of
every card, taken from the Dominion Strategy Wiki's
[Category:Card symbols](https://wiki.dominionstrategy.com/index.php/Category:Card_symbols)
(17 PNGs, ~72 KB after downscaling, in [public/icons](../public/icons)). The
art is black line work on transparent, so the UI inverts it for the dark theme
and underlines it in a per-set colour; a three-letter code is the fallback if
an image fails to load.

These are Rio Grande's symbols, used here the way a fan wiki uses them. Fine
for a personal tool; worth a second thought before putting this anywhere
public.
