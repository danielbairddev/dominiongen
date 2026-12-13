"""Draw line-art previews (SVG) of the test tray and the slot-test rigs into out/.

    .venv/Scripts/python preview.py
"""

from pathlib import Path

from build123d import Compound, ExportSVG, LineType, Pos

import slot_test
import tray

OUT = Path(__file__).parent / "out"


def draw(shape, path: Path, eye=(-1, -1.6, 1.1)) -> None:
    visible, hidden = shape.project_to_viewport(eye, viewport_up=(0, 0, 1))
    size = max(*shape.bounding_box().size)
    svg = ExportSVG(scale=120 / size)  # drawing about 150 mm across
    svg.add_layer("visible", line_weight=0.3)
    svg.add_layer("hidden", line_weight=0.15, line_type=LineType.ISO_DOT)
    svg.add_shape(hidden, layer="hidden")
    svg.add_shape(visible, layer="visible")
    svg.write(path)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    draw(Compound(children=[tray.body(), tray.windows()]), OUT / "tray-2x8.svg")
    # Carriage and servo side by side, each with its middle slot popped.
    rigs = [
        Pos(i * 40, 0, 0) * slot_test.Rig(d).assembled([False, True, False])
        for i, d in enumerate(("carriage", "servo"))
    ]
    draw(Compound(children=rigs), OUT / "slot-test.svg")
    print(f"Wrote tray-2x8.svg, slot-test.svg to {OUT}")


if __name__ == "__main__":
    main()
