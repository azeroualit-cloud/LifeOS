"""Reflow LifeOS Diario wide displays; local deterministic transform only."""
from hashlib import sha256
from pathlib import Path
import sys

BASE_SHA = "811a2d7973b98066ef3b48ee84d91e11e3538ba9b13ef249acf367714634fbfb"


def transform(html: str) -> str:
    if sha256(html.encode()).hexdigest() != BASE_SHA:
        raise ValueError("Unexpected baseline; review the new Nutrition markup before composing.")
    cap = """#nutrition .n98:has(> .lo-nut-today) {
  /* Limit reading length across both lanes together. Room beyond this is a
     balanced page gutter, not a vacant slot inside the top row. */
  inline-size:100%;
  max-inline-size:calc(55rem + 35rem + var(--lo-space-l,16px));
  margin-inline:auto;
}
"""
    if html.count(cap) != 1:
        raise ValueError("Expected exactly one Diario width cap.")
    html = html.replace(cap, "", 1)
    start = html.index('<style id="lifeos-nutrition-diario-grid">')
    finish = html.index("</style>", start)
    css = Path(__file__).with_name("wide.css").read_text()
    return html[:finish] + css + html[finish:]


if __name__ == "__main__":
    src, dest = map(Path, sys.argv[1:])
    dest.write_bytes(transform(src.read_bytes().decode()).encode())
