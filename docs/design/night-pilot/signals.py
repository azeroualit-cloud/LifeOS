"""Add an always-readable short signal list to the existing Finance design pilot."""
from pathlib import Path
import sys

def transform(html):
    swaps = [
        ('''          <div class="lo-pilot-content">
            <div data-lo-trend-graph></div>
            <div class="lo-pilot-secondary">
              <div data-lo-trend-summary aria-live="polite"><p class="lo-trend-note">Carico lo storico delle categorie…</p></div>
              <details class="lo-pattern-disclosure lo-trend-legacy">
                <summary>Dettaglio spese e medie</summary>
                <div>${legacyCategories}${finCatAvg(d)}</div>
              </details>
            </div>
          </div>''',
         '''          <div class="lo-pilot-content lo-signals-content">
            <div class="lo-signals-list" data-lo-trend-summary aria-live="polite"><p class="lo-trend-note">Carico lo storico delle categorie…</p></div>
            <div class="lo-signals-plot" data-lo-trend-graph></div>
          </div>
          <details class="lo-pattern-disclosure lo-trend-legacy">
            <summary>Dettaglio spese e medie</summary>
            <div>${legacyCategories}${finCatAvg(d)}</div>
          </details>'''),
        ('''<details class="lo-pattern-disclosure lo-pilot-changes"><summary>Variazioni rilevanti (${model.focused.length})</summary><p class="lo-trend-note">${base}</p><ul class="lo-trend-notices" aria-label="Variazioni rilevanti">${rows}</ul></details>''',
         '''<h3 class="lo-signals-title">Spese cambiate</h3><p class="lo-trend-note">${base}</p><ul class="lo-trend-notices" aria-label="Variazioni rilevanti">${rows}</ul>'''),
        ('''        if(announce)plot.querySelector("h3").focus({preventScroll:true});''',
         '''        if(announce){
          const heading=plot.querySelector("h3");
          heading.focus({preventScroll:true});
          if(root.classList.contains("lo-pilot-trend")){
            const bounds=heading.getBoundingClientRect();
            if(bounds.bottom>innerHeight-80)heading.scrollIntoView({block:"center",behavior:"instant"});
          }
        }''')
    ]
    for before, after in swaps:
        if html.count(before) != 1: raise ValueError(f'Unexpected pilot anchor: {before[:65]}')
        html=html.replace(before,after,1)
    style=Path(__file__).with_name('signals.css').read_text()
    i=html.rindex('</body>')
    return html[:i]+'<style id="lifeos-finance-signals">'+style+'</style>\n'+html[i:]

if __name__=='__main__':
    source,dest=map(Path,sys.argv[1:])
    dest.write_text(transform(source.read_text()))
