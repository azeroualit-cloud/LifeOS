"""Reflow Diario only against the audited Nutrition baseline. No release side effects."""
from hashlib import sha256
from pathlib import Path
import sys

BASE_SHA = "bab9807bf51ba616598b9172b09cadfe2412e220018cb3446e9fad7615e0867e"


def replace_one(src: str, old: str, new: str) -> str:
    if src.count(old) != 1:
        raise ValueError(f"Diario layout anchor not unique: {old[:90]!r}")
    return src.replace(old, new, 1)


def transform(html: str) -> str:
    if sha256(html.encode()).hexdigest() != BASE_SHA:
        raise ValueError("Unexpected baseline; review the new Nutrition markup before composing.")
    html = replace_one(
        html,
        '''  if (sups.length) cards.push(listCard("Integratori", sups, [3, 4, 6], "", "Integratori"));
  const diary = cards.splice(0);''',
        '''  const diary = cards.splice(0);
  const supplements = sups.length ? listCard("Integratori", sups, [3, 4, 6], "", "Integratori") : "";''',
    )
    html = replace_one(
        html,
        '''    <div class="lo-nut-overview">${overview.join("")}</div>
    <div class="lo-nut-main">
      <div class="lo-nut-diary">${diary.join("")}</div>
      <div class="lo-nut-side">${micro}</div>
    </div>
    <details class="lo-nut-more"><summary>Scorciatoie e riepilogo della settimana</summary>
      <div class="lo-nut-secondary">${cards.join("")}</div>
    </details>''',
        '''    <div class="lo-nut-main">
      <div class="lo-nut-primary">
        <div class="lo-nut-overview">${overview.join("")}</div>
        <div class="lo-nut-diary">${diary.join("")}</div>
      </div>
      <div class="lo-nut-side">${micro}${supplements}
        <details class="lo-nut-more"><summary>Scorciatoie e riepilogo della settimana</summary>
          <div class="lo-nut-secondary">${cards.join("")}</div>
        </details>
      </div>
    </div>''',
    )
    start = html.index('<style id="lifeos-nutrition-date-compact">')
    finish = html.index("</style>", start) + len("</style>")
    css = Path(__file__).with_name("grid.css").read_text()
    return html[:start] + '<style id="lifeos-nutrition-diario-grid">\n' + css + '</style>' + html[finish:]


if __name__ == "__main__":
    src, dest = map(Path, sys.argv[1:])
    dest.write_bytes(transform(src.read_bytes().decode()).encode())
