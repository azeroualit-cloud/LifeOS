"""Install shared alignment primitives and structure without touching calculations."""
from pathlib import Path
HERE=Path(__file__).resolve().parent

def once(source,old,new):
    if source.count(old)!=1:
        raise RuntimeError('Unexpected common layout anchor '+old[:70])
    return source.replace(old,new,1)

def transform(html):
    s=once(html,'<h2>Dove va lo stipendio</h2><div class="sc-mode"','<h2>Dove va lo stipendio</h2><div class="lo-salary-controls"><div class="sc-mode"')
    s=once(s,'</b></span></div>${scMode === "area" ? stack','</b></span></div></div>${scMode === "area" ? stack')
    s=once(s,'<div class="sc-chips" style="--rows:${Math.ceil(groups.length / 2)}">','<div class="sc-chips">')
    s=once(s,'@media(max-width:620px){.sankey>.sc-tm,#budget .sankey>.sc-tm{aspect-ratio:auto;height:680px}}',
          '@media(max-width:620px){.sankey>.sc-tm,#budget .sankey>.sc-tm{aspect-ratio:4/5;height:auto;min-block-size:0}}')
    # Put activity history with the actual alerts, and configuration/health in a separate rail.
    section='<section class="al9-card"><div class="al9-ct"><h2>Arrivati sull\'iPhone</h2>'
    start=s.index(section)
    stop=s.index('</section>',start)+len('</section>')
    history=s[start:stop]
    s=s[:start]+s[stop:]
    rail='</section></div>\n      <div class="al9-col">\n        <section class="al9-card"><div class="al9-ct"><h2>Riepilogo della settimana'
    s=once(s,rail,'</section>\n        '+history+'</div>\n      <div class="al9-col lo-alert-settings">\n        <section class="al9-card"><div class="al9-ct"><h2>Riepilogo della settimana')
    s=once(s,'<div class="al9-cols"><div class="al9-col">','<div class="al9-cols"><div class="al9-col lo-alert-primary">')
    pos=s.rfind('</body>')
    if pos<0 or '</html>' not in s[pos:]:raise RuntimeError('Missing document end')
    return s[:pos]+'\n<style id="lifeos-shared-layout-20261220">'+(HERE/'layout.css').read_text()+'</style>\n'+s[pos:]
