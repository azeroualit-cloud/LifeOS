"""One intrinsic, reusable control rhythm for the page and Finance header."""
from pathlib import Path
import sys

STYLE = r"""
<style id="lifeos-responsive-toolbar">
@property --lo-toolbar-target {syntax:"<length>";inherits:true;initial-value:44px}
.top{
  --lo-rail-gap:var(--lo-space-s,var(--s2,.5rem));
  --lo-rail-pad:var(--lo-space-m,var(--s3,.75rem));
  --lo-toolbar-target:max(var(--lo-control,var(--tap,2.75rem)),44px);
  --lo-control-size:var(--lo-toolbar-target);
  --lo-control-border:1px;
  --lo-control-radius:var(--r-md,.65rem);
  --lo-control-icon:var(--lo-icon,1.15em);
}
.top .lo-page-toolbar{
  display:flex;flex-wrap:wrap;align-items:center;gap:var(--lo-rail-gap);
  min-inline-size:0;min-block-size:var(--lo-control-size)
}
.top .lo-page-toolbar h1{
  order:0;flex:1 1 max-content;min-inline-size:min(100%,6ch);
  margin:0;overflow-wrap:anywhere
}
.top .lo-page-toolbar .header-tools{order:2;min-inline-size:0;gap:var(--lo-rail-gap)}
.top .lo-page-toolbar>.theme-toggle{order:3;flex:none}
.top .lo-page-toolbar .home-pills{order:4;flex-wrap:wrap}
.top .lo-page-toolbar :is(#deskLaunch,.theme-toggle,.header-tools .fab-button,.page-actions summary){
  min-block-size:var(--lo-control-size);block-size:auto;align-self:stretch
}
.top .lo-page-toolbar :is(.theme-toggle,.header-tools .fab-button,.page-actions summary){
  inline-size:var(--lo-control-size)
}
.top .lo-page-toolbar #deskLaunch{
  order:1;flex:0 1 auto;min-inline-size:0;max-inline-size:100%;
  margin-inline:0;padding-inline:var(--lo-rail-pad);gap:var(--lo-rail-gap);
  border-radius:var(--lo-control-radius)
}
.top .lo-page-toolbar #deskLaunch .rp-search-label svg{
  inline-size:var(--lo-control-icon);block-size:var(--lo-control-icon);flex:none
}
.top .lo-period-toolbar:not(.hidden){
  display:flex;align-items:center;justify-content:flex-start;flex-wrap:wrap;
  gap:var(--lo-rail-gap);min-inline-size:0
}
.top .lo-period-toolbar .sync:empty{display:none}
.top .lo-period-toolbar .sync{margin-inline-start:auto}
.top .lo-month-toolbar{
  display:grid;grid-template-columns:var(--lo-control-size) minmax(0,1fr) var(--lo-control-size);
  align-items:stretch;gap:0;flex:0 1 auto;max-inline-size:100%;min-inline-size:0;
  min-block-size:var(--lo-control-size);margin:0;padding:0;
  border:0;border-radius:var(--lo-control-radius);
  background:var(--surface-2);color:var(--ink);box-shadow:inset 0 0 0 1px var(--line)
}
.top .lo-month-toolbar>button{
  display:grid;place-items:center;block-size:auto;inline-size:100%;
  min-inline-size:0;min-block-size:calc(var(--lo-control-size) - 2 * var(--lo-control-border));
  padding:0;border:0;border-radius:0;background:transparent;color:inherit
}
.top .lo-month-toolbar>button:first-child{border-inline-end:1px solid var(--line)}
.top .lo-month-toolbar>button:last-child{border-inline-start:1px solid var(--line)}
.top .lo-month-value{
  display:flex;align-items:center;justify-content:center;position:relative;
  min-inline-size:0;gap:var(--lo-rail-gap);padding-inline:var(--lo-rail-pad);cursor:pointer
}
.top .lo-month-value #period-label{
  flex:0 1 auto;min-inline-size:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  color:inherit;text-transform:none;font-variant-numeric:tabular-nums
}
.top .lo-month-value #period-pick{
  position:absolute;inset:0;inline-size:100%;block-size:100%;min-block-size:0;cursor:pointer
}
.top .lo-month-value:focus-within,.top .lo-month-toolbar>button:focus-visible{
  outline:2px solid var(--accent,var(--ink));outline-offset:-3px
}
.top .lo-month-value .lo-tool-icon{pointer-events:none}
.top .lo-tool-icon{display:block;inline-size:var(--lo-control-icon);block-size:var(--lo-control-icon);flex:none}
.top .lo-toolbar-actions-shell{
  flex:1 1 30rem;min-inline-size:0;max-inline-size:min(100%,40rem);container-type:inline-size
}
body:not([data-view="overview"]) .top .lo-finance-tools{display:none}
.top .lo-toolbar-actions{
  display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,calc((100% - var(--lo-rail-gap)) / 2)),1fr));
  align-items:stretch;gap:var(--lo-rail-gap)
}
@container (inline-size >= 32rem){
  .top .lo-toolbar-actions{grid-template-columns:repeat(auto-fit,minmax(min(100%,7.5rem),1fr))}
}
@container (inline-size < 15rem){
  .top .lo-toolbar-actions{grid-template-columns:minmax(0,1fr)}
}
.top .lo-toolbar-actions .lo-tool-control{
  display:grid;grid-template-columns:var(--lo-control-icon) minmax(0,1fr);
  align-items:center;gap:var(--lo-rail-gap);min-inline-size:0;min-block-size:var(--lo-control-size);
  padding: .5em var(--lo-rail-pad);text-align:start;
  border:1px solid var(--line);border-radius:var(--lo-control-radius);background:var(--surface-2);color:var(--ink);
  overflow-wrap:anywhere;line-height:1.2
}
.top .lo-toolbar-actions .lo-tool-control.primary-pill{border-radius:var(--lo-control-radius)}
@media (hover:hover) {
  .top .lo-toolbar-actions .lo-tool-control:not(.primary-pill):hover,
  .top .lo-month-toolbar>button:hover{background:var(--surface-3,var(--surface))!important}
}
</style>
"""

ICONS = {
    "back":"m14.5 5.5-6.5 6.5 6.5 6.5",
    "next":"m9.5 5.5 6.5 6.5-6.5 6.5",
    "down":"m5.5 9.5 6.5 6.5 6.5-6.5",
    "add":"M12 5v14M5 12h14",
    "plan":"M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M12 7h8m-4-4v8M8 16h8",
    "budget":"M3 9h18v11H3zM3 9l2-4h14l2 4m-5 5h3",
    "analysis":"M4 20h16M7 16v-4m5 4V8m5 8V4",
}

def icon(key):
    return '<svg class="lo-tool-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+ICONS[key]+'"/></svg>'


def action(attrs,key,label,primary=False):
    return '<button type="button" class="lo-tool-control'+(' primary-pill' if primary else '')+'" '+attrs+'>'+icon(key)+'<span>'+label+'</span></button>'


def transform(html):
    def edit(old,new):
        nonlocal html
        if html.count(old)!=1:
            raise ValueError(f"Shared toolbar anchor changed: {old[:120]}")
        html=html.replace(old,new,1)
    edit(
        '<div class="page-heading"><button class="theme-toggle" type="button" aria-label="Impostazioni" title="Impostazioni"></button><h1 id="page-title">Dashboard</h1><div id="home-pills" class="home-pills" aria-label="Oggi"></div><div class="header-tools"><div id="page-actions" class="page-actions" aria-label="Azioni pagina"></div><div id="page-fab" class="page-fab"></div></div></div>',
        '<div class="page-heading lo-page-toolbar"><h1 id="page-title">Dashboard</h1><div class="header-tools"><div id="page-actions" class="page-actions" aria-label="Azioni pagina"></div><div id="page-fab" class="page-fab"></div></div><button class="theme-toggle" type="button" aria-label="Impostazioni" title="Impostazioni"></button><div id="home-pills" class="home-pills" aria-label="Oggi"></div></div>',
    )
    old_actions='<div class="finance-actions"><button data-new-transaction="Spesa" class="primary-pill"><span aria-hidden="true">+</span>Nuova spesa</button><button data-new-extra><span aria-hidden="true">+</span>Nuovo piano</button><button data-view="budget"><span aria-hidden="true">◔</span>Budget</button><button data-view="analysis"><span aria-hidden="true">≋</span>Analisi</button></div>'
    controls=''.join([
        action('data-new-transaction="Spesa"',"add","Nuova spesa",True),
        action("data-new-extra","plan","Nuovo piano"),
        action('data-view="budget"',"budget","Budget"),
        action('data-view="analysis"',"analysis","Analisi"),
    ])
    old_period='<div class="top-right hidden"><div class="period"><button id="prev-month" aria-label="Mese precedente">‹</button><strong id="period-label">...</strong><input type="month" id="period-pick" aria-label="Scegli il mese" min="2024-01" max="2035-12"><button id="next-month" aria-label="Mese successivo">›</button></div><div class="sync" id="sync-top"></div></div>'
    # Same IDs and business data attributes, now mounted in normal document flow.
    period='<div class="top-right lo-period-toolbar hidden"><div class="lo-month-toolbar" role="group" aria-label="Navigazione del mese"><button type="button" id="prev-month" aria-label="Mese precedente">'+icon("back")+'</button><div class="lo-month-value"><strong id="period-label">...</strong>'+icon("down")+'<input type="month" id="period-pick" aria-label="Scegli il mese" min="2024-01" max="2035-12"></div><button type="button" id="next-month" aria-label="Mese successivo">'+icon("next")+'</button></div><div class="lo-toolbar-actions-shell lo-finance-tools"><div class="lo-toolbar-actions" role="group" aria-label="Azioni finanza">'+controls+'</div></div><div class="sync" id="sync-top"></div></div>'
    edit(old_period,period)
    edit(old_actions,"")
    edit("\n</body>\n",STYLE+"\n</body>\n")
    return html


if __name__=="__main__":
    src,dest=map(Path,sys.argv[1:])
    dest.write_text(transform(src.read_text()))
