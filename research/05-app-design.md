# Proposed design

## Data model

```
Card        name, types[], purpose, cost{coins,potion,debt,extra}, set,
            editions[], quantity, image, instructions
Collection  ownedSets: [{set, edition}]        -- persisted
BoxMap      boxes: [{ name, ordering, slots: [{index, label, pileName}] }]
Board       the *choices*: kingdomCards[10], landscapes[], extraPiles{},
            traits{trait→pile}, obelisk, ally, prophecy, druidBoons,
            blackMarketDeck, useColony, useShelters
Game        the *resolved setup*: basicPiles[], kingdomPiles[],
            nonSupplyPiles[], landscapes[], materials[], setupInstructions[],
            players
Session     kingdoms: Game[], plus the pick list derived from BoxMap
```

The `Board` / `Game` split is the key decision: a Board is small, shareable and
re-rollable; a Game is derived from it. Re-rolling one pile = edit the Board,
re-derive. A shareable permalink is just the Board serialised — copy
`dominion-setup`'s query-string format:

```
?players=4&kingdom=bridge,clerk,…&landscapes=baths,way-of-the-mouse&bane=moat&colony=on
```

A multi-kingdom session is then just several of those.

## Generation pipeline

Implement the 9 steps from [01-kingdom-rules.md](01-kingdom-rules.md) §6.
For M kingdoms, run step 1 for all M **jointly** so cross-kingdom uniqueness can
be enforced, then run steps 2–9 per kingdom independently.

Seeded RNG, so a session is reproducible from a seed.

## Screens

1. **Collection** — tick owned expansions and editions. Once, persisted.
2. **Box map** — the boxes and their slot order. Seed from "one box per
   expansion, alphabetical"; allow drag-reorder, renaming, merging boxes, and
   moving a pile between boxes. Once, persisted.
3. **Generate** — how many kingdoms; player count per kingdom; max landscapes;
   unique-piles-across-kingdoms toggle; bans; per-expansion quotas; requirements.
4. **Pick list** — the money screen. Grouped by box, ordered by slot, each row
   `☐ Card name → K1, K3`. Big type. Checkboxes persisted so you can put the
   phone down. *(A "teardown" toggle was built and later removed -- see
   03-box-mapping.md.)*
5. **Kingdom N** — the per-table card: 10 piles with cost/set, landscapes,
   Ally/Prophecy, Trait attachments, extra and non-Supply piles, base-card counts
   for *that* table's player count, mats/tokens, verbatim `Setup:` lines.
6. **History** — past sessions, re-openable by code.

Print stylesheet for 4 and 5 — some groups will want paper.

## Stack

Match the existing house pattern in this repo (guitar, acab-sort,
ad-infinitum, terraformingmars): a tiny dependency-free Node static server plus
a single-page app, state in `localStorage`. No build step, no framework, no
database. The whole rules engine is pure functions over the JSON — it can run
client-side, which means the app works offline at the table on a phone.

```
dominion-kingdom-builder/
  server.js            tiny static server + /healthz
  package.json         start + deploy scripts
  public/
    index.html
    app.js             UI
    engine.js          Board → Game, the 9 steps
    picklist.js        (kingdoms, boxMap) → ordered pick list
  data/cards/*.json    vendored from sgraaf/dominion-setup
  deploy/
    deploy.sh
    dominion.service
  research/            these notes
```

## Deploy

Same pattern as the other projects on the box — rsync over ssh, systemd unit,
health check:

- Host: `root@206.189.177.24` (already the target in `../deploy/deploy.sh`)
- App dir: `/opt/dominion-kingdom-builder`
- Service: `dominion`
- **Port: 8099** — guitar holds 8098. The deploy script refuses to start if
  something else already owns the port, so this is safe to just try; override
  with `PORT=<port> npm run deploy`.

`deploy/deploy.sh` can be copied from `../deploy/deploy.sh` almost verbatim —
change `SERVICE`, `APP_DIR`, `PORT` and the rsync include list.

## Build order

1. Vendor the card JSON; write the loader and verify counts (498 Kingdom piles).
2. `engine.js` steps 1 + 9 — draw 10 cards, compute pile sizes. Usable already.
3. Per-kingdom view.
4. Box map + pick list. **This is the thesis — get here fast.**
5. Multi-kingdom: joint draw, uniqueness, per-table base-card split.
6. Steps 2–8: extra piles, non-Supply, Ally/Prophecy, Traits, mats, setup lines.
7. Bans, quotas, requirements, history, re-roll-one-pile.
8. Deploy script + print styles.

Step 6 is the long tail of correctness; steps 1–5 are the product. Don't do them
in the other order.

## Open questions for Dan

1. **Which expansions do you actually own, and which editions?** Changes the
   dataset and the default box map.
2. **How are they stored right now** — in their own boxes with the inlays, or
   consolidated into big boxes? And **what shape is each box**: how many lanes,
   and do the piles run down the lanes or across? This is what the box view
   draws, so it is the one answer that most changes how useful the tool is.
3. ~~How many base-card sets do you have?~~ **Answered:** nobody owns more than
   one. No shortage warning; just show the per-table split.
4. **Typical use** — two tables at one event, or generating a batch of kingdoms
   up front for a whole evening? Changes whether the pick list is one walk or a
   per-round thing.
