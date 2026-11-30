# Card data: where to get it

## The content, by the numbers

Counted from the `dominion-setup` dataset (17 sets, current to Rising Sun):

**855 card records total** — 498 Kingdom piles, 193 landscapes, 101 mixed-pile
cards, 39 non-Supply, 12 basic, 12 status.

| Set | Kingdom | Landscapes | Mixed-pile | Non-Supply |
| --- | --- | --- | --- | --- |
| Base | 32 | – | – | – |
| Intrigue | 32 | – | – | – |
| Seaside | 35 | – | – | – |
| Alchemy | 12 | – | – | – |
| Prosperity | 34 | – | – | – |
| Cornucopia & Guilds | 34 | – | – | 11 |
| Hinterlands | 35 | – | – | – |
| Dark Ages | 35 | – | 18 | 3 |
| Adventures | 30 | 20 | – | 8 |
| Empires | 24 | 34 | 18 | – |
| Nocturne | 33 | – | 24 | 15 |
| Renaissance | 25 | 20 | – | – |
| Menagerie | 30 | 40 | – | 1 |
| Allies | 31 | 23 | 24 | – |
| Plunder | 40 | 30 | 15 | 1 |
| Rising Sun | 25 | 25 | – | – |
| Promo | 11 | 1 | 2 | – |

Landscapes by type: **Event 79, Rising Sun Prophecy 15, Ally 23, Landmark 21,
Project 20, Way 20, Trait 15**.

Sets with second editions (which changes what a collection contains): **Base,
Intrigue, Seaside, Prosperity, Cornucopia & Guilds, Hinterlands**. The dataset
tags every card with `editions: [1]`, `[2]` or `[1, 2]`, which is exactly what's
needed to model "I own Seaside 2E".

Nothing appears to have been released after Rising Sun (2024-08).

## Recommended source: `sgraaf/dominion-setup`

<https://github.com/sgraaf/dominion-setup> — a Python library + CLI. One JSON
file per set under `src/dominion_setup/data/cards/`.

**Why this one:** it's the only source checked that is (a) complete through
Rising Sun + promos, (b) edition-aware, (c) actively maintained (latest commit
2026-11-15), and (d) already models the hard parts — purposes, mixed piles,
non-Supply piles, Potion/Debt costs.

Schema, verbatim from the data:

```json
{
  "name": "Young Witch",
  "types": ["Action", "Attack"],
  "purpose": "Kingdom Pile",
  "cost": { "coins": 4 },
  "set": "Cornucopia & Guilds",
  "editions": [1, 2],
  "quantity": 10,
  "image": "Young Witch.jpg",
  "instructions": "+2 Cards\nDiscard 2 cards. …\n-----\nSetup: Add an extra Kingdom card pile costing $2 or $3 to the Supply. Its cards are Banes."
}
```

- `purpose` ∈ `Basic | Kingdom Pile | Landscape | Mixed Pile Card | Non-Supply | Status`
  — this one field does most of the work of deciding what's drawable.
- `cost` ∈ `{coins?, potion?, debt?, extra?}` — handles `$2P`, `8D`, `$4+`.
- `instructions` carries the `Setup:` line after a `-----` separator, so the
  conditional-setup rules are derivable from the data (41 cards have one).
- `image` is a bare filename; **no images ship with the repo** and no image URLs.

**Licence: GPL-3.0.** Fine for reading the data and reimplementing the rules from
the rulebooks; a problem if we vendor its code into a non-GPL app. Plan: take the
JSON as a starting dataset, keep our own rules engine written from the rulebook
text (see [01-kingdom-rules.md](01-kingdom-rules.md)), and credit the repo.

Its `generator.py` is worth reading once as a correctness reference — it encodes
the full 9-step pipeline, the `EXTRA_PILE_RULES` table and the `COMPANION_CARDS`
table. Our rules doc already captures both.

## Alternatives considered

| Source | Verdict |
| --- | --- |
| [Fabian-Balzer/Randomkingdominion](https://github.com/Fabian-Balzer/Randomkingdominion) | Rich CSV (~40 cols) with `IsLandscape`, `ParentPile`, `ImagePath`, `WikiLink`, plus per-card engine-quality ratings. Active (2026-11). **But** card data is CC BY-NC-SA 3.0 and requires an attribution notice in the UI of derivatives. Useful for the *quality* ratings if we ever want "guarantee a village/draw"; read the licence first. |
| [KLongmuir/dominion-card-data](https://github.com/KLongmuir/dominion-card-data) | MIT, clean, but stale (2022) and missing Allies / Plunder / Rising Sun. |
| [DominionStrategy Wiki](https://wiki.dominionstrategy.com) | The canonical reference, but served behind an Anubis JS proof-of-work bot check — not fetchable programmatically. |
| Miraheze mirror | Accessible but a stale ~Oct 2024 snapshot, and content is template/Lua-generated. Per-set `Module:` pages expose a clean `cards` name list via `/w/api.php`, but no costs or types. Not worth it. |
| [cypressf/dominion](https://github.com/cypressf/dominion) REST API | Hosted endpoint likely dead; old card set. |

## Card images

No good free source turned up. Options: ship no images (text-only pick lists —
arguably better for scanning a box anyway), or let the user drop in an image
folder keyed by the `image` filename. **Recommendation: launch text-only.** The
pick list is read at arm's length while rummaging in a box; big legible type
beats thumbnails.

## Bottom line

Vendor `dominion-setup`'s JSON as `data/cards/*.json`, write our own loader and
rules engine from the rulebooks, no images at v1.
