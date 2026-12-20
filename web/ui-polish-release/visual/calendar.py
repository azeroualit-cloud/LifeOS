"""Group the existing calendar month controls without changing navigation logic."""
from pathlib import Path
import sys

STYLE = r"""
<style id="lifeos-calendar-nav-hotfix">
#calendar .os-month-header .lo-calendar-nav{
  display:inline-grid;grid-template-columns:44px minmax(0,1fr) 44px;
  align-items:stretch;width:min(264px,100%);min-width:0;
  border:1px solid var(--line);border-radius:var(--r-md,12px);background:var(--surface-2);
  color:var(--ink);box-sizing:border-box;overflow:clip
}
#calendar .os-month-header .lo-calendar-nav>button{
  display:grid;place-items:center;width:44px;height:44px;min-height:44px;
  padding:0;border:0;border-radius:0;background:transparent;color:inherit;box-shadow:none
}
#calendar .os-month-header .lo-calendar-nav>button:first-child{grid-area:1/1;border-inline-end:1px solid var(--line)}
#calendar .os-month-header .lo-calendar-nav>button:last-child{grid-area:1/3;border-inline-start:1px solid var(--line)}
#calendar .os-month-header .lo-calendar-nav>h2{
  grid-area:1/2;position:relative;display:grid;align-items:stretch;min-width:0;max-width:none;
  margin:0!important;color:inherit
}
#calendar .os-month-header .lo-calendar-nav .rp-month{
  appearance:none;-webkit-appearance:none;width:100%;height:44px;min-height:44px;
  margin:0;padding:0 28px 0 10px;border:0;border-radius:0;outline-offset:-3px;
  background:transparent;color:var(--ink);font:inherit;font-size:16px;box-shadow:none;
  text-overflow:ellipsis;white-space:nowrap;cursor:pointer
}
#calendar .os-month-header .lo-calendar-nav svg{display:block;width:17px;height:17px;flex:none}
#calendar .os-month-header .lo-calendar-nav h2 svg{
  position:absolute;right:9px;top:50%;transform:translateY(-50%);
  width:13px;height:13px;pointer-events:none;color:var(--ink-2,var(--ink))
}
@media (hover:hover) {
  #calendar .os-month-header .lo-calendar-nav>button:hover,
  #calendar .os-month-header .lo-calendar-nav .rp-month:hover{background:var(--surface-3,var(--surface))}
}
#calendar .os-month-header .lo-calendar-nav :is(button,select):focus-visible{
  position:relative;z-index:1;outline:2px solid var(--accent,var(--ink));outline-offset:-3px
}
#calendar .os-month-header .lo-calendar-nav h2:focus-within>svg{z-index:2}
@media (max-width:480px) {
  #calendar .os-month-header .lo-calendar-nav{width:min(244px,100%)}
}
/* Grid badges keep their category hue and glyph, not the solid circular fill.
   Match the existing c1 cascade only in desktop month cells, not in editors. */
html body:not(#c1a):not(#c1b):not(#c1c):not(#c1d) #calendar .os-day.c1 .c1-pi .et-ic{
  --lo-et-color:var(--et-c,var(--ink));
  width:18px!important;height:18px!important;padding:2px!important;border-radius:4px;
  color:color-mix(in srgb,var(--lo-et-color) 45%,var(--ink))!important;
  background:color-mix(in srgb,var(--lo-et-color) 14%,var(--surface-2))!important;
  border:1px solid color-mix(in srgb,var(--lo-et-color) 42%,var(--surface-2));
}
html body:not(#c1a):not(#c1b):not(#c1c):not(#c1d) #calendar .os-day.c1 .c1-pi .et-ic path{
  color:inherit!important;fill:none!important;stroke:currentColor!important;stroke-width:2.2;
}

</style>
"""


def chevron(path):
    return '<svg aria-hidden="true" focusable="false" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>'


def transform(html):
    def edit(old,new):
        nonlocal html
        if html.count(old)!=1:
            raise ValueError(f"Month control anchor changed: {old[:120]}")
        html=html.replace(old,new,1)
    edit(
        '<div class="os-month-header"><button data-life-month="-1" aria-label="Mese precedente">‹</button><h2><select class="rp-month" aria-label="Mese del calendario">',
        '<div class="os-month-header"><div class="lo-calendar-nav" role="group" aria-label="Navigazione del mese"><button type="button" data-life-month="-1" aria-label="Mese precedente">'+chevron("M12.5 4.5 7 10l5.5 5.5")+'</button><h2><select class="rp-month" aria-label="Mese del calendario">',
    )
    edit(
        '</select></h2><button data-life-month="1" aria-label="Mese successivo">›</button><button type="button" class="ghost os-times-month-open"',
        '</select>'+chevron("m4.5 7 5.5 5.5L15.5 7")+'</h2><button type="button" data-life-month="1" aria-label="Mese successivo">'+chevron("m7.5 4.5 5.5 5.5-5.5 5.5")+'</button></div><button type="button" class="ghost os-times-month-open"',
    )
    edit("\n</body>\n",STYLE+"\n</body>\n")
    return html


if __name__=="__main__":
    src,dest=map(Path,sys.argv[1:])
    dest.write_text(transform(src.read_text()))
