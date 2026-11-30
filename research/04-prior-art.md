# Prior art

Short version: there are many randomizers, they're all good at choosing cards,
and **not one of them helps you find the cards or build more than one kingdom at
a time.** That's the gap.

## Web

| Tool | Notable features | Gap |
| --- | --- | --- |
| [dominionrandomizer.com](https://dominionrandomizer.com) | Configurable kingdom + addon counts, min/max quotas per expansion, exclude specific cards, history of generated and played games, targeted re-roll of a single pile | Single kingdom; no physical retrieval support |
| [Random KingDominion](https://github.com/Fabian-Balzer/Randomkingdominion) (Streamlit) | Best-in-class *quality* control: ban/force card-shaped objects, like/dislike weights, required kingdom qualities (village, draw, trashing…), a "kingdom oracle" showing engine qualities and setup components, CSO database | Single kingdom; no box/pick-list concept |
| [Randominion](https://game-solver.com/randominion/) | Custom Black Market deck sizes, attack-count controls | Single kingdom |

## Native apps

- **DominGen** (iOS, ~4.9★/1.6K) — won't repeat cards until it exhausts options,
  handles special-setup cards, saves and shares setups.
- **Dominion Randomizer** (Android) — blacklisting, per-type likelihood tweaks,
  20 save slots, card images.
- **Dominion Kingdom Randomizer** (LazyTools, Android) — cost balancing, "forced
  engine" kingdoms, first-player wheel.
- **Dominion Minion** — companion app, not a game.

A recurring complaint across reviews: card lists go stale when new sets release.
Keeping the dataset in a plain JSON file we control avoids that.

## Features worth stealing

1. **Re-roll one pile** without regenerating the kingdom (dominionrandomizer).
   Cheap to implement if the generator is `Board → Game`: swap one card, re-derive.
2. **Per-expansion quotas** — "at least 2 from Seaside", "no more than 3 from
   Menagerie". Good for groups learning a new box.
3. **Kingdom requirements** — guarantee +Buy / +Action / draw / trashing / an
   attack. The reference implementation does this by regex over the card text,
   which is crude but works.
4. **Bans and likes/dislikes** — persisted per household. Every group hates
   Possession.
5. **History + a shareable code.** `dominion-setup` encodes a whole board as a
   query string (`players=4&kingdom=bridge,clerk,…&bane=moat&colony=on`), which
   doubles as the permalink and the "replay that game" feature. Worth copying
   wholesale as the URL format.
6. **"Won't repeat until exhausted"** (DominGen) — nicer than pure random for a
   group that plays weekly.

## Features deliberately *not* worth it at v1

- Card images (see [02-card-data.md](02-card-data.md)).
- Online-play integration.
- Win-rate / ranking tracking.
- Anything resembling an actual game engine.

## What makes this tool different

1. **N kingdoms in one pass**, with cross-kingdom pile de-duplication and a
   base-card split across tables.
2. **A box map** of the user's own storage, and a pick list in physical slot
   order that says which kingdom each pile goes to.
3. **A per-kingdom card** each table can take away.
