# Card slots: the CAD, and a plan for each firing design

This follows [07-smart-box.md](07-smart-box.md). The CAD is
[build123d](https://github.com/gumyr/build123d) (Python), in [`cad/`](../cad), and
every size comes from [`cad/params.py`](../cad/params.py).

To build: set up the venv once (`python -m venv .venv` then
`.venv/Scripts/python -m pip install build123d`, from `cad/`), then run
`.venv/Scripts/python tray.py` or `.venv/Scripts/python slot_test.py --design servo`.
Each script writes STLs for Bambu Studio and a STEP file for viewing into
`cad/out/`. `--help` lists the options. `preview.py` draws line-art SVGs of the
tray and two rigs, viewed from below so the trigger holes show.

## The tray is the same for all three designs

All three designs fire the same slot: a spring under a lifter paddle, held
down by a magnet, released by a 1–2 mm nudge from below. The tray never holds
an actuator, so the choice between servo, carriage and muscle wire is made
**in the dock**. The only thing the tray has to know is where each slot's
trigger hole sits, and [`slot_test.py`](../cad/slot_test.py) sets that with
`--design`.

That means the slot can be printed and tuned now, and the firing design can be
picked later without reprinting the trays.

### Phase 1 tray ([`tray.py`](../cad/tray.py))

- Two lanes per tray. Two lanes are 127 mm wide and four are 252 mm, which
  only just fits a 256 mm bed. Two trays side by side fill the box.
- **Segments, not whole lanes.** A full lane of about 40 slots is about 280 mm,
  longer than the bed. A segment is `--slots` long, and a middle segment (`--open-end`) leaves
  its far end open, because the next segment's first divider closes its last
  slot.
- **Every segment lines up with the dock on its own.** Each segment has four
  feet with holes that drop onto dock pegs. Segments are not joined to each
  other, so a small error in one does not add up along the lane.
- **LED windows, printed with the AMS.** The script writes `-body.stl` and
  `-windows.stl`; load both as one object with two parts in Bambu Studio,
  and give the windows translucent PETG. Each window sits at the centre of its
  lane, under the middle of the slot.
- Dividers are 35 mm tall, so a pile that has popped up 20 mm is still guided.
  A U-shaped scoop in each divider makes piles easy to pinch.

### Phase 2 slot ([`slot_test.py`](../cad/slot_test.py))

This is a test rig of three slots in one lane. It is the first prototype in
07-smart-box.md: does the pile rise cleanly, and does it re-latch every time?

Each slot, across the lane:

```
 spring bore            light pipe            catch post bore
 (spring + stem)        (LED, lane centre)    (magnet on post foot,
 -18 mm                  0                     M3 screw tip below, trigger hole beside it)
                                               +18 mm
```

- **The catch is an M3 steel screw, not a washer.** An M3 washer is 7 mm across
  and does not fit the 6.94 mm pitch. The magnet sits in the foot of the
  lifter's catch post, and an M3 screw threaded up from below is what it sticks
  to. **Turning the screw sets the gap, and so the hold force.** That tunes the
  catch without new magnets. Use plain or zinc steel, not stainless.
- **The spring** is McMaster 9657K45. Armed at 17 mm long it pushes about
  1.35 N, and at the top of a 20 mm lift it still pushes about 0.35 N, more
  than the 0.2 N that 12 cards weigh. The magnet has to hold just over 1.35 N.
- **The paddle stops on the top of the mechanism block.** So the armed height
  is fixed by the print, and the screw only sets the magnet gap.
- **The catch post is 24 mm, longer than the 20 mm lift,** so it never leaves
  its bore and re-arming can't jam.
- **The light pipe is under the lane centre, like the phase 1 window.** Print
  the lifters in translucent PETG and the same LED strip lights both kinds of
  tray.
- The mechanism adds 27 mm under the cards, within the 25–30 mm that
  07-smart-box.md expected. Check the box lid height.

Print the housing upright and the lifters paddle-down (the `lifters` part
already lies that way).

## Design 1: a servo under every slot

**Tray:** `design = "servo"`. Odd slots are mirrored, so their trigger holes
fall in a second row 36 mm across the lane from the first. Each row then
serves every other slot, so each servo gets 13.9 mm along the lane.

**Dock:**
- Two rows of SG90s per lane, horn up, 12.2 mm side along the lane. The rows
  sit about 18 mm either side of the lane centre, and an SG90 is 23 mm long,
  so the two rows just clear each other and the LED strip down the middle.
  **The horn is off-centre on an SG90,** so measure a real one and set
  `catch_off` to match its horn, not the other way round.
- The horn carries a short pin that rises 2 mm into the trigger hole.
- PCA9685 boards drive the servos: one per 16 slots, ten for a full box.

**Build it only for a small box,** such as one holding just the base set (26
slots). At 160 slots it costs 3–7× the carriage.

## Design 2: one carriage per lane (build first)

**Tray:** `design = "carriage"`. Every trigger hole is in one line, 18 mm
from the lane centre, so one pin running down the lane reaches them all.

**Dock, per lane:**
- A GT2 belt on an MGN9 rail, a NEMA 17 with a TMC2209, and an endstop.
- The carriage holds an SG90 with a pin that rises 2 mm. It runs 18 mm off
  the lane centre, so it clears the LED strip.
- Slot N is at N × 6.94 mm from the endstop. Each tray segment sits on pegs,
  so the firmware also needs each segment's start offset. Keep that in the
  slot table, not hard-coded.
- **Phase 2 dock height:** the rail, belt and carriage need about 25–30 mm. That
  is on top of the 27 mm mechanism in the tray, so check the total against the
  box before ordering rails.

**First dock test:** one lane long enough for the 3-slot rig, built with a
28BYJ-48 stepper on 5 V before buying NEMA 17s.

## Design 3: muscle wire under every slot

**Tray:** `design = "wire"`. The triggers are in one line, as for the
carriage.

**Dock, per slot:**
- A 50 mm length of 0.1 mm Flexinol runs across the lane, under its slot.
  The slots are 6.94 mm apart, so one wire per slot fits.
- The wire pulls a small printed lever, which pushes a pin up the trigger hole.
  The lever also makes up the force: the wire pulls 1.4–1.8 N, which is close
  to what the magnet holds. A 2:1 lever halves the stroke to 1 mm, but doubles
  the force.
- Crimp beads at both ends, a light return spring, and PETG near the wire,
  not PLA.
- Wire the slots as a 13 × 13 grid with a diode per wire, so about 26 MOSFETs
  drive 160 slots. Fire one at a time.

**Use it if the carriage turns out slow or hard to keep lined up.** The magnet
can be weakened for this design by backing the screw off.

## Order of work

1. Measure the box's inside and 12 cards, and set `params.py`.
2. Print the 8-slot `tray.py` with translucent windows. Check that cards
   stand up and lift out easily, and that the windows line up with a 144/m
   strip laid under them.
3. Print `slot_test.py` (carriage layout), fit the springs, magnets and
   screws, and fire it with a paperclip. Tune the screw until it holds 12
   cards and fires with a light poke. Then run a few hundred cycles.
4. Build one dock lane with a 28BYJ-48 carriage under the rig.
5. If the carriage is a problem, try one wire under the same rig. The tray
   doesn't change.

## Open questions

- **Lid:** it re-arms every slot when pressed on. It has to push each pile down
  27 mm over the whole tray, so it needs a flat face or a rib over each lane.
- **Base cards** (Copper, Silver and so on) need wider fixed slots at one end.
  The tray only has even slots so far.
- **Steel spring next to the magnet:** in design 1 the mirrored slots put the
  spring of one slot 6.94 mm from the magnet of the next, though 7 mm higher.
  Check that the magnet doesn't grab the spring.
- **Friction against neighbours:** the paddle is a flat plate. If piles drag on
  each other, try the U-shaped pocket from 07-smart-box.md, which costs about
  1.5 mm of pitch.
