"""Phase 2 test rig: a few spring-loaded slots with a magnet catch, in one lane.

This is prototype 1 from 07-smart-box.md. Poke a paperclip up through a
trigger hole to fire a slot; push the pile down to re-arm it.

The three firing designs need the same slot. They differ only in where the
trigger hole sits under each slot, which --design sets:
  carriage, wire: every trigger in one line, so one carriage or one row of
                  wires reaches them all
  servo:          odd slots are mirrored, so the triggers fall in two staggered
                  rows and each servo gets two slot pitches (13.9 mm) of room

Bought parts per slot:
  spring   McMaster 9657K45 (4.75 OD, 44 free, solid at 13)
  magnet   3.2 x 1.6 disc (K&J D21B), pressed into the bottom of the catch post
  screw    M3, plain or zinc steel, NOT stainless, threaded up from below.
           Its tip is the catch: turn it to set the gap and so the hold force.
           (An M3 washer is 7 mm across and will not fit the 6.94 mm pitch.)

    .venv/Scripts/python slot_test.py --design servo
"""

import argparse
from pathlib import Path

from build123d import Compound, Cone, Part, Plane, Pos, export_step, export_stl, mirror

from params import (
    CYL, DIVIDER_H, DIVIDER_T, EPS, LANE_IN, LANE_PITCH, PITCH, WALL, WINDOW,
    block, divider, lane_cy, rod, slot_cx,
)

# Mechanism
LIFT = 20.0  # how far a pile pops up
BASE_T = 3.0  # bottom plate: screw and trigger holes go through it
POST_LEN = 24.0  # catch post; longer than LIFT so it never leaves its bore
# Spring length when armed. Rate 0.05 N/mm, free 44:
# 1.35 N armed, still 0.35 N at the top of the stroke.
SPRING_ARMED = 17.0
SPRING_BORE_D = 5.4
STEM_D = 3.4  # guides the spring from inside
STEM_LEN = 10.0
POST = (4.8, 9.4)  # catch post section (along lane, across lane)
BORE_CLEAR = 0.3  # each side, post in its bore
PADDLE_T = 2.4
PADDLE_CLEAR = 0.3  # each side, paddle between dividers
MAGNET = (3.3, 1.7)  # pocket (diameter, depth)
SCREW_HOLE = 2.8  # M3 self-threading into the print
TRIGGER_D = 2.4
CATCH_OFF = 18.0  # catch post distance from lane centre; the spring sits opposite
SCREW_OFF = -2.2  # within the post: screw under the magnet
TRIGGER_OFF = 2.4  # within the post: trigger hole beside the screw

Z_M = BASE_T + POST_LEN  # top of the mechanism block; the armed paddle rests here
CY = lane_cy(0)
DESIGNS = ("carriage", "wire", "servo")


class Rig:
    def __init__(self, design: str = "carriage", slots: int = 3):
        self.design, self.slots = design, slots
        self.length = slots * PITCH + DIVIDER_T
        self.width = LANE_PITCH + WALL

    def side(self, k: int) -> int:
        return -1 if self.design == "servo" and k % 2 == 1 else 1

    def catch_y(self, k: int) -> float:
        return CY + self.side(k) * CATCH_OFF

    def spring_y(self, k: int) -> float:
        return CY - self.side(k) * CATCH_OFF

    def housing(self) -> Part:
        parts = [block(0, 0, 0, self.length, self.width, Z_M)]
        parts += [block(0, i * LANE_PITCH, 0, self.length, WALL, Z_M + DIVIDER_H) for i in (0, 1)]
        parts += [divider(k * PITCH, WALL, Z_M) for k in range(self.slots + 1)]
        cuts = []
        for k in range(self.slots):
            x, s, cy = slot_cx(k), self.side(k), self.catch_y(k)
            cuts += [
                rod(x, self.spring_y(k), Z_M - SPRING_ARMED, SPRING_BORE_D, SPRING_ARMED + EPS),
                block(x - POST[0] / 2 - BORE_CLEAR, cy - POST[1] / 2 - BORE_CLEAR, BASE_T,
                      POST[0] + 2 * BORE_CLEAR, POST[1] + 2 * BORE_CLEAR, POST_LEN + EPS),
                # screw from below, trigger hole beside it
                rod(x, cy + s * SCREW_OFF, -EPS, SCREW_HOLE, BASE_T + 2 * EPS),
                rod(x, cy + s * TRIGGER_OFF, -EPS, TRIGGER_D, BASE_T + 2 * EPS),
                # light pipe: the dock LED under the lane centre lights a translucent paddle,
                # in the same place as the phase 1 window, so one strip serves both trays
                block(x - WINDOW[0] / 2, CY - WINDOW[1] / 2, -EPS, WINDOW[0], WINDOW[1], Z_M + 2 * EPS),
            ]
        return Part() + parts - cuts

    def lifter(self, k: int) -> Part:
        """One lifter for slot k, centred on x = 0, armed, paddle bottom at z = 0."""
        s = self.side(k)
        pw = PITCH - DIVIDER_T - 2 * PADDLE_CLEAR
        pl = LANE_IN - 2 * PADDLE_CLEAR
        paddle = block(-pw / 2, CY - pl / 2, 0, pw, pl, PADDLE_T)
        # spring stem, tip chamfered so the spring finds it
        sy = self.spring_y(k)
        stem = rod(0, sy, -STEM_LEN, STEM_D, STEM_LEN + EPS)
        tip = Pos(0, sy, -STEM_LEN - 1) * Cone((STEM_D - 1.2) / 2, STEM_D / 2, 1 + EPS, align=CYL)
        # catch post with the magnet in its foot
        cy = self.catch_y(k)
        post = block(-POST[0] / 2, cy - POST[1] / 2, -POST_LEN, POST[0], POST[1], POST_LEN + EPS)
        post -= rod(0, cy + s * SCREW_OFF, -POST_LEN - EPS, MAGNET[0], MAGNET[1] + EPS)
        return paddle + stem + tip + post

    def lifters_for_print(self) -> Part:
        """Paddles flat on the bed, posts up."""
        return Part() + [
            Pos(k * (PITCH + 4), 0, PADDLE_T) * mirror(self.lifter(k), Plane.XY)
            for k in range(self.slots)
        ]

    def assembled(self, fired: list[bool]) -> Compound:
        """Housing and lifters as separate solids, for viewing only."""
        lifters = [
            Pos(slot_cx(k), 0, Z_M + (LIFT if fired[k] else 0)) * self.lifter(k)
            for k in range(self.slots)
        ]
        return Compound(children=[self.housing(), *lifters])


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--design", choices=DESIGNS, default="carriage")
    ap.add_argument("--slots", type=int, default=3, help="3 so the middle slot rubs on real neighbours")
    ap.add_argument("--out", type=Path, default=Path(__file__).parent / "out")
    a = ap.parse_args()

    rig = Rig(a.design, a.slots)
    print(f"Rig {rig.length:.2f} x {rig.width:.2f} x {Z_M + DIVIDER_H:.2f} mm")
    a.out.mkdir(exist_ok=True)
    name = f"slot-test-{a.design}"
    export_stl(rig.housing(), a.out / f"{name}-housing.stl")
    export_stl(rig.lifters_for_print(), a.out / f"{name}-lifters.stl")
    # Preview: the middle slot popped, the rest armed.
    fired = [k == a.slots // 2 for k in range(a.slots)]
    export_step(rig.assembled(fired), a.out / f"{name}-preview.step")
    print(f"Wrote {name}-housing.stl, {name}-lifters.stl, {name}-preview.step to {a.out}")


if __name__ == "__main__":
    main()
