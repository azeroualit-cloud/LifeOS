"""Render-only Nutrizione/Oggi update; leaves worker and calculation code alone."""
from pathlib import Path
import sys


def replace_one(src: str, old: str, new: str) -> str:
    if src.count(old) != 1:
        raise ValueError(f"Nutrizione anchor not unique: {old[:100]!r}")
    return src.replace(old, new, 1)


def transform(html: str) -> str:
    start = html.index("function n98Oggi(list) {")
    end = html.index("function n98Aggiungi(list) {", start)
    old = seg = html[start:end]
    seg = replace_one(seg, 'n98Card([3, 4, 6], "n98-kcal"', 'n98Card([3, 4, 6], "n98-kcal lo-nut-calories"')
    seg = replace_one(seg, 'n98Card([5, 8, 6], "", `<div class="n98-macs">`'.rstrip('`'), 'n98Card([5, 8, 6], "lo-nut-macros", `<div class="n98-macs">')
    pos = seg.index("  // Micronutrients at a glance")
    after = seg.index("  // NUTRITION-NO-MEALS", pos)
    seg = seg[:pos] + '  const overview = cards.splice(0);\n' + seg[after:]
    seg = replace_one(seg, 'listCard("Alimenti", foodsToday, [6, 8, 12], `<button type="button" class="n98-plus" data-n98-find aria-label="Aggiungi un alimento">+</button>`, "Alimenti di oggi")', 'listCard("Diario alimentare", foodsToday, [6, 8, 12], "", "Diario alimentare")')
    seg = replace_one(seg, 'listCard("Integratori", sups, [3, 4, 6], `<button type="button" class="n98-plus" data-n98-sup aria-label="Aggiungi un integratore">+</button>`, "Integratori")', 'listCard("Integratori", sups, [3, 4, 6], "", "Integratori")')
    pos = seg.index('  cards.push(n98Card([3, 4, 6], "", n98Head("Aggiungi")')
    after = seg.index('  // One tap', pos)
    seg = seg[:pos] + '  const diary = cards.splice(0);\n' + seg[after:]
    seg = replace_one(seg, '  return `<div class="n98-bento">${n98Pack(cards)}</div>`;',
'''  const actions = `<div class="lo-nut-actions">
    <button type="button" class="lo-nut-add" data-n98-find><span aria-hidden="true">+</span> Aggiungi alimento</button>
    <button type="button" class="lo-nut-sup" data-n98-sup aria-label="Aggiungi integratore">Integratore</button>
  </div>`;
  const micro = n98Card([12, 12, 12], "lo-nut-microcard", "", "Micronutrienti");
  return `<div class="n98-bento lo-nut-today">
    ${actions}
    <div class="lo-nut-overview">${overview.join("")}</div>
    <div class="lo-nut-main">
      <div class="lo-nut-diary">${diary.join("")}</div>
      <div class="lo-nut-side">${micro}</div>
    </div>
    <details class="lo-nut-more"><summary>Scorciatoie e riepilogo della settimana</summary>
      <div class="lo-nut-secondary">${cards.join("")}</div>
    </details>
  </div>`;''')
    html = replace_one(html, old, seg)
    # Use the same view-level catalog, values and goals as Statistiche; add their underlying
    # tracked components where available, without double-counting or extrapolating.
    html = replace_one(html, '    const pills = micro.map((id) => {',
'''    const trackedZero = (e, k) => {
      const values = e.app?.nutrientValues || {};
      const raw = values[k] ?? (k === "folate" ? values.folateMass : undefined);
      const amount = raw && typeof raw === "object" ? raw.amount : raw;
      return (typeof amount === "number" || (typeof amount === "string" && amount.trim() !== "")) && Number(amount) === 0;
    };
    const pills = micro.map((id) => {''')
    html = replace_one(html, '      return `<button type="button" class="n3-pill" data-n3-go="${id}" aria-label="${esc(m.title + ", " + p + " per cento")}">',
'''      const known = v > 0 || list.some((e) => trackedZero(e, id));
      return `<button type="button" class="n3-pill" data-n3-go="${id}" aria-label="${esc(m.title + ", " + (known && g > 0 ? p + " per cento" : "dato non disponibile"))}">''')
    html = replace_one(html, '${list.length ? p + "%" : "—"}</b><i><i style="width:', '${known && g > 0 ? p + "%" : "—"}</b><i><i style="width:')
    html = replace_one(html, '    card.innerHTML = n98Head("Micronutrienti", "",',
'''    const catalog = [...MICRO, ...NB_MICRO.filter(([id]) => ["vitaminK1", "vitaminK2", "epa", "dha"].includes(id))];
    const records = catalog.map(([id, title, unit]) => {
      const v = list.reduce((n, e) => n + entryValue(e, id), 0);
      const ref = goal(id);
      const known = v > 0 || list.some((e) => trackedZero(e, id));
      const pct = ref > 0 && known ? Math.round(v / ref * 100) : null;
      const number = known ? `${fmt(v)} ${esc(unit)}` : "Non registrato";
      const label = `<span>${esc(title)}</span><span class="lo-nut-microvalue"><b>${number}</b>${pct === null ? "" : `<small>${pct}% del riferimento</small>`}</span>`;
      return meta(id)
        ? `<button type="button" class="lo-nut-microrow" data-n3-go="${esc(id)}">${label}</button>`
        : `<div class="lo-nut-microrow">${label}</div>`;
    }).join("");
    const full = `<details class="lo-nut-all"><summary>Tutti i micronutrienti (${catalog.length})</summary>
      <p class="lo-nut-detailnote">Quantità registrate per il giorno selezionato. «Non registrato» non significa zero.</p>
      <div class="lo-nut-microlist">${records}</div>
    </details>`;
    card.innerHTML = n98Head("Micronutrienti", "",''')
    html = replace_one(html, 'Fissa un valore</small><b>+</b></button>`}</div>`;', 'Fissa un valore</small><b>+</b></button>`}</div>` + full;')
    # Preserve open disclosure while async usage/stack/weekly results repaint the current day.
    html = replace_one(html, '    if (fd.entries && fd.day && S.months.has(fd.day.slice(0, 7)))',
'''    const openControls = n98.view === "oggi"
      ? [...document.querySelectorAll('#nutrition .lo-nut-today details[open]')].map((el) => el.className) : [];
    if (fd.entries && fd.day && S.months.has(fd.day.slice(0, 7)))''')
    html = replace_one(html, '    if (root && n98.view === "oggi") oggi(root);',
'''    if (root && n98.view === "oggi") {
      oggi(root);
      for (const el of root.querySelectorAll(".lo-nut-today details")) if (openControls.includes(el.className)) el.open = true;
    }''')
    tail = html.rfind("</body>")
    if tail == -1 or 'id="lifeos-nutrition-hierarchy"' in html:
        raise ValueError("Missing closing body or duplicate Nutrizione styling")
    css = Path(__file__).with_name("nutrition.css").read_text()
    return html[:tail] + '<style id="lifeos-nutrition-hierarchy">\n' + css + '</style>\n' + html[tail:]


if __name__ == "__main__":
    inp, out = map(Path, sys.argv[1:])
    out.write_text(transform(inp.read_text()))
