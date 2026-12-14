# What's new

## A new look, made for a phone
- **Scan a QR code** on Home opens the camera inside the app and loads the
  setup another phone is showing. An iPhone opens a scanned link in
  Safari, never in the app added to the Home Screen, so this is how a
  shared setup gets into the app there.
- **Play the hard AI.** The foot of Play has an Open in the app button for
  each kingdom. It copies the kingdom as a list the Dominion app takes and
  opens the app's App Store or Google Play page, whose Open button starts
  it. In the app, New Game → Kingdom → Clear, tap Specify Card and paste,
  and every card and landscape goes in. Set Hard AI on the app's Players
  tab once; it remembers. First-edition cards like Great Hall and
  Mountebank, which the app only has with its 1st Edition packs, are
  swapped in the copy for the lowest-rated cards in the Dominion Card
  Glicko (Philosopher's Stone, Transmute, Mine, Bureaucrat and on down),
  which the AI has no reason to buy. The swaps are listed under the
  buttons.
- **Record the game.** Play ends with an Open BG Stats button that opens
  the BG Stats app on a new play of Dominion, ready to log, and copies the
  kingdom's tiny link to paste in the play's Comments.
- **Chwazi.** On an Android phone, Play has a Chwazi button at the top
  that opens the Chwazi finger chooser, so everyone puts a finger
  on the screen and it picks who goes first. Chwazi from the Play Store
  can't be opened from a web page, so this needs a copy of Chwazi rebuilt
  with a `chwazi://` link; with the Play Store copy, or none, the button
  opens Chwazi's Play Store page instead. Settings → Play explains how to
  add the link to your own copy.
- **Ways setting.** Settings → Generating has a Ways option beside
  Landscapes: none, or up to 1, 2 or 3. It defaults to up to 1, so a
  kingdom no longer gets two Ways at once unless you ask for it.
- **QR code** sits next to Tiny link on the pick list. It shortens the
  link and shows it as a big QR code over the whole screen, so another
  phone at the table can scan the setup. Back, Escape or the × closes it.
- **Install it as an app.** Settings has an **Install app** button (on
  Android Chrome; elsewhere it says where the browser keeps it). The
  installed app has its own crown icon, opens full screen with no browser
  bar or status bar, and opens without a signal.
  On an iPhone or iPad, Settings explains how to add it from the Share
  button; it opens without Safari's bars, clear of the notch and home bar.
- **Looks like the game.** Parchment cards, gold coins for costs, a wooden
  box for the tray view, and title lettering in the style of the box lid.
- **Home is two buttons:** Generate, and Settings for the boxes you own.
  Pick how many kingdoms with the − / + and go.
- **Generate opens straight onto the pick list.**
- **The app opens on Generate,** not on the last pick list; a shared link
  still opens on its kingdom, and a reload stays on the screen you were
  on. The last kingdom is a tap away under Resume.
- **A ☰ menu at the top left** opens a sidebar — Generate, Pick list, Play,
  Settings — instead of a bar along the bottom, and the top bar slides away as you scroll down
  and back when you scroll up, so the whole screen is the page. The pick
  list ends with a **Start playing** button that tells you how many piles
  are left to pull.
- **The Kingdoms screen is gone.** Its Re-roll kingdom button and setup
  notes (starting deck, mats and tokens, setup rules) are on Play now. The
  per-pile swap button is gone: it was too easy to hit by accident. Old
  links that opened on Kingdoms open on the pick list.
- **Play shows every card as the printed card:** name banner, artwork,
  rules in a parchment text box with "+1 Card" and "+$2" set large, a rule
  between above- and below-the-line text, and the type banner with the cost
  in one corner and the set icon in the other. Events, Projects and the
  other landscapes are printed wide. On a phone, two cards sit side by side.
  A **Pictures** switch at the top of Play (and in Settings) turns the
  artwork off, leaving compact text-only cards; your choice is remembered.
- Costs show as coins, potions and debt tokens, the way the cards print them.
- Settings now holds everything set-once: your boxes, the generation
  options, the pick-list options and the box layout editor.
- The fonts ship with the site, so it still works offline at the table.
- **Pick your colours:** Green, Blue or Purple, each taken from a card frame
  (Victory, Reaction, Curse). The picker sits in the header next to the gear,
  and in Settings. Green is the default; your choice is saved.
- **Dark mode is the default,** black and gold after Nocturne's Night
  cards. The sun in the header (or the switch in Settings) turns it off in
  one tap, and that choice is remembered. Your colour shows when it's off.
- **Kingdoms you can tell apart at a glance:** every pile to pull is filled
  with its kingdom's colour. In dark mode K1 is blue and K2 red; each light
  colour scheme has its own pair, a pale colour against its opposite.

## Fixed
- **Setup says what was chosen.** Cards like Approaching Army, Young Witch
  and Obelisk showed their printed instruction ("Add an Attack kingdom card
  pile to the Supply"), which read as a step still to do. The Setup list
  now names the pile: "Militia is added to the Supply as an extra pile."
  Traits say which pile they go on, and Defiled Shrine and Trade Route list
  their piles.
- **Setup on the pick list.** The Setup lines sit just above Base cards, so
  they are read while the cards are being laid out. A kingdom with none
  says "Nothing extra to set up."
- **Two cards across on any phone.** Play always shows two cards side by
  side on a phone held upright, whatever its width. A mixed pile like Forts
  takes one slot like any other card, with its own cards on a row below,
  so the card before it is no longer left alone on a half-empty row.
- **Five cards across on a phone on its side.** Turn the phone and Play
  shows five cards to a row, each as wide as two-across held upright.
  The installed app turns with the phone now; it was held upright.
- Split piles like Settlers/Bustling Village showed only their setup text
  in Play. Every mixed pile now lists its cards' rules inside its own entry.

## Sharing
- **Tiny links no longer expire.** They used to last 24 hours and vanish on a
  restart; they are now kept on the server for good.
- Sharing the same setup twice gives you the same short link.
- **Copy tiny link** — 30 characters instead of 800.
- Links carry the kingdoms, not a seed, so they open for anyone.
- A Pick list link opens on the Pick list; a Kingdoms link on Kingdoms.
- Opening a link turns on any expansion it needs, so no card is left
  homeless.

## New: Play screen
- Every card's rules text in one place, searchable.
- Filters answer "who has +Buy?" with live counts.
- Cards coloured by type; two-colour cards striped, as printed.
- A thumbnail of each card's art.
- Split piles broken open, so you see what the four cards actually do.
- Card art rows are balanced: ten cards sit 5 + 5, not 7 + 3.

## Who goes first
- **Draw straws** on Play opens our own finger chooser at
  straws.snowyvillage.net: everyone puts a finger on the screen, and it picks
  one or splits you into teams. It is a website, not an app, so it works on an
  iPhone, on Android and on a laptop, and needs nothing installed.
- The Chwazi button is still there on Android, unchanged.

## Setting up
- **No more picking a player count.** The base-card table now gives every
  count from 2 to 6 at once — each table reads its own column.
- **Sun tokens are in that table**, which they never used to be.
- Victory piles show both numbers (12, or 8 at two players).
- **Dan's collection** button on Collection, for the usual nine sets.
- **Ian's collection** button beside it: Base (2nd edition), Intrigue and
  Prosperity (1st edition), and Menagerie.
- When two tables need different numbers of a base card, the row says why
  — "Estate (K2, Shelters)".

## Box view
- Boxes with nothing to pull still appear, marked "nothing to pull", so you
  know to leave them shut.
- Twelve trays now match the real boxes, down to the compartment walls. The
  newest are Empires — whose Castles pile turns out to sit low in the second
  lane rather than under C — Hinterlands, alphabetical the whole way down,
  Allies, which keeps its Allies stack at the foot of the first lane, and
  Dark Ages, which pulls Cultist, Death Cart and Forager up beside Ruins
  and Hermit, Urchin and Rats beside Shelters. Madman is pulled from the
  Hermit compartment and Mercenary from Urchin's, as the tray prints them.
- The Dominion box was drawn from the rulebook artwork; a photo of the real
  tray now confirms every slot of it, and adds the walls before Silver and
  Gold.
- The Renaissance tray is drawn the full depth of the real box. It also has
  compartments for the coin tokens, the villager tokens and the wooden
  cubes, and six the inlay leaves blank — so Projects now sits in the
  bottom corner beside the cubes, where the box puts it, instead of
  floating halfway up the second lane.
- The rest are estimated, and labelled as such on Collection.
- Events, Ways, Landmarks and the like now sit at the foot of a lane in the
  estimated boxes, the way they do in every tray we have photographed.
  Adventures no longer hides its Events stack above the Travellers.
- Base cards dimmed — they're out every game. Conditional ones still light up.

## Tidier
- Settings tab. Box layout editor hidden unless you need it.
- Gone: the pull counter, the floating header, the sticky toolbar, Teardown.
- **Copy link and Print are gone** from the Pick list toolbar, which is
  down to Box view / List, Tiny link, QR code and Reset ticks. Tiny link
  does everything the long one did and fits in a message; printing is
  still there in the browser's own Print / Save as PDF.
- The browser's Print breaks one kingdom per page.

## Fixed
- "null" under unowned expansions on Collection.
- On a phone: long names were chopped to "W… Way of the B…", and the Card
  art / List switch was squeezed to nothing.
- Odd slot counts drew a third lane that doesn't exist.
- Landscape stacks sat at the bottom of a box, not where they really are —
  Loot in Plunder was ten slots out.
- A Bane that was a Liaison didn't bring its Ally.
