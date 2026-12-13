"""Shared dimensions for every smart-box part, in mm.

Measure real cards and the box before trusting these (07-smart-box.md, next steps).
"""

from build123d import Align, Box, Cylinder, Ellipse, Part, Plane, Pos, extrude

# Cards
CARD_W = 59.0  # short edge: stands across the lane
CARD_H = 91.0
CARD_T = 0.3  # unsleeved. Sleeved is about 0.55
PILE_CARDS = 12

# Slots
# 6.94 = LED spacing of a 144 LED/m strip, so one LED sits under each slot.
# Sleeved cards need about 10, which no strip matches.
PITCH = 6.94
DIVIDER_T = 1.2
# Tall enough to keep guiding a pile that has popped up 20 mm.
DIVIDER_H = 35.0
# U-notch in the top of each divider so a pile is easy to pinch.
SCOOP_W = 26.0
SCOOP_D = 14.0

# Lanes
LANE_CLEAR = 1.0  # gap between card edge and lane wall, each side
WALL = 1.6
LANE_IN = CARD_W + 2 * LANE_CLEAR
LANE_PITCH = LANE_IN + WALL

# Floor and dock
FLOOR_T = 2.0
# LED window under each slot centre: (along lane, across lane).
WINDOW = (4.0, 10.0)
# Feet under the tray. Each has a hole that drops onto a dock peg,
# so every segment lines up with the LED strip on its own.
FOOT = (10.0, 10.0)
FOOT_H = 3.0
PEG_D = 3.2

# Printer
BED = (256.0, 256.0)  # X1, P1, P2S, A1. A1 mini: (180, 180)

EPS = 0.01
MIN = (Align.MIN, Align.MIN, Align.MIN)
CYL = (Align.CENTER, Align.CENTER, Align.MIN)


# The pile in slot k sits between slot_x0 and slot_x1, measured from the segment start.
# The divider for slot k is at its start; the next slot's divider closes it.
def slot_x0(k: int) -> float:
    return k * PITCH + DIVIDER_T


def slot_x1(k: int) -> float:
    return (k + 1) * PITCH


def slot_cx(k: int) -> float:
    return (slot_x0(k) + slot_x1(k)) / 2


# Lane i's inner space runs from lane_y0(i) to lane_y0(i) + LANE_IN.
def lane_y0(i: int) -> float:
    return i * LANE_PITCH + WALL


def lane_cy(i: int) -> float:
    return lane_y0(i) + LANE_IN / 2


def block(x: float, y: float, z: float, l: float, w: float, h: float) -> Part:
    """Box with its low corner at (x, y, z)."""
    return Pos(x, y, z) * Box(l, w, h, align=MIN)


def rod(x: float, y: float, z: float, d: float, h: float) -> Part:
    """Upright cylinder standing on (x, y, z)."""
    return Pos(x, y, z) * Cylinder(d / 2, h, align=CYL)


def divider(x: float, y0: float, z0: float) -> Part:
    """One divider across a lane, low corner at (x, y0, z0), with the finger scoop cut."""
    plate = block(x, y0 - EPS, z0 - EPS, DIVIDER_T, LANE_IN + 2 * EPS, DIVIDER_H + EPS)
    # Elliptical notch: SCOOP_W wide across the lane, SCOOP_D deep from the top.
    face_plane = Plane(
        origin=(x - EPS, y0 + LANE_IN / 2, z0 + DIVIDER_H), x_dir=(0, 1, 0), z_dir=(1, 0, 0)
    )
    notch = face_plane * Ellipse(SCOOP_W / 2, SCOOP_D)
    return plate - extrude(notch, DIVIDER_T + 2 * EPS)
