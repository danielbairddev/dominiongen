# Dominion Kingdom Builder

A tool for building **several Dominion kingdoms at once** and physically pulling
the cards fast.

## Thesis

Existing randomizers all stop at "here are 10 card names". The slow part isn't
choosing the kingdom — it's walking the boxes and finding the cards. So the two
things that actually matter:

1. **Per-kingdom breakdown** — each table sees only the kingdom it's setting up.
2. **Multi-kingdom at once** — generate N kingdoms in one pass, then show where
   every pile physically sits, colour-coded by which kingdom (K1, K2, …) it
   goes to.

One walk down the boxes instead of N walks.

The **box view** draws each box from above as a grid of slots in physical order
and lights up the ones to pull. You're looking at a picture of your own box with
the answers highlighted, not reading names off a list and then hunting for them.
Slots you don't need stay dim and in place, so you can count along the lane. A
pile two tables both want gets a split colour band. Tap a slot to tick it off.
There's a plain ordered **list** view too, on the same toggle.

Every slot carries its **set symbol** — the real one printed on the card — so a
mixed box is still readable. Landscapes are stored the way they actually sit in
the box: one stack per type, so the slot says "Ways" and names the one to pull
out of it, rather than giving all 20 Ways a slot of their own.

The Base box layout is not a guess: it was reconstructed from the official
Organizing Inlay artwork in the rulebook. Two lanes, 18 slots then 15. See
[research/06-box-layouts.md](research/06-box-layouts.md).

## Running it

```bash
npm start
```

Then open <http://localhost:8099>. No dependencies, no build step. Your own
state lives in `localStorage`, and the rules engine runs client-side, so it works
offline on a phone at the table.

```bash
npm test
```

Assertions checking the engine against the rules spec.

```bash
npm run warm-art
```

Pre-fetches the card artwork so nobody waits at the table. Resumable: it skips
anything already cached, so a stopped run picks up where it left off and a
re-run after a new expansion only fetches what's new. `-- --all` widens it from
Kingdom piles to landscapes, non-Supply piles and basics.

## How to use it

The home screen is two buttons: **Generate** and **Settings**. The ☰ button
at the top left opens a sidebar with the screens: **Generate**, and once
something is generated, **Pick list** and **Play**, with Settings at the foot. The bar it sits in slides away as you
scroll down and comes back as soon as you scroll up.

1. **Settings** — tick the boxes you own, and which edition. Once.
   **Dan's collection** is a one-click preset for the shelf this was built
   for: Base, Seaside and Hinterlands (2nd), Empires, Renaissance, Menagerie,
   Allies, Plunder and Rising Sun. **Ian and Skye's collection** is Base (2nd),
   Intrigue and Prosperity (1st), Dark Ages, Adventures and Menagerie. The generation options live here too
   (landscape count, guarantees, no repeated piles, a seed), along with the
   box layout editor, which is hidden by default since the shipped tray
   layouts already match the factory boxes. Turn it on if your cards are
   arranged differently: rename and reorder boxes, set how many lanes each
   has, and move piles between them.
2. **Generate** — pick how many kingdoms and press Generate; it opens
   straight onto the pick list.
   It does **not** ask how many are playing: the base-card table gives every
   count at once, so a table of three and a table of five read different
   columns of the same sheet instead of regenerating. The only piles that
   change are the Victory ones, and the base-card table prints both numbers.
3. **Pick list** — box view or list, whichever you prefer. Every box you
   own gets a heading even when there is nothing in it, because "nothing from
   this one" is the answer that stops you opening it to check. Ticks survive a
   refresh, and **Tiny link** shares the setup. Copper through Curse are
   dimmed, since they are out every game; Potion, Platinum, Colony, Ruins and
   Shelters still light up, because those are conditional. **Base cards**
   lights the lot if you want them listed. The same list, walked in reverse,
   is the put-away list.
4. **Play** — every card's rules text in one place, for reading mid-game.
   Each kingdom opens with its **Setup** (starting deck, mats and tokens,
   and the setup rules some cards bring), and has a **Re-roll kingdom**
   button.
   Search by name or wording, and the filter row answers the question that
   actually comes up: who has +Buy? The counts come from the same predicates
   the generator uses to guarantee them.

   Cards are tinted by type the way the cards themselves are coloured, so
   scanning for "what's the Duration here" doesn't mean reading every type
   line. A card carrying two colours is striped, because that is how it is
   printed: Stowaway is half orange, half blue. Action is dropped when a
   Duration, Reaction, Night or Reserve replaces it, which is why Moat is
   simply blue while Mill really is half grey, half green.

   Mixed piles are broken open here. "This pile starts with 4 copies each of
   Battle Plan, Archer, Warlord and Territory" tells you nothing about what
   those four do, so each one gets its own entry, in pile order — cheapest on
   top for the Allies and split piles, and said to be shuffled for Knights,
   Ruins, Boons and Hexes. Piles of more than five start collapsed.

## What it handles

The full setup pipeline, not just the 10 names — see
[research/01-kingdom-rules.md](research/01-kingdom-rules.md):

- Pile sizes by player count, including the 5–6 player Province counts, split
  piles, Knights, Castles, Ruins and Loot.
- Platinum/Colony and Shelters as the proportional coin flips the rulebooks
  specify, not "on if any Prosperity card appears".
- Bane (Young Witch), Ferryman, Approaching Army, Way of the Mouse, Riverboat.
- Exactly one Ally if a Liaison is in the Supply, exactly one Prophecy if an
  Omen is, with the right Sun token count.
- Traits on a random Action/Treasure pile, never two on one pile. Obelisk.
- Every non-Supply pile a card drags in — Spoils, Madman, Mercenary, Travellers,
  Boons, Hexes, Zombies, Imps, Wish, Prizes, Rewards, Horse, Loot.
- Heirlooms, Potion, Ruins, mats and tokens, and the verbatim `Setup:` lines.
- **No pile used twice**, on by default — two tables at once physically can't
  share a pile, so they never get dealt one. Turn it off to let piles repeat
  across a batch played one after another. Base cards they do share, and the
  pick list shows the per-table split so you know how to divide them.

Ally/Prophecy and extra piles are resolved to a fixed point, because a Bane can
itself be a Liaison or an Omen.

## Layout

```
server.js            static server + /healthz + the card-art proxy
lib/
  art.mjs            wiki art paths, shared with bin/warm-art.mjs
  links.mjs          the short-link store
  history.mjs        the store behind Everyone's kingdoms
public/
  index.html
  app.js             UI and state
  engine.js          Board -> Game, the 9 setup steps
  picklist.js        (kingdoms, box map) -> ordered pick list
  qr.js              QR code encoder for the tiny link (no dependencies)
  data/cards.json    855 cards, 17 sets, through Rising Sun
  icons/             the 17 set symbols
  app-icons/         the home-screen crown (npm run make-icons)
  manifest.webmanifest, sw.js   install as a full-screen app, offline
cache/art/           card art, fetched once and kept
test/engine.test.mjs
deploy/              deploy.sh + systemd unit
research/            how all of this was worked out
```

## Research

| Doc | What's in it |
| --- | --- |
| [research/01-kingdom-rules.md](research/01-kingdom-rules.md) | The full rules spec: pile sizes, conditional setup, landscapes |
| [research/02-card-data.md](research/02-card-data.md) | Where the card data came from; schema; licensing |
| [research/03-box-mapping.md](research/03-box-mapping.md) | The box-map / pick-list problem — the novel part |
| [research/04-prior-art.md](research/04-prior-art.md) | Existing randomizers and what they all miss |
| [research/05-app-design.md](research/05-app-design.md) | Data model, screens, deploy |
| [research/06-box-layouts.md](research/06-box-layouts.md) | What a Dominion box looks like inside, and how that was established |

Card data derived from [sgraaf/dominion-setup](https://github.com/sgraaf/dominion-setup).
Rules and the Base box layout taken from the official Rio Grande Games
rulebooks. Set symbols from the
[Dominion Strategy Wiki](https://wiki.dominionstrategy.com/index.php/Category:Card_symbols);
they are Rio Grande's artwork, fine for a personal tool but worth a thought
before putting this anywhere public.

## On a phone

`test/mobile-sweep.js` is a layout check to paste into the browser console at
375px: it walks every tab and reports anything clipped, overflowing or past
the right edge. The unit suite cannot see layout, so this is its counterpart.
It has caught a segmented control squeezed to 31px and card names cut to
"Triumphal Ar…".


The whole thing is meant to be used standing over a box with a phone in one
hand, so: the toolbar collapses to a single scrollable line, the pick list
drops to one column of large type, and Play shows two cards to a row. There
is no bar along the bottom, and the one at the top slides away while you
scroll down, so the whole screen is the page.

## Sharing

**Tiny link** on the Pick list copies a ~30 character code; **QR code**
shows the same link full screen for another phone to scan. Neither expires.

Under it, the whole setup still encodes into a URL hash. Nothing offers that
link any more, but it is what a tiny link is made of -- the client posts the
hash, the server stores it against a code, and `/t/<code>` redirects back to
`#g=<hash>` -- so the encoder, the decoder and every stored code depend on
the format staying put.

Short links live in an append-only JSONL file (`LINKS_DB`, one
`{code, hash, at}` per line), loaded into memory at boot, so they survive a
restart and a redeploy. Sharing the same setup twice returns the same code,
which keeps the file from growing on repeats. On the server the store sits at
`/var/lib/dominion/links.jsonl` — deliberately **outside** the app directory,
since a deploy rsyncs over that. There is a cap (`TINY_MAX`, 50k) purely so a
public write endpoint cannot fill a disk; past it the server returns 507
rather than quietly dropping someone's old link.

The long version: The link
carries the kingdoms themselves — the ten piles, the landscapes, the Bane, the
Ally, which pile a Trait landed on, Colony and Shelters — not the seed.

A seed would be the obvious thing to share and it would be wrong: a seed only
reproduces a draw against the same collection, so a friend who owns fewer sets
would see something different, or nothing. Pinned boards reproduce exactly for
anyone, whatever they own. Opening a link re-derives everything that follows
from those choices, so a shared Vampire still brings its Bat along.

Links also work pasted into a tab that already has the app open, and
generating something new clears the hash so you don't share a stale link.

## Everyone's kingdoms

The menu's **Everyone's kingdoms** screen lists every kingdom generated by
anyone, newest first, and opens any of them. The app posts each deal to
`/kingdoms` when Generate or Re-roll makes one (`/harbor` records its own
form posts); a re-roll records only the kingdom that changed, and opening a
shared link records nothing. A deal made without a signal is sent later, and
is dated when it arrives.

The cards, the time and the dealer's profile name are stored; a profile still
called Default sends no name, and `/harbor` has no profiles. The server
rebuilds every board from the card database and trims the name to 30
characters, so that name is the only free text a public write endpoint can
put on the page. To take one off, edit `kingdoms.jsonl` and restart.
The store is `kingdoms.jsonl` beside the links file (`HISTORY_DB` to move
it), append-only, capped at 50k deals.

## Card art

Play shows each card's real artwork, unless its **Pictures** switch is off.
The wiki's file paths are derivable -- `/images/<a>/<ab>/<Name>Art.jpg`, where
`<ab>` is the first two hex digits of the MD5 of the filename -- so no lookup
call is ever needed, and `/art/<card>` in [server.js](server.js) fetches and
caches it.

It tries to be a good guest about it:

- a card is fetched **at most once, ever**, then served from `cache/art/`
- one request at a time, spaced 600 ms, with an honest User-Agent
- it asks the thumbnailer for a 320px copy, about 20 KB instead of 300 KB
- misses are remembered, so a card with no art isn't asked for twice
- the card database is the allowlist, so the proxy can't fetch anything else
- the warmed cache **ships with the deploy**, so the wiki sees one request per
  card from one machine, ever — the server never fetches anything itself
- 745 cards are cached. The 9 without art are parent piles and States (Boons,
  Hexes, Ruins, Shelters, Loot, and the four Miserable/Envious States), which
  have no single card to show

A card with no art falls back to a hatched tile with the name and cost, which
is all you need to find it in a box. Cards known to have none are listed in
`cache/art-misses.json` and never requested again.

The artwork is Rio Grande's. Fine for a personal tool; worth a thought before
putting this anywhere public.

## Deploy

```bash
npm run deploy
```

Live at **<https://dominion.snowyvillage.net/>**.

Same pattern as the other projects on the box — rsync over ssh, systemd unit,
health check. Host `root@162.243.161.27`, app dir `/opt/dominion-kingdom-builder`,
service `dominion`, **port 8099**. The script refuses to start if something
else already owns the port; override with `PORT=<port> npm run deploy`.

Caddy on that box terminates TLS and reverse-proxies the hostname to 8099, so
the app **binds `127.0.0.1` only** and is not reachable on the public IP at
that port. `BIND=0.0.0.0 npm run deploy` to serve it straight off the port
instead.

The warmed art cache ships with the deploy, and it is gitignored — so a fresh
clone needs one `npm run warm-art` (about 9 minutes) before its first deploy,
or it will rsync an empty cache up.

```bash
ssh root@162.243.161.27 'systemctl status dominion --no-pager | head -5'
```

`/opt/RUNBOOK.md` on that box covers Caddy, DNS and the memory headroom. The
estate-wide runbook for `snowyvillage.net` is `/opt/RUNBOOK.md` on
`206.189.177.24` — read it before adding any subdomain.

## Still open

- Per-expansion quotas, likes/dislikes, session history.
- **Only the Base 2nd edition box matches the real tray.** Its order and its
  18/15 lane split come from the official inlay. Every other box is two
  alphabetical lanes — a placeholder, not the real order, because those
  rulebooks don't reproduce their inlay. Rearranging them to match your actual
  boxes is the main thing left to do, and the Boxes tab is where you do it.
  If your cards live in consolidated big boxes, seed the A–Z map instead and
  set the lane count to match.
- Slot order within a box is edited by moving piles between boxes and sorting
  A–Z. If your boxes aren't alphabetical, drag-to-reorder is the next thing to
  build.
