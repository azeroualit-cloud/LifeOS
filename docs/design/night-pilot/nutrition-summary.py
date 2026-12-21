"""One calm mobile summary; wider rails are unchanged."""
from pathlib import Path
import sys

styles='''/* On narrow containers, calorie and macro values answer one question. */
@container n98 (max-width:37rem) {
  #nutrition .lo-nut-today .lo-nut-overview {
    display:grid;grid-template-columns:minmax(0,1fr);gap:0;min-inline-size:0;
    background:var(--surface);border:1px solid var(--line);border-radius:var(--r-md,.75rem);
  }
  #nutrition .lo-nut-today .lo-nut-overview > .n98-c {
    background:transparent;border:0;border-radius:0;padding:var(--lo-space-m,12px);box-shadow:none;
  }
  #nutrition .lo-nut-today .lo-nut-overview > .lo-nut-macros { border-block-start:1px solid var(--line); }
  #nutrition .lo-nut-today .lo-nut-calories .n98-ring { --nut-ring:clamp(72px,26cqi,88px); }
  #nutrition .lo-nut-today .lo-nut-overview .n98-m span { overflow-wrap:anywhere; }
  @container (min-width:21rem) {
    #nutrition .lo-nut-overview .n98-macs { --lo-nut-macro-columns:4; --lo-nut-macro-gap:var(--lo-space-s,8px); }
  }
}
'''

def transform(s):
    start=s.index('<style id="lifeos-nutrition-diario-grid">')
    finish=s.index('</style>',start)
    css=s[start:finish]
    old='''  grid-template-columns:repeat(2,minmax(0,1fr))!important;
  gap:var(--lo-space-m) var(--lo-space-l)!important;'''
    new='''  grid-template-columns:repeat(var(--lo-nut-macro-columns,2),minmax(0,1fr))!important;
  gap:var(--lo-nut-macro-gap,var(--lo-space-m) var(--lo-space-l))!important;'''
    if css.count(old)!=1: raise ValueError("Unexpected nutrition rules")
    return s[:start]+css.replace(old,new,1)+styles+s[finish:]

if __name__=="__main__":
    src,dst=map(Path,sys.argv[1:])
    dst.write_text(transform(src.read_text()))
