# Smart box: a card tray that shows you which piles to pull

The app already draws each box from above and lights the slots to pull. The
smart box does the same thing in the real tray: the chosen piles glow, and
later pop up. It also has to work as plain dense storage: the cards must
travel without the electronics.

## What already exists (December 2026)

Nothing combines all three parts (card storage, slot-level picking, app
control). The pieces exist separately:

| Prior art | What it does | What to take from it |
|---|---|---|
| LED parts-drawer finders ([Hackaday 2020](https://hackaday.com/2020/01/26/light-the-way-to-every-component), [WLEDger](https://tuxedocurly.github.io/wledger), [Part Finder II](https://embed-3dwarehouse-classic.sketchup.com/model/eb80ec36-2775-49d5-bfb6-cee6118ba9f4/Part-Finder-II-Smart-Component-Storage-System), [ESP32-C6 drawer build](https://circuitdigest.com/news/maker-wires-14-drawers-so-the-column-you-open-lights-up-with-an-esp32-c6-reading-each-one)) | A database maps parts to bins, and an addressable LED strip lights the bin to pick | The proven pattern: ESP32 + WS2812 strip, one LED per bin, with the slot map kept in software rather than in the box |
| Hackaday commenter idea | A servo nudges the drawer out when you click the cell | Physical "pop" on top of lighting |
| [MakerWorld pop-up card box](https://makerworld.com/models/2361040) | Opening the lid lifts the cards | You can push cards up from below with no carrier under them |
| [Push-button deck box](https://artemis3dco.patternbyetsy.com/listing/4469045912/3d-printed-monster-capture-sphere-deck) | Spring and latch pop-open | A printed latch can hold a raised state with no power |
| [Roca Sorter](https://gigazine.net/gsc_news/en/20190301-mtg-sorting-robot-roca-sorter), DIY [TCG sorter](https://community.robotshop.com/forum/t/my-own-project-tcg-sorter) | Robots that pick single cards (vacuum, rollers) | Shows what to avoid. Picking single cards is hard and slow. Lift a whole pile. |
| Card dealers/shufflers ([Arduino blog](https://blog.arduino.cc/2024/01/02/this-automated-machine-shuffles-and-deals-cards-so-you-dont-have-to/), [Instructables](https://www.instructables.com/Automatic-Card-Dealer-and-Shuffler)) | Motor-fed card feeding | Same lesson: skip feeding single cards |
| [Folded Space Dominion insert](https://www.waylandgames.co.uk/folded-space-dominion-insert-fdsdmn), [Broken Token organizers](https://thebrokentoken.com/products/unsleeved-card-game-organizer) | Dense passive storage, about 1,850 unsleeved cards in one big box | The density target, and divider slippage is a known complaint |

No Dominion-specific hardware randomizer turned up.

## The one decision that shapes the rest

**Keep the electronics out of the card trays.** Build two parts:

- **Lane trays:** passive, printed, no wires. Cards stand upright between
  fixed dividers, like the official inlay ([06-box-layouts.md](06-box-layouts.md)).
  Each tray has a lid and fits inside a retail Dominion big box. This is the
  storage and transport part.
- **Dock:** a thin plinth, about 30 mm tall, that the trays sit on. It holds
  all the electronics and the mechanism, and works from *below* through
  windows and slots in each tray floor.

This meets "move the cards regardless of the box": lift a tray off the dock,
put the lid on, and go. A tray with no dock is still a good organizer. Only
one dock is needed, however many trays you own.

## Footprint and density

- Dominion card: 59 × 91 mm. A lane is about 65 mm wide with walls, so **4
  lanes fit across a big-box footprint** (measure your box's inner size first).
- Unsleeved card: about 0.3 mm. A pile of 10–12 is 3–4 mm.
- **Slot pitch: 6.94 mm.** That equals the LED spacing of a 144 LED/m
  WS2812B strip, so one LED sits under each slot with no wiring of your own.
  It fits 12 unsleeved cards plus a 1.2 mm divider.
  - Sleeved cards need about 10 mm per slot, which matches no strip. Make the
    pitch a parameter in the CAD (OpenSCAD or CadQuery) and pick before printing.
- About 40 slots per lane, so about 160 kingdom piles per 4-lane box.
- **Do not actuate the base cards.** Copper, Silver, Gold and the Victory
  cards are used every game. Put them in a fixed wide section at one end of a
  lane, or in their own tray. Only kingdom piles and landscape stacks get a
  slot LED.
- Landscapes stay as one stack per type (as in the app). The stack lights up
  and the app names the card to take from it.

## Build it in two phases

### Phase 1: pick-to-light (do this first)

- One 144/m LED strip under each lane in the dock. The tray floor has a small
  window, or is printed in translucent PETG, under every slot.
- **Colours per kingdom.** The app already colour-codes K1, K2 and so on, and
  the LEDs can use the same colours. A pile two kingdoms want blinks between
  both colours. A pop-up cannot show which kingdom a pile is for, so the
  lights stay useful in phase 2.
- Tapping a slot in the app, or lifting the pile, turns its light off (see
  sensing, below).
- Cost: about $5 for an ESP32-C3, about $15 for 2 m of strip, plus a USB-C
  supply. You can build and test it this month.

This gives most of the value with no moving parts. The README says it plainly:
the slow part is finding the cards, and lights solve that.

### Phase 2: pop-up

Lift the whole pile about 20 mm from below, through a slot in the tray floor.
Do not grab single cards.

**First idea: one carriage per lane, with a latch in each slot.** The
spring-loaded version below improves on it.

- Each tray slot has a printed **lifter paddle**: a flat tongue under the
  pile, hinged at one end as a flexure. A pusher from below flips it up, and
  a printed detent **holds it up with no power**. Pushing the pile back down
  resets it. Because the latch is in the tray, you can lift the tray off at
  any time, even with piles raised.
- The dock has **one carriage per lane** on a GT2 belt or lead screw, with a
  stepper. The carriage stops under slot N and a small servo or cam pokes the
  paddle up. With 4 lanes that is 4 steppers and 4 micro servos, not 160
  actuators.
- It takes a second or two per pile, so about 15 s for a 10-card kingdom,
  quicker with all lanes running together. That is fine: it is still far
  faster than hunting for the piles.
- Prototype **one paddle and detent** first. That is the risky part. Print
  test pieces at different flexure thicknesses until one survives a few
  hundred cycles and holds 12 cards.

### Phase 2, preferred: spring-loaded slots with a catch

The spring lifts the pile. The dock only releases a catch.

- **Arm by pushing down.** Each slot has a lifter on a small spring. Pushing
  the pile down compresses the spring until a sprung pawl clicks over a
  bevelled step on the lifter, so it locks with no power. This is the pattern
  that solenoid-latch forums recommend: the pawl re-latches on its own, and
  the actuator only lifts the pawl.
- **Fire by tripping the pawl.** The pawl has a tail that sticks out through
  the tray floor. The carriage pin taps it, and the spring pops the pile. This
  takes very little force and travel, so a micro servo, or even a cam on the
  carriage, is enough.
- **The lid re-arms everything.** Pressing the lid on pushes every raised
  pile down and re-latches it. A packed tray is always armed, and the lid
  holds the piles down when you carry it.
- **Manual mode for free.** Add a small release tab on the tray edge for each
  slot, or one long lever per lane, and the tray works with no dock at all.
- **Very little force is needed.** 12 cards weigh about 20 g. The spring
  mostly has to beat friction against the dividers. Use a pen spring (about
  5 mm outer diameter, which fits the 6.94 mm pitch), or a printed leaf spring
  in PETG (printed PLA springs take a permanent set over time).
- **It adds height.** Spring plus travel adds about 25–30 mm under the cards,
  so check the lane height against the box lid.

Shopping list for one test slot:

- **Magnets:** [K&J Magnetics D21B-N52](https://www.kjmagnetics.com/d21b-n52-neodymium-disc-magnet),
  1/8 × 1/16 in (about 3.2 × 1.6 mm). Rated pull is 0.56 lb (about 2.5 N)
  to thick steel, and it will be less to a thin washer. Also buy one size
  stronger and one weaker, so the hold can be tuned.
- **Washers:** plain or zinc-plated *steel* (M3 or M4). Avoid stainless
  (18-8 or 304): it is barely magnetic.
- **Springs:** a small compression spring assortment, plus a few long, soft
  springs. The **free length must be the armed height plus about 20 mm of
  stroke**, so a 20 mm spring cannot give a 20 mm lift. Look for 4–5 mm
  outer diameter, 0.3–0.35 mm wire, and 35–50 mm free length. Stiffness
  goes with wire diameter to the fourth power, so 0.4 mm wire is about 2.4×
  as stiff as 0.3 mm and probably too strong for the magnet. Pen springs are
  a free first try. Once the right feel is known, order exact rates from
  [McMaster precision springs](https://www.mcmaster.com/products/precision-springs/).

Picked variety packs, checked on the store pages on 8 December 2026:

- [Magnet Baron Small Magnet Variety Pack 2.0](https://themagnetbaron.com/products/small-magnet-variety-pack),
  **$17.99**. 80 N52 discs: 16 sizes from 1×1 to 6×3 mm, 5 of each. It
  includes 3×2, 3×1, 3×3 and 4×2 mm, so the hold can be tuned up or down.
- [K&J D21B-N52](https://www.kjmagnetics.com/d21b-n52-neodymium-disc-magnet),
  **$1.68 per 10-pack**, in stock. 3.17 × 1.59 mm, pull 0.56 lb (2.5 N). Use
  this once a size is chosen.
- **Best spring found:** [McMaster 9657K45](https://www.mcmaster.com/9657K45/),
  **$9.75 for 12**. Music wire, 1.75 in (44 mm) long, 0.187 in (4.75 mm)
  outer diameter, 0.012 in (0.3 mm) wire, rated 0.29 lbf/in (0.05 N/mm).
  Its closed ends let it stand on its own. It goes solid at 13 mm and 0.36 lb
  (1.6 N), so it cannot push harder than that. 15 mm of squeeze gives about
  0.76 N. Ready-made, with nothing to cut.
- [McMaster 9657K79](https://www.mcmaster.com/9657K79/),
  **$13.34 for 6**. Cut-to-length spring-steel compression spring: 10 in
  long, 0.179 in (4.5 mm) outer diameter, 0.014 in (0.36 mm) wire, 0.08 lbf/in
  at full length. Cut to 38 mm, the rate is about 0.53 lbf/in (0.09 N/mm),
  so 15 mm of squeeze gives about 1.4 N. Six springs give about 36 test
  pieces, and each length can be trimmed until the feel is right. The ends
  are open, so the spring has to sit in a hole or over a post.
- Not the Mardatt 240-piece kit. The Amazon listing ($13.99) is 0.6–1 mm
  wire and 8–9.5 mm outer diameter. That is too wide for the 6.94 mm slot
  pitch, and too stiff: about 4 N at 15 mm of squeeze, which is more than the
  magnet can hold.
- The McMaster assortments are expensive for this test: 9436K31 is $176 and
  9370K11 is $127.90. Skip them.

Stainless springs pick up a little magnetism once they are wound, so keep
them a few mm from the magnet. The steel 9657K79 is magnetic, so the magnet
has to sit beside the spring, not inside it.

Things to prototype first:
1. One slot with pawl, bevel and pen spring. Check that 12 cards rise cleanly
   and the pawl re-latches every time across a few hundred cycles.
2. Lifter shape. Choose between a flat paddle under the cards (densest) and a
   thin U-shaped pocket that carries the pile. The pocket rubs less on the
   neighbouring piles but costs about 1.5 mm of pitch.

Printable starting points: [push latch with paperclip and pen spring](https://www.makerworld.com/en/models/2403525)
(its author found printed actuator arms bend permanently, so they used steel),
[fully printed push latch](https://printables.com/model/534635-fully-3d-printable-push-latch-mechanism-wip),
[spring-ejecting card holder with printed leaf springs](https://www.printables.com/model/665593-0114-remix-business-card-holder-spring-loaded-card),
[print-in-place spring box](https://www.printables.com/model/212994-print-in-place-spring-loaded-box).

#### Off-the-shelf catches

The 6.94 mm pitch is narrower than almost any commercial lock. Push-to-open
cabinet latches ([Sugatsune NS2](https://www.sugatsune.com/content/site-assets/501_PDF/NS-2_PR-4PK_ESN-195-31.pdf),
[Southco E4](https://southco.com/en_gb_int/e4-10-102-10)) are made for cabinet
doors. Small solenoid locks are 13–30 mm thick
([5 V latch](https://www.lowes.com/pd/Unique-Bargains-Electric-Latch-Locks-Electromagnetic-Electric-Control-Lock-DC5V-for-Cabinet-Door-Lock/7850237),
[Adafruit](https://www.adafruit.com/products/1512)). Neither fits one per
slot, so use them only as the single release actuator on the carriage, if at
all. Bought parts that do fit one per slot:

- **Magnet catch (recommended).** A 3 × 2 mm neodymium disc in the tray floor
  and a small steel washer on the lifter hold the pile down against the
  spring. The dock pin pushes the lifter up 1–2 mm. Magnet pull drops off
  fast with distance, so the spring takes over and pops the pile. Push down
  to re-arm, and the lid re-arms every slot. It has no moving catch, nothing
  to wear out, and costs cents. Tune it by choosing the magnet size or
  stacking washers so the hold is just stronger than the spring.
- **Ball spring plunger detent** ([M3 at Misumi](https://my.misumi-ec.com/vona2/detail/110310294029),
  [McMaster](https://www.mcmaster.com/products/ball-plungers/)). It works the
  same way: a ball clicks into a notch on the lifter, and the dock pin pushes
  past it. The hold is more definite than a magnet, but it wears and costs
  more per slot.
- **Click-pen mechanisms**, taken from cheap retractable pens. They are a
  ready-made push-push latch about 6–8 mm wide. Good for a manual tray, for
  the reason given below.
- **Springs:** a compression spring assortment kit, or pen springs, plus a
  little music wire if a pawl is still needed.

A **push-push latch** (the click-pen heart cam) is the alternative to a pawl:
press the pile to pop it. It is good for manual mode but awkward to fire
remotely, because firing it needs a push *down*, and the dock sits below.
Keep it in mind for a version with no dock.

Alternatives considered:

| Option | Why not |
|---|---|
| One servo or solenoid per slot | Fits only in two staggered rows, and costs 3–7× as much as the carriage. Compared in [Firing the catch](#firing-the-catch-three-options), option 1. |
| Slide out to the side | Lanes sit side by side with no room to push a pile sideways, and dense card storage grabs from the top. Pop-up suits the way the cards are already stored. |
| Single-card picking robot | See the Roca Sorter: hard, slow, risks damaging cards |

### Sensing (optional, useful)

- **Tray ID:** an NFC sticker (NTAG215) under each tray, read by a PN532 in
  the dock. The dock reports which tray is in which bay, so the app knows
  which card is in each slot. A side benefit: tapping a tray with the phone
  can open that tray's box view.
- **Pile taken:** a reflective IR sensor per slot is too many parts. Use a
  "done" button per lane instead, or tap the slot in the app. For phase 2 the
  carriage can sweep the lane and read which paddles are still up.

## Similar mechanisms elsewhere

Other machines solve the same problem: pick a few items out of many, each
with its own lock, using as few motors as possible.

| Mechanism | How it works | Lesson for the box |
|---|---|---|
| Pinball drop-target bank ([US9700783](https://patents.google.com/patent/US9700783), [US4804186](https://patents.google.com/patent/US4804186)) | A latch finger holds each target up. A ball knocks it off and it drops. One reset coil lifts the whole bank back into its latches, and optional trip coils release single targets. | The same idea upside down. A per-slot latch, plus one shared reset (the lid), plus a trip for single slots, is a proven pattern. Newer banks add a trip and reset to each target, which costs more coils. |
| Toaster ([HowStuffWorks](https://home.howstuffworks.com/toaster3.htm), [US6655262](https://patents.google.com/patent/US6655262)) | Pressing the lever down closes a switch, and an electromagnet holds the steel carriage against a spring. When the timer cuts power, the spring pops the toast. | The magnet catch, but powered. Holding needs constant current, and the toast pops on power loss. A permanent magnet holds with no power and stays put. Crumbs on the magnet are the usual fault, so keep card dust off the magnet face (tape it). |
| Magnetic touch latch (cabinet doors) | A magnet holds the door against a spring plunger, and a small push breaks the hold. | The nearest everyday version. You can buy one and feel the force balance. |
| Braille Cursor and MagnePins refreshable braille ([MagnePins](https://www.monash.edu/it/hcc/embodied-visualisation/projects/magnepins), [Arduino blog](https://blog.arduino.cc/2025/10/10/novel-mechanism-makes-refreshable-braille-displays-practical/)) | Hundreds of passive pins that lock in place. A single carriage with actuators runs past and sets each pin, which then locks in a printed channel. MagnePins' parts total about $232. Piezo displays with one actuator per pin cost tens of thousands of dollars. | Copy the layout, not the pin. A moving actuator over passive latches is the known way to make many positions cheap, and the cost barely grows with the number of slots. But a braille dot rises under 1 mm, far short of the 20 mm a pile needs. That is fine here: the carriage only has to provide the 1–2 mm trigger nudge, and the slot's spring provides the 20 mm lift. |
| Jacquard loom ([Gutenberg manual](https://gutenberg.org/cache/epub/50532/pg50532-images.html), [US802938](https://patents.google.com/patent/US802938)) | Up to about 2,600 hooks. One blade (the griffe) rises every cycle and lifts every hook it catches. Needles set by the pattern card push some hooks out of its way. One power stroke, plus cheap selection per hook. | The other architecture: select, then lift everything at once. Here the springs are the griffe, each lifting its own pile, and the magnets do the selecting. For a motor-lift version with no springs, the carriage would set selectors, then one bar would lift the whole lane. |
| Pharmacy and vending ejectors ([medication dispenser patent](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/5752621)) | Each channel has a solenoid or rotary solenoid that kicks out the bottom item, then springs back. | One actuator per channel, which suits machines with 10–50 channels. With about 160 slots that is too many coils, which confirms the carriage. |
| Edge-notched cards ([Wikipedia](https://en.wikipedia.org/wiki/Edge-notched_card)) | Push a needle through one hole in a stack and lift. Cards notched at that hole fall out, the rest stay on the needle. | Selection by shape, with no power, but the choice is cut into the cards. It can't change from game to game, so it doesn't apply here. |

## Firing the catch: three options

All three options fire the same magnet catch. Something nudges the lifter
1–2 mm off the magnet, and the slot's spring does the 20 mm lift. They differ
only in what does the nudging.

These figures assume unsleeved cards, a 6.94 mm slot pitch, and about 160
slots (4 lanes of 40). Prices and part sizes are rough figures from memory,
not checked listings, so measure the real parts before designing around them.

| | 1. Servo or solenoid per slot | 2. One carriage per lane | 3. Muscle wire per slot |
|---|---|---|---|
| Actuators | About 160 | 4 steppers and 4 servos | About 160 wires |
| Fits the 6.94 mm pitch | Only in two staggered rows | Yes | Yes |
| Time for a 10-pile kingdom | Instant, all at once | About 15 s, or about 4 s with all lanes moving together | About 10 s one at a time, or all at once with a bigger supply |
| Noise | Servo whine or solenoid clack | Stepper hum | Silent |
| Cost, about 160 slots | Servos about $350–550, solenoids about $600–1,000 | About $80–150 | About $150–250 |
| Cost, base set only (26 slots) | Servos about $70–100, solenoids about $120–180 | About $80–150 | About $30–50 |
| Main risk | Wiring and assembling 160 parts | Lining the carriage up with the slots | Too little force to break the magnet, and overheating the wire |

**Build option 2 first.** Option 3 is the fallback if the carriage proves
slow or unreliable. Option 1 only makes sense for a small box, such as one
holding just the base set.

### Option 1: a servo or solenoid in every slot

- **Size.** An SG90 micro servo is about 23 × 12 × 29 mm, and a small 5 V push
  solenoid is about 11–13 mm across. Neither fits in the 6.94 mm a slot gets
  along the lane.
- **Two staggered rows make it fit.** Each row serves every other slot, so each
  actuator gets 13.9 mm, about 2 mm more than a 12 mm part needs. The second row
  reaches its slots through a short pushrod or an offset arm. The margin is
  small, so measure the bought part before designing the rows.
- **Servo or solenoid.**
  - A **servo** moves to any angle in about 100 ms. It runs straight from an
    ESP32 pin, and its travel can be tuned in software.
  - A **solenoid** is only on or off, but fast (about 20 ms). It draws a
    0.5–1 A pulse, so it needs a MOSFET and a flyback diode for each one.
  - Prefer the servo, because it can be tuned.
- **Driving 160 of them.**
  - **Servos:** ten PCA9685 16-channel boards, plus a 5 V 10 A supply. Move a
    few servos at a time, not all 160.
  - **Solenoids:** one logic-level MOSFET and diode each, or twenty ULN2803
    8-channel driver chips, on 5 V or 12 V.
- **For:** no moving carriage, and any number of piles can pop at once.
- **Against:** 3–7× the cost of the carriage, 160 sets of wires and connectors,
  160 parts that can fail, noise, and a large power supply.

### Option 2: one carriage per lane (build this first)

- **Each lane has:**
  - a NEMA 17 stepper with a TMC2209 driver,
  - a GT2 belt, on two rods or an MGN9 rail,
  - an endstop switch for homing,
  - a carriage carrying an SG90 or MG90S servo with a cam or pin that pokes up
    through the tray floor.
- **Power:** a 12 V supply runs all four lanes.
- **Cheaper proof of concept:** use a 28BYJ-48 stepper with a ULN2003 board,
  which runs on 5 V.
- **Finding slot N.** The carriage homes against the endstop, then counts steps
  to slot N, which is at N × 6.94 mm. A 20-tooth GT2 pulley moves 40 mm per
  turn, so at 1/16 microstepping one step is about 0.0125 mm. That is far finer
  than the ±1 mm the pin needs.
- **For:** cheapest, it fits, and the cost barely grows with more slots. It is
  the same layout as the MagnePins braille display.
- **Against:** moving parts, the slowest of the three, and the carriage has to
  stay lined up with the tray.

### Option 3: muscle wire in every slot

**Shape-memory wire** (Flexinol, nitinol) shortens when a current pulse heats
it to about 70 °C, and it is thin enough to fit the 6.94 mm pitch. The figures
below are for 0.1 mm wire, mostly from memory of Dynalloy's Flexinol datasheet,
so check them against it.

| | 0.1 mm wire |
|---|---|
| Recommended current | About 180 mA |
| Resistance | About 125 Ω/m, so about 6 Ω for 50 mm |
| Pull | About 1.4–1.8 N (sources differ; [Jameco FAQ](https://www.jameco.com/Jameco/robot/muscleqa.html)) |
| Stroke | About 4% of its length; stay at 3–4% for long life |
| Contraction | Under 1 s at the recommended current |
| Cool-down | About 0.8 s for the standard 70 °C wire, about half that for 90 °C "HT" wire |
| Life | Millions of cycles at 4% stroke or less |

Things to design for:

- **Cool-down hardly matters.** Each slot fires once per game, and the lid
  re-arms it. A slot only fires twice in a row to retry a missed poke.
- **Stroke comes from length.** At 4%, a 2 mm poke needs about 50 mm of wire.
  Run the wire across the lane, under the slot, where there is about 65 mm of
  room.
- **The force margin is small.** The wire must pull the washer off the magnet.
  The magnet holds about 1.5–2 N and the spring helps with about 1 N, so the
  wire must supply roughly 0.5–1 N. 0.1 mm wire is close to that limit. If it
  is too weak:
  - add a small lever to multiply the force,
  - use a weaker magnet, or
  - switch to 0.15 mm wire, which pulls about 2.3 N but needs about 400 mA and
    cools more slowly.
- **Add a return spring.** Nitinol does not stretch itself back when it cools,
  so a light spring or printed flexure has to pull it back. That spring works
  against the wire, so it uses up some of the pull.
- **Limit the current.** 5 V straight across 6 Ω is about 0.8 A, more than four
  times the rating, and an overheated wire stops working properly for good.
  - Limit the current by pulsing it with PWM at about 20% duty, or with a series
    resistor or lower voltage.
  - Also add a hard limit in the firmware, such as never powering a wire for
    more than 1.5 s, so a stuck MOSFET can't cook it.
- **It can't be soldered.** Solder won't stick to nitinol, and the heat would
  damage it. Attach it with crimp beads or small screw terminals.
- **Keep the heat off PLA.** The wire runs at 70–90 °C, and PLA softens at
  about 60 °C. Print the parts next to the wire in PETG, which softens at about
  75–80 °C and costs about the same.
- **Power.** One wire draws about 180 mA. Ten at once draw about 1.8 A. Firing
  them one after another keeps the supply small.
- **Wiring 160 of them.**
  - One MOSFET per wire, driven through shift registers or LED-driver chips,
    needs 160 channels.
  - Only one wire fires at a time, so they could instead be wired as a grid,
    about 13 rows by 13 columns with a diode on each wire. That needs only
    about 26 drivers.
- **For:** silent, no moving carriage, fits the pitch, and cheap.
- **Against:** the force margin, the care needed to attach and protect the
  wire, and a driver for every slot.

### The brain is the same for all three

An **ESP32** runs every option. It is a small microcontroller board with Wi-Fi
and Bluetooth built in, costs about $5–15, and is programmed with the Arduino
tools or MicroPython. An ESP32-C3 is enough for the phase 1 lights. For the
actuators, use a classic ESP32 or an ESP32-S3 dev board, which have more pins.

What changes is the driver between the ESP32 and the actuator, because an
ESP32 pin only supplies a few milliamps at 3.3 V:

| Actuator | Driver | Power |
|---|---|---|
| Servo | None for a few; PCA9685 boards for many | 5 V, separate from the ESP32 |
| Solenoid | Logic-level MOSFET plus flyback diode | 5 V or 12 V, depending on the solenoid |
| Muscle wire | The same MOSFET, with PWM to limit the current | 5 V |
| Stepper | TMC2209, or ULN2003 for a 28BYJ-48 | 12 V, or 5 V for a 28BYJ-48 |

The solenoid and the muscle wire can share one MOSFET board, so a single test
bench can try all three options.

### Test kit: one of each

Rough prices from memory, about $60–100 in all:

- ESP32 dev board (DevKitC or similar): $8–15
- Breadboard and jumper wires: about $10
- Servo, MG90S or SG90: $3–6, often in packs of 2–5
- Small 5 V push solenoid (for example Adafruit's mini push-pull solenoid):
  about $5
- Flexinol, about 1 m each of 0.1 mm and 0.15 mm, so the pull can be compared:
  $10–15 a metre, plus crimp beads
- Logic-level MOSFETs and diodes, or a 4-channel MOSFET module: about $8
- Stepper:
  - a 28BYJ-48 with a ULN2003 board (about $5), to prove the idea, or
  - a NEMA 17 with a TMC2209 (about $25–30), the real part
- Power: a 5 V 3 A supply, plus a 12 V 2 A supply for the NEMA 17, about
  $8–12 each

## Talking to the app

- **Use Web Bluetooth (BLE GATT) from the PWA.** The app is served over
  HTTPS, so a plain `http://` call to the ESP32 over Wi-Fi is blocked as mixed
  content. BLE avoids that. It works in Chrome on Android (the Pixel). iOS
  Safari has no Web Bluetooth, so iPhones would need the Bluefy browser.
- **Keep the box dumb.** The app already has the slot geometry (the box
  view). It sends `{bay, slot, colour}` triples, and the box never needs card
  names. Changing which card is in a slot then only means editing the app's
  layout data, with no firmware change.
- **Standalone mode** ("built in to randomly select"): the firmware keeps a
  small slot table per tray ID (pushed once from the app and saved in flash).
  A button picks 10 random filled slots across the docked trays. Keep
  standalone mode to plain random picks. Kingdom rules, such as Young Witch's
  Bane, need the app.
- A small **status display** is optional. The lights are the interface.

## Suggested next steps

1. Measure the retail big box's inner size and 12 of your cards, sleeved or
   unsleeved, and fix the slot pitch.
2. Print one short tray of 8 slots with a translucent floor, and a dock
   segment with a 144/m strip and an ESP32-C3.
3. Add a "Send to box" button in the app over Web Bluetooth that lights the
   K1 slots in that tray.
4. Then print test paddles and detents for phase 2.
