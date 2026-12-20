"""Offline-only Finance visual-system pilot against the audited web baseline."""
from hashlib import sha256
from pathlib import Path
import sys

BASE_SHA = "465536e3b61d5722906bff88e3778cc2f24468cf1d26f3c269ca8f91baaf785a"


def one(src, a, b):
    if src.count(a) != 1:
        raise ValueError(f"Pilot anchor not unique: {a[:65]!r}")
    return src.replace(a, b, 1)


def transform(html):
    if sha256(html.encode()).hexdigest() != BASE_SHA:
        raise ValueError("Unexpected baseline; review the new Finance template.")
    html=one(html,"${finMonthCard(d)}${finNextSalary(d)}${budgetSankey(d)}", "${loTrendCard(d,ch.cat)}${finMonthCard(d)}${finNextSalary(d)}${budgetSankey(d)}")
    html=one(html,'${ch.pace}</div>${loTrendCard(d,ch.cat)}${finPlans(d)}','${ch.pace}</div>${finPlans(d)}')
    html=one(html,
        '''        return `<section class="finance-chart lo-trend-card" data-lo-trend-key="${escapeHtml(key)}">
          <div class="finance-heading"><h2>Spese da tenere d’occhio</h2></div>
          <div data-lo-trend-summary aria-live="polite"><p class="lo-trend-note">Carico lo storico delle categorie…</p></div>
          <div class="lo-trend-filters" hidden><label>Esplora una categoria<select data-lo-trend-cat aria-label="Categoria di spesa"></select></label></div>
          <div data-lo-trend-graph></div>
          <details class="lo-trend-legacy">
            <summary>Dettaglio spese e medie</summary>
            <div>${legacyCategories}${finCatAvg(d)}</div>
          </details>
        </section>`;''',
        '''        return `<section class="finance-chart lo-trend-card lo-pilot-trend" data-lo-trend-key="${escapeHtml(key)}" aria-labelledby="lo-pilot-heading">
          <header class="lo-pattern-header">
            <h2 class="lo-pattern-title" id="lo-pilot-heading">Andamento per categoria</h2>
            <button type="button" class="save lo-pattern-primary" data-new-transaction="Spesa"><span aria-hidden="true">+</span> Nuova spesa</button>
          </header>
          <div class="lo-trend-filters" hidden><label>Categoria<select data-lo-trend-cat aria-label="Categoria di spesa"></select></label></div>
          <div class="lo-pilot-content">
            <div data-lo-trend-graph></div>
            <div class="lo-pilot-secondary">
              <div data-lo-trend-summary aria-live="polite"><p class="lo-trend-note">Carico lo storico delle categorie…</p></div>
              <details class="lo-pattern-disclosure lo-trend-legacy">
                <summary>Dettaglio spese e medie</summary>
                <div>${legacyCategories}${finCatAvg(d)}</div>
              </details>
            </div>
          </div>
        </section>`;''')
    html=one(html,
        '''          summary.innerHTML=`<p class="lo-trend-note">${base}</p>`+(rows
            ? `<ul class="lo-trend-notices" aria-label="Variazioni rilevanti">${rows}</ul>`
            : `<p class="lo-trend-empty">${model.baseline.length<2?"Servono almeno due mesi precedenti con dati per segnalare variazioni.":"Nessuna variazione di spesa rilevante."}</p>`);''',
        '''          summary.innerHTML=rows
            ? `<details class="lo-pattern-disclosure lo-pilot-changes"><summary>Variazioni rilevanti (${model.focused.length})</summary><p class="lo-trend-note">${base}</p><ul class="lo-trend-notices" aria-label="Variazioni rilevanti">${rows}</ul></details>`
            : `<p class="lo-trend-note">${base}</p><p class="lo-trend-empty">${model.baseline.length<2?"Servono almeno due mesi precedenti con dati per segnalare variazioni.":"Nessuna variazione di spesa rilevante."}</p>`;''')
    html=one(html,
        '''          select.value=model.labels.has(loTrendSelected.category)?loTrendSelected.category:"";''',
        '''          const latest=model.history.get(model.reference);
          const primary=model.focused[0]?.name || (latest ? [...latest].sort((a,b)=>b[1]-a[1])[0]?.[0] : "");
          select.value=model.labels.has(loTrendSelected.category)?loTrendSelected.category:(primary||"");''')
    html=one(html,
        '''        plot.innerHTML=`<figure class="lo-trend-chart">
          <h3${announce?' tabindex="-1"':""}>${name}: andamento mensile</h3>
          ${benchmark}
          <ol class="lo-trend-bars" aria-label="Spesa negli ultimi sei mesi chiusi">${bars}</ol>
          <figcaption>Ultimi 6 mesi chiusi. I mesi senza dati sono lasciati vuoti.</figcaption>
          ${partial}
          <details class="lo-trend-values"><summary>Importi per mese · 12 mesi</summary><dl>${values.map(x=>`<dt>${escapeHtml(label(x))}</dt><dd>${amount(x)}</dd>`).join("")}</dl></details>
        </figure>`;''',
        '''        const lastClosed=recent.find(x=>x.month===model.reference);
        const signal=model.focused.find(r=>r.name===key);
        const change=signal?`<span class="lo-pilot-delta"><strong>${signal.delta>0?"+":"−"}${exactEuro(Math.abs(signal.delta)/100)}</strong> rispetto alla media precedente</span>`:"";
        const focus=lastClosed&&lastClosed.value!==null
          ? `<p class="lo-pilot-stat"><b>${amount(lastClosed)}</b><span>${escapeHtml(label(lastClosed))}</span>${change}</p>` : "";
        plot.innerHTML=`<figure class="lo-trend-chart">
          <h3${announce?' tabindex="-1"':""}>${name}: andamento mensile</h3>
          ${focus}
          <ol class="lo-trend-bars" aria-label="Spesa negli ultimi sei mesi chiusi">${bars}</ol>
          <figcaption>Ultimi 6 mesi chiusi. I mesi senza dati sono lasciati vuoti.</figcaption>
          <details class="lo-pattern-disclosure lo-trend-values"><summary>Importi per mese · 12 mesi</summary>${benchmark}${partial}<dl>${values.map(x=>`<dt>${escapeHtml(label(x))}</dt><dd>${amount(x)}</dd>`).join("")}</dl></details>
        </figure>`;''')
    html=one(html,
        '<span class="lo-trend-month" aria-hidden="true">${escapeHtml(caption)}</span></li>',
        '<span class="lo-trend-month" aria-hidden="true">${escapeHtml(caption)}</span><span class="lo-pilot-bar-value" aria-hidden="true">${x.value===null?"—":amount(x)}</span></li>')
    # Let the shared section heading opt out of two legacy "all cards are
    # secondary" rules instead of adding another specificity escalation.
    html=one(html,
        ':is(.os-card,.card,.fh-card,.finance-recent,.finance-chart) h2{',
        ':is(.os-card,.card,.fh-card,.finance-recent,.finance-chart) h2:not(.lo-pattern-title){')
    html=one(html,
        ':is(.card,.os-card,.fh-card,.finance-chart) :is(h2,h3,.card-title){',
        ':is(.card,.os-card,.fh-card,.finance-chart) :is(h2,h3,.card-title):not(.lo-pattern-title){')
    style=Path(__file__).with_name("pilot.css").read_text()
    i=html.rfind("</body>")
    assert i != -1
    return html[:i] + '<style id="lifeos-design-pilot-finance">\n' + style + '\n</style>\n' + html[i:]


if __name__ == "__main__":
    src,dest=map(Path,sys.argv[1:])
    dest.write_bytes(transform(src.read_bytes().decode()).encode())
