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

## A second tray, from a photograph

A photo of a real **Seaside 2nd edition** tray settled what the rulebooks
could not. All 27 of its piles are labelled, and reading them off:

- **Strictly alphabetical**, down the first lane then the second. Not cost
  ordered -- the costs run 3, 5, 4, 4, 5, 4, 3, 2 ... which rules it out.
- **Lane split 17 / 10**, not even. An even split would have been 14 / 13,
  wrong by three, which is why `LANE_CAPACITY` is a measured 17 rather than
  `ceil(n / 2)`.
- Every label is a Seaside 2E pile and none is missing, so the reading is the
  whole tray, not a guess at part of it.

That is now a regression test: the app reproduces this tray slot for slot.

## A third tray: Renaissance

A photo of a real **Renaissance** tray: all 25 piles, strictly alphabetical,
costs running 3, 2, 3, 2, 3, 4 ... so again not cost ordered.

It also shows something the other trays could not: **Artifacts are printed on
their owner's label**. "Border Guard / Horn/Lantern" is one slot, not three,
and likewise Flag Bearer/Flag, Treasurer/Key, Swashbuckler/Treasure Chest.
That is where the cards physically live, so the box map now folds an Artifact
onto its owner's slot and the pick list names which one to pull. Heirlooms may
well work the same way in the Nocturne tray, but there is no photo of that, so
they are left alone.

The lane split is 16 cards / 9, with the first lane also holding slots for
Coin Tokens and Wooden Cubes. Counting only cards, the three measured trays
hold 18, 17 and 16 in their first lane, which is why 17 is a default rather
than a law, and why it is editable per box.

## A fourth tray: Rising Sun, and the end of "two lanes"

A photo of a **Rising Sun** tray, cropped at the top. The 21 readable labels
are alphabetical and the four missing ones -- Alley, Aristocrat, River Shrine,
Riverboat -- are exactly the four that the crop would hide: two before Artist
at the head of the first lane, two before Ronin at the head of the second.
Every visible label falls in the right lane in the right order, so the reading
is consistent rather than merely possible. Costs run 8, 4, 3, 6, 2, 5 ... so
again not cost ordered. It also has its own labelled **PROPHECIES** and
**EVENTS** slots, which is the landscape-stack grouping confirmed on a tray.

A useful aside: Artist, Daimyo and Mountain Shrine print their cost in a red
circle rather than a gold one, and the card data has all three as debt costs.
The tray distinguishes debt from coins, and so does the app.

Then the owner reported that **Plunder has three lanes**, and the assumption
this document was built on looked retired. A later photograph of the Plunder
tray settled it: it is **two lanes of 20**, A-L on the left and M-W on the
right, all 40 piles alphabetical. What the tray does have is several
compartment *blocks* down its length, with Loot and the Traits and Events
stacks between them -- which is probably what was being counted.

So two lanes survives, and on better evidence than before: six photographed
trays, all two lanes. What genuinely varies is where the first lane ends --
18, 17, 16, 16, 16 and 20 -- which is why each was measured rather than
derived. The scare was still worth it: tray shape is per box now, and a box
nobody has checked is labelled **a guess** in the UI rather than drawn as
though it were known.

### A fifth tray: Menagerie

All 30 piles, alphabetical, first lane 16. It also shows where a big
**non-Supply** pile goes: **Horse** has its own slot part-way down the second
lane, not its alphabetical place -- the same treatment the base cards get,
because 30 Horses need a deep compartment. **EVENTS** and **WAYS** are
labelled at the foot of one lane each.

Menagerie is also the box that exposed a real bug. It has 33 slots with a
first lane of 16, so a CSS grid told to use 16 rows quietly started a *third*
column for the leftover. Lanes are now built explicitly and the last one
absorbs whatever remains, which is what a tray does. Tested: every box's lanes
hold every slot exactly once, in order, with no empty lane.

### Where the stacks actually sit

Getting the kingdom cards in the right lane is not enough. The Plunder photo
shows the Loot pile and the Traits stack **in the middle of the first lane**,
between Fortune Hunter and Frigate, and the Events stack in the middle of the
second, between Shaman and Silver Mine. Sorting puts all three after the
kingdom cards, which is wrong by ten positions.

So a measured tray records its full slot sequence, not just where the lanes
divide. Plunder, Menagerie and Rising Sun now carry theirs. The pattern across
them: a big non-Supply pile takes a compartment mid-lane (Loot, Horse), and
the landscape stacks sit at block boundaries rather than at the end.

Trays also have compartments for things that are not piles at all -- the
randomizer and divider cards, the coin tokens, the wooden cubes. Those are
drawn, greyed and italic, so the picture matches the box, but they are never
something to pull and never count toward the pick total.

### Drawing it like a tray, not a list

Three things separate a picture of a box from a two-column list:

- **A measured slot sequence beats the sorting rule.** Plain A-Z bunches the
  base cards at the end, but the tray puts Copper after Council Room and
  Silver at the foot of the first lane, and parks Gardens with the Victory
  cards rather than under G. Where the sequence was measured it is used, under
  every ordering except "by cost", which is a deliberate departure from the
  tray.
- **Lanes are the same depth.** A tray's short lane has empty compartments,
  it does not simply stop, so the view pads it.
- **Compartment walls.** The Dominion inlay's labels step 6.1pt apart, and
  seven of the steps are 1.4x to 4x that: before Copper, Festival, Market,
  Curse, Village, Workshop and Duchy. Those are the walls, and they are drawn.
  For unmeasured trays a stand-in rule breaks between the kingdom run, the
  landscape stacks and the shared piles.

### Estimating the trays nobody has photographed

The boxes are the same moulding, so an estimate should be worth drawing. The
rule, derived from the six measured trays rather than invented:

- two lanes;
- a standard box fills the first lane to **17** before starting the second;
- an oversized box (more than 34 slots, like Plunder) splits evenly;
- a small box splits evenly too, since filling to 17 would leave lane two
  empty, which no tray looks like.

Checked against the measured trays it is **exact on four of six and one slot
out on the other two** (Base 17 vs 18, Renaissance 17 vs 16). An even split is
out by up to three. Both facts are tests, so the rule cannot quietly decay.

Every photographed tray also has a compartment for the randomizer and divider
cards, so every box gets one -- including the estimated ones, and including
Dominion, whose rulebook artwork labels no such slot but leaves a 24pt gap
before Workshop against a 6.1pt norm. That position is marked in the layout as
estimated rather than measured.

The Collection page labels each owned set **tray layout from a photo** or
**tray layout estimated**, so it is obvious which boxes are worth photographing.

### What is actually known

| Box | Lanes | First lane | Source |
| --- | --- | --- | --- |
| Dominion 2E | 2 | 18 | rulebook inlay artwork |
| Seaside 2E | 2 | 17 | photo of the tray |
| Renaissance | 2 | 16 | photo of the tray |
| Rising Sun | 2 | 16 | photo of the tray |
| Menagerie | 2 | 16 | photo of the tray |
| Plunder | 2 | 20 | photo of the tray |
| everything else | assumed 2 | even split | **nothing** |

Every photographed tray is two lanes, so two is a supported default. The first
lanes hold 18, 17, 16, 16, 16 and 20 cards, so there is no constant to derive;
each was measured. Unmeasured boxes split evenly, which is a neutral guess
rather than a confident wrong answer.

A pattern worth noting across Menagerie and Plunder: a big **non-Supply** pile
gets its own compartment mid-tray rather than an alphabetical place -- Horse
in one, Loot in the other -- the same treatment the base cards get, because
30 Horses and 30 Loot need a deep slot. The landscape stacks are labelled at
block boundaries: TRAITS and EVENTS in Plunder, EVENTS and WAYS in Menagerie,
PROPHECIES and EVENTS in Rising Sun.

## First edition trays order differently

A photo of German **1st edition** Dominion, Intrigue and Seaside inlays shows
a different rule: **by cost, then alphabetically within each cost**. All 24
base-game cards fit that sequence exactly, every cost group alphabetical,
flowing $2-$4 down the first lane and $5-$6 down the second.

Two readings that differ in both edition *and* language cannot say which
mattered, which is why the English photos were needed. What a translation
changes is the *sequence*, since alphabetical order differs per language; a
*rule* survives translation.

The tempting conclusion -- 1st edition sorts by cost, 2nd edition by name --
is wrong. **Renaissance has only ever had one edition and sorts by name.** So
the division is not edition but era: the original 2008-09 printings sorted by
cost, and everything modern sorts alphabetically. Three English trays now
agree on alphabetical: Dominion 2E, Seaside 2E and Renaissance.

Both conventions are offered as orderings in the app, and neither is invented.

## What could not be verified

- **The other expansion inlays.** The Prosperity, Plunder and Empires
  rulebooks reproduce card art rather than their inlay. Scoring every content
  stream for "looks like an inlay" -- many distinct card names drawn as short
  labels in a couple of x positions -- finds nothing above 12 names at low
  label density in those three, against 33 names at 0.90 density for the
  Dominion 2E inlay page. There is no inlay in them to extract.
- Because 2nd edition trays are alphabetical in both boxes that could be
  checked, the A-Z default is evidence-based rather than a placeholder. It is
  still only two boxes.
- **Third-party and big-box storage.** Inserts differ widely — Feldherr
  advertises 3 holders of 27 slots, Folded Space uses stacked trays, printable
  designs store cards flat in 3 columns. This is exactly why lanes, fill
  direction and slot order are per-box settings rather than constants.

## What shipped

One ordering rule applies to the whole collection, because the point is to
sort the shelves once and have the app agree rather than to model each box's
quirks. The choices are **A to Z** (what 2nd edition trays do, and the
default), **by cost then A to Z** (what 1st edition trays do), and **match the
factory tray where known** (the reconstructed Base 2E layout, A-Z elsewhere).

Within a box the kingdom piles come first, then each landscape stack, then the
shared piles -- base cards, Ruins, Boons -- which is how the factory trays
keep base cards in their own slots rather than in the alphabetical run.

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
