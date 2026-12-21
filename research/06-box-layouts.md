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

> Those two token slots were noted here and then not modelled, which is what
> later pushed the Projects stack into the middle of the box. The tray was
> re-photographed and re-measured with every compartment counted -- see
> [Renaissance again](#renaissance-again-counting-the-compartments-that-hold-no-cards)
> below. The real shape is 18 and 18.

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

### A seventh tray: Empires, and a prediction that held

A photo of the **Empires** tray ([`trays/empires.jpg`](trays/empires.jpg)),
taken after the lane-foot rule below was already shipped -- so for once the
estimate was on record before the ground truth arrived.

Two lanes, **17 and 10**, alphabetical down the first then the second. What
it settles:

- **Landmarks ends lane 1, Events ends lane 2.** The estimate had said
  exactly that, including which of the two goes last, which had been the
  weakest guess in the whole rule.
- **The lane split was right too**: the 17-then-the-rest estimate gives
  17 / 10, and the tray is 17 / 10.
- **Castles is not in the alphabetical run.** It is third alphabetically and
  the estimate put it near the head of lane 1; the tray puts it ninth in lane
  2, in a block of its own with blank compartments either side. That is the
  Horse and Loot treatment -- a pile of eight different Victory cards needs
  the depth -- and it is the one thing the estimate got wrong.

So the pattern from Menagerie and Plunder now has a third instance, and it is
worth stating as a rule even though nothing acts on it yet: **a pile that is
physically bigger than a normal one leaves the alphabetical run and takes a
compartment of its own.** Horse, Loot, Castles. There is no way to tell from
the card data alone which piles those are, so it stays an observation rather
than something the estimator can apply.

The tray also prints compartments the model ignores, consistent with the
other boxes: **VP tokens** at the foot of the first block in lane one, **Debt
tokens** in the same place in lane two, and several blank banners around
Castles. The randomizer compartment is modelled, and here it was seen rather
than derived -- the Dominion card back is in the photo, between Wild Hunt and
the Castles block.

### An eighth tray: Hinterlands 2E, and the estimate's best showing

A photo of the **Hinterlands 2nd edition** tray
([`trays/hinterlands-2e.jpg`](trays/hinterlands-2e.jpg)). Two lanes, **17 and
10**, all 26 piles strictly alphabetical down the first then the second.
Nothing leaves the run -- no base cards, no oversized pile, and the box has no
landscapes to stack.

The estimate had **26 of its 27 slots already right**: every pile in the
correct lane in the correct order, and the right lane split. The only thing
the photo moved was the randomizer compartment, which the derived position
put between Tunnel and Weaver and which really sits two slots lower, between
Wheelwright and Witch's Hut.

That is what a box with no awkward piles looks like, and it is the strongest
evidence yet that plain alphabetical plus a 17-slot first lane is the right
default. It also means two of the three boxes photographed most recently
(this and Empires) were predicted almost exactly, and the misses were both
about *where a particular thing sits*, never about the overall shape.

#### The compartment is now ten trays deep

Ten trays have a randomizer compartment whose position was seen rather than
derived:

| Depth down lane 2 | Trays |
| --- | --- |
| 0.53 | Menagerie |
| 0.55 | Plunder |
| 0.56 | Allies |
| 0.67 | Prosperity 1E |
| 0.70 | Intrigue 1E, Empires |
| 0.73 | Renaissance, Rising Sun |
| 0.80 | Hinterlands 2E |
| 0.82 | Seaside 2E |

Every depth there is measured down a lane of *card* slots plus the one
compartment, which is the lane the estimator produces and so the only
like-for-like comparison. Renaissance has since been re-measured with its
token, cube and blank compartments too (see below); counted that way its
randomiser sits at 0.50 of an 18-deep lane. The constant is not refitted on
that figure, because no estimated lane contains those compartments.

The constant is now **0.73**, which is the value that fits those ten best:
exact on five of them and eleven slots out in total, against the median
0.70's three and twelve, and the 0.64 this started as, which was never exact
and thirteen out.

Worth being clear that 0.73 is *chosen to fit* rather than derived, which the
earlier medians were not -- one parameter against ten observations is a mild
risk, not none, and a new tray can move it. Most of the remaining error is in
the two longest lanes, Plunder's 22 and Menagerie's 17, and both of those are
measured anyway.

The band 0.52-0.82 is a test. A new tray outside it means rederiving the
constant, not widening the test.

### A ninth tray: Allies, and the lane the rule cannot call

A photo of the **Allies** tray ([`trays/allies.jpg`](trays/allies.jpg)). Two
lanes, **17 and 16**, all 31 piles alphabetical down the first then the
second. The estimate had the split right and every pile in the right order.

What it got wrong is which lane the stack goes in. **The Allies stack ends
the first lane**, and the estimate put it at the foot of the second.

That matters because it is the second tray with exactly one landscape stack,
and the two disagree:

| Tray | Its one stack | Lane |
| --- | --- | --- |
| Renaissance | Projects | foot of lane 2 |
| Allies | Allies | foot of lane 1 |

So for a single stack the lane is a coin flip on the evidence available, and
the rule stays as it is -- it claims *a lane's foot*, which both trays agree
on, and takes the second lane because that is where appending lands. Nothing
here justifies changing that; it justifies writing down that it is arbitrary.
Both positions are tests, so if a third single-stack tray ever breaks the
tie, the failure will say so.

The compartment sits ten slots down a sixteen-slot second lane, depth 0.56,
which is the third shallowest of the ten seen.

### The base tray, finally photographed

Dominion 2E was the one layout reconstructed rather than seen: pulled out of
the rulebook's inlay artwork by tracking PDF text positions, with the
randomizer compartment *inferred* from a 24pt gap against a 6.1pt norm rather
than read off a label. A photo now exists
([`trays/base-2e.jpg`](trays/base-2e.jpg)).

**The reconstruction was right, all 34 slots of it** -- lanes of 18 and 16,
the kingdom cards alphabetical within each lane, the base cards in their own
wider slots, Gardens parked with the Victory cards. And the inferred
compartment is exactly where it was placed, between Witch and Workshop. An
inference drawn from whitespace in a PDF turned out to be a real slot.

Two things the artwork analysis missed, now measured off the photo: there are
compartment walls before **Silver** and before **Gold**. Scanning the label
rows, the steps into them are 133px and 143px against local norms of ~94px --
1.41x and 1.51x, over the same 1.4x line the other seven walls were found
with. Both are large piles, 40 Silvers and 30 Golds, so a deep slot is what
you would expect; the artwork's own step analysis simply did not flag them.

That also promotes Base 2E's compartment from inferred to seen, making eleven
whose position is known. 0.73 still fits them best (exact on five, thirteen
slots out in total), so the constant is unchanged.

### Renaissance again, counting the compartments that hold no cards

The Renaissance tray was the third one measured, and the note above records
the shape honestly enough -- "16 cards / 9, with the first lane also holding
slots for Coin Tokens and Wooden Cubes". What it did not do was *model* those
two slots. The layout listed 27 card slots against a declared lane of 16, so
the second lane ran out after eleven cells, and the renderer, which pads a
short lane at its foot, stacked five empty cells below the Projects stack.
The Projects therefore floated two-thirds of the way up a lane the tray ends
in the bottom corner, next to the wooden cubes. That is the misalignment, and
it was never a sorting error: it was a tray drawn shorter than it is.

A second photo ([`trays/renaissance.jpg`](trays/renaissance.jpg)) settles it.
Reading the label rows off the inlay strip -- brightness profiled down each
column, runs over a threshold taken as labels -- gives eighteen rows, paired
across the two lanes:

| Row | Lane 1 | Lane 2 |
| --- | --- | --- |
| 1-6 | Acting Troupe .. Flag Bearer | Scepter .. Spices |
| 7 | Coin tokens | *blank, purple* |
| 8-11 | Hideout, Improve, Inventor, Lackeys | Swashbuckler, Treasurer, randomizers, *empty* |
| 12-17 | Mountain Village .. Research | Villain, then five *blank* scrolls |
| 18 | Wooden cubes | Projects |

**The four compartment walls run straight across both lanes** -- above rows
7, 8, 12 and 18 -- which no other measured tray does so cleanly. Edge-to-edge
gaps between labels within a compartment run 25-52px in lane one and 31-46px
in lane two; the four walls measure 61/193/153/84 and 72/159/151/80. Nothing
else comes close, so the walls are not a judgement call here.

Three of the unnamed compartments are worth a word:

- **The purple scroll at row 7 of lane 2.** The inlay prints a coin ornament
  and no text, but it is tinted purple, it sits in the token row facing
  "Coin tokens", and purple is Renaissance's colour for Villagers. Modelled
  as the villager tokens and flagged with `estimatedSlots`, so the box view
  marks it as read off the artwork rather than off a word.
- **Row 11 of lane 2**, under the randomizers, is simply empty. It is inside
  the same compartment as rows 8-10, so the wall goes below it.
- **Rows 13-17 of lane 2** are five blank scrolls, gold then four parchment,
  each with a coin ornament and nothing written. In this box they are empty.
  They are left blank in the model too, rather than guessed at.

This needed a small piece of new vocabulary: a slot that is a compartment but
carries no name (`BLANK_PREFIX`, `"\u00b7 \u00b7 "`). It keeps the component
prefix, so everything that already knows compartments are not piles keeps
working; the renderer just draws it as an empty cell. Six of them are what
make the two lanes eighteen deep and put the Projects in the corner.

The lesson generalises. **Every tray measured before this one was measured
for its card slots only.** Seaside 2E, Rising Sun, Menagerie and Plunder are
all drawn without their token and cube compartments, so each is probably a
row or two short, with whatever sits at the foot of a short lane floating. If
another one looks wrong at the bottom, this is the first thing to check.

### Estimating the trays nobody has photographed

The boxes are the same moulding, so an estimate should be worth drawing. The
rule, derived from the six measured trays rather than invented:

- two lanes;
- a standard box fills the first lane to **17** before starting the second;
- an oversized box (more than 34 slots, like Plunder) splits evenly;
- a small box splits evenly too, since filling to 17 would leave lane two
  empty, which no tray looks like.
- the landscape stacks go at the **foot of a lane**, one per lane, after the
  card piles -- see below.

Checked against the measured trays it is **exact on four of six and one slot
out on the other two** (Base 17 vs 18, Renaissance 17 vs 18). An even split is
out by up to three. Both facts are tests, so the rule cannot quietly decay.

Every photographed tray also has a compartment for the randomizer and divider
cards, so every box gets one -- including the estimated ones, and including
Dominion, whose rulebook artwork labels no such slot but leaves a 24pt gap
before Workshop against a 6.1pt norm. That position is marked in the layout as
estimated rather than measured.

The Collection page labels each owned set **tray layout from a photo** or
**tray layout estimated**, so it is obvious which boxes are worth photographing.

### Where the landscape stacks go in an estimated box

Sorting the stacks inline with the card piles put them wherever the alphabet
dropped them, and that disagreed with every tray that has been photographed.
The six measured trays that hold stacks place them like this:

| Tray | Stacks | Position |
| --- | --- | --- |
| Renaissance | Projects | foot of lane 2 |
| Allies | Allies | foot of lane 1 |
| Menagerie | Events, Ways | foot of lane 1, foot of lane 2 |
| Rising Sun | Prophecies, Events | foot of lane 1, foot of lane 2 |
| Empires | Landmarks, Events | foot of lane 1, foot of lane 2 |
| Plunder | Traits, Events | slot 14 of 22, in **both** lanes |

Eight of the ten stacks sit at a lane's foot, the other two at a matching
block boundary in the one oversized box -- and **no tray puts two stacks in
the same lane**. So an estimated box now lays its card piles out first and
hangs the stacks off the ends of the lanes.

Replayed against those six trays as though they had never been measured:

| Tray | Inline sort (old) | Lane feet (new) | Measured |
| --- | --- | --- | --- |
| Renaissance | foot of lane 2 | foot of lane 2 | foot of lane 2 |
| Menagerie | lane 2, slots 14 and 15 of 16 | **exact** | feet of both lanes |
| Empires | both at the foot of lane 2 | **exact** | feet of both lanes |
| Rising Sun | both at the foot of lane 2 | right lanes, swapped | one per lane |
| Allies | foot of lane 2 | foot of lane 2 -- wrong lane | foot of lane 1 |
| Plunder | both at the foot of lane 2 | right lanes, wrong depth | slot 14 of both |

Exact on three of six, never worse than the old rule anywhere, and better on
four. Both are tests. Allies is the one where old and new agree and both are
wrong, because with a single stack there is nothing for the rule to
distribute -- see below.

Empires is the honest test of the lot, because the rule shipped before the
photo existed. It predicted the lane split, both lane feet and which stack
goes last, and got all three right; the only thing it missed was Castles
leaving the alphabetical run.

Which stack heads lane one is still the weakest part: Rising Sun, Plunder and
Empires keep Events for the last lane and Menagerie does not, so "Events goes
last" is three out of four. Thin, and written down as thin, but it beats
alphabetical order, which is one out of four. For a box with only *one*
stack the question is different and the evidence is split two ways -- see the
Allies section.

Only one shipped box still moves because of this rule. **Adventures** had its
Events stack at slot 11 of a 20-slot lane with the nine Traveller piles below
it -- the thing that looked wrong -- and it now ends the lane. Empires was
the other, and has since been photographed, so it follows its own tray.
Allies and Promo have a single stack that already landed at a foot.

### What is actually known

| Box | Lanes | First lane | Source |
| --- | --- | --- | --- |
| Dominion 2E | 2 | 18 | rulebook inlay artwork, confirmed by photo |
| Seaside 2E | 2 | 17 | photo of the tray |
| Renaissance | 2 | 18 | photo of the tray, re-measured with its token, cube and blank compartments |
| Rising Sun | 2 | 16 | photo of the tray |
| Menagerie | 2 | 16 | photo of the tray |
| Plunder | 2 | 20 | photo of the tray |
| Empires | 2 | 17 | photo of the tray |
| Hinterlands 2E | 2 | 17 | photo of the tray |
| Allies | 2 | 17 | photo of the tray |
| Dark Ages | 2 | 20 | photo of the tray |
| Adventures | 2 | 18 | photos of the tray |
| everything else | assumed 2 | even split | **nothing** |

Unmeasured boxes also follow the lane-foot rule for their landscape stacks,
which is derived from the trays above rather than seen in the box itself.

Every photographed tray is two lanes, so two is a supported default. The first
lanes hold 18, 17, 16, 16 and 20 *cards* -- 18 compartments in Renaissance's
case, once the tokens and cubes are counted -- so there is no constant to
derive; each was measured. Unmeasured boxes split evenly, which is a neutral guess
rather than a confident wrong answer.

A pattern worth noting across Menagerie and Plunder: a big **non-Supply** pile
gets its own compartment mid-tray rather than an alphabetical place -- Horse
in one, Loot in the other -- the same treatment the base cards get, because
30 Horses and 30 Loot need a deep slot. The landscape stacks are labelled at
block boundaries: TRAITS and EVENTS in Plunder, EVENTS and WAYS in Menagerie,
PROPHECIES and EVENTS in Rising Sun.

### A tenth photo: Dark Ages, and the first tray that is not a sort

A photo of the **Dark Ages** tray ([`trays/dark-ages.jpg`](trays/dark-ages.jpg)).
Two lanes, **20 and 19**, and for the first time the lanes are not one
alphabetical run with a few piles parked elsewhere. Read off the label strip:

| Block | Lane 1 | Lane 2 |
| --- | --- | --- |
| 1 | Altar .. Counterfeit (8) | Pillage .. Squire (8) |
| 2 | Cultist, Death Cart, Forager | Hermit/Madman, Urchin/Mercenary, Rats, Shelters |
| 3 | Ruins | |
| 4 | Fortress .. Mystic (8) | randomizers, Storeroom, Vagrant, Wandering Minstrel, Feodum, Knights, Spoils |

The middle blocks are the piles with something to hand out: Cultist, Death
Cart and Forager next to the Ruins they give or use, Hermit and Urchin
holding their Madman and Mercenary, Rats beside Shelters. Feodum and Knights
drop to the foot of lane two with Spoils. Walls are the label steps over the
1.4x line, as before: 95 and 114px into block 2 against a ~63px norm, 121
and 142px either side of Ruins, 139px before the randomizers.

Two things worth noting. Madman and Mercenary share a label with their
owner, the way Renaissance prints Artifacts on theirs, so they are no longer
slots of their own. And lane two's last block spreads seven labels over the
depth of lane one's eight; nothing is printed in the spare space, so no
blank compartment is drawn and the lane is padded at its foot.

The randomizer compartment sits 12 of 19 down lane two, depth 0.63 -- inside
the 0.52-0.82 band, so the constant is not refitted. The estimate would have
had the 17-slot first lane wrong by three; that is the first standard box to
go past 18, and it is because a 50-card Ruins pile takes a compartment of
its own.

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
  rulebooks reproduce card art rather than their inlay. (All three trays have
  since been photographed instead.) Scoring every content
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

### Adventures: randomizers in the first lane, Events mid-lane

Photos of the **Adventures** tray ([`trays/adventures.jpg`](trays/adventures.jpg)),
label strip and compartments both visible. Three blocks a lane:

| Block | Lane 1 | Lane 2 |
| --- | --- | --- |
| 1 | Amulet .. Distant Lands (6) | Messenger .. Raze (6) |
| 2 | randomizers, Dungeon, Duplicate, Gear, Giant | Relic, Royal Carriage, Events |
| 3 | Guide .. Page, then Page's upgrades | Storyteller .. Wine Merchant, Peasant, then Peasant's upgrades |

Each Traveller line's upgrades (Treasure Hunter, Warrior, Hero, Champion;
Soldier, Fugitive, Disciple, Teacher) share one bin labelled "Page Upgrades"
or "Peasant Upgrades". The bin is a slot of its own, the way a landscape
stack is: the pick list lights up "Page upgrades" and names the cards to take
out of it. Lane 2 also has two spaces the mat leaves unlabelled: an empty
one beside the randomizers, and the extra depth of the Events compartment,
which is level with Gear and Giant. Both are drawn blank, so the lanes are
18 / 18 and the two upgrade bins line up at the foot, as they do in the box.

Two rules break here. The randomizers are in the **first** lane, six piles
down -- every other photographed tray has them in the last lane -- so
Adventures is exempt from the depth-band check rather than refitting the
lane-2 constant. And the Events stack is mid-lane rather than at a lane's
foot; the foot rule stays for estimated boxes, since it still holds for every
other tray.
