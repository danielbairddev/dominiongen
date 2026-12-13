"""Phase 1 lane tray segment: passive storage with an LED window under every slot.

The same tray serves all three firing designs; only phase 2 differs (slot_test.py).

Bambu + AMS: this writes the body and the windows as two STLs. Select both in
Bambu Studio's import, answer Yes to "load as a single object with multiple
parts", then give the windows translucent PETG. They print fused to the body.

    .venv/Scripts/python tray.py                 # 2 lanes x 8 slots test tray
    .venv/Scripts/python tray.py --slots 20 --open-end
"""

import argparse
from pathlib import Path

from build123d import Compound, Part, export_step, export_stl

from params import (
    BED, DIVIDER_H, DIVIDER_T, EPS, FLOOR_T, FOOT, FOOT_H, LANE_PITCH, PEG_D, PITCH,
    WALL, WINDOW, block, divider, lane_cy, lane_y0, rod, slot_cx,
)


def size(lanes: int, slots: int, cap_end: bool) -> tuple[float, float, float]:
    length = slots * PITCH + (DIVIDER_T if cap_end else 0)
    width = lanes * LANE_PITCH + WALL
    return length, width, FLOOR_T + DIVIDER_H


def window_cutouts(lanes: int, slots: int) -> Part:
    cuts = [
        block(slot_cx(k) - WINDOW[0] / 2, lane_cy(i) - WINDOW[1] / 2, -EPS,
              WINDOW[0], WINDOW[1], FLOOR_T + 2 * EPS)
        for i in range(lanes)
        for k in range(slots)
    ]
    return Part() + cuts


def feet(length: float, width: float) -> Part:
    out = Part()
    for x in (0, length - FOOT[0]):
        for y in (0, width - FOOT[1]):
            pad = block(x, y, -FOOT_H, FOOT[0], FOOT[1], FOOT_H + EPS)
            out += pad - rod(x + FOOT[0] / 2, y + FOOT[1] / 2, -FOOT_H - EPS, PEG_D, FOOT_H)
    return out


def body(lanes: int = 2, slots: int = 8, cap_end: bool = True) -> Part:
    length, width, height = size(lanes, slots, cap_end)
    parts = [block(0, 0, 0, length, width, FLOOR_T)]
    parts += [block(0, i * LANE_PITCH, 0, length, WALL, height) for i in range(lanes + 1)]
    xs = [k * PITCH for k in range(slots)] + ([slots * PITCH] if cap_end else [])
    parts += [divider(x, lane_y0(i), FLOOR_T) for x in xs for i in range(lanes)]
    parts.append(feet(length, width))
    return Part() + parts - window_cutouts(lanes, slots)


def windows(lanes: int = 2, slots: int = 8, cap_end: bool = True) -> Part:
    length, width, _ = size(lanes, slots, cap_end)
    return window_cutouts(lanes, slots) & block(0, 0, 0, length, width, FLOOR_T)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--lanes", type=int, default=2, help="2 per tray fits a 256 mm bed")
    ap.add_argument("--slots", type=int, default=8, help="8 = short test tray; ~20 for a real segment")
    ap.add_argument("--open-end", action="store_true",
                    help="middle segment: leave the far end open for the next segment's first divider")
    ap.add_argument("--out", type=Path, default=Path(__file__).parent / "out")
    a = ap.parse_args()

    cap_end = not a.open_end
    length, width, height = size(a.lanes, a.slots, cap_end)
    print(f"Segment {length:.2f} x {width:.2f} x {height + FOOT_H:.2f} mm")
    if length > BED[0] or width > BED[1]:
        raise SystemExit("Segment is larger than the bed")

    a.out.mkdir(exist_ok=True)
    name = f"tray-{a.lanes}x{a.slots}"
    b, w = body(a.lanes, a.slots, cap_end), windows(a.lanes, a.slots, cap_end)
    export_stl(b, a.out / f"{name}-body.stl")
    export_stl(w, a.out / f"{name}-windows.stl")
    export_step(Compound(children=[b, w]), a.out / f"{name}.step")
    print(f"Wrote {name}-body.stl, {name}-windows.stl, {name}.step to {a.out}")


if __name__ == "__main__":
    main()
