"""Clarify the daily diary and keep its summary readable on large displays."""
import importlib.util
from pathlib import Path
import sys
HERE = Path(__file__).resolve().parent

CSS = '''<style id="lifeos-nutrition-date-compact">
/* Summary sized for reading, not in proportion to the full dashboard. */
#nutrition .lo-nut-overview {
  display:flex;
  flex-wrap:wrap;
  inline-size:min(100%, 55rem);
}
#nutrition .lo-nut-overview > .lo-nut-calories { flex: 1 1 15rem; }
#nutrition .lo-nut-overview > .lo-nut-macros { flex: 2 1 25rem; container-type:inline-size; }
html body:not(#u1):not(#u2):not(#u3) #nutrition .lo-nut-overview .n98-macs {
  grid-template-columns:repeat(2,minmax(0,1fr))!important;
  gap: var(--lo-space-m) var(--lo-space-l)!important;
}
@container (min-width: 24rem) {
  html body:not(#u1):not(#u2):not(#u3) #nutrition .lo-nut-overview .n98-macs {
    grid-template-columns:repeat(4,minmax(0,1fr))!important;
  }
}
</style>'''

def transform(html):
    old='[["oggi", "Oggi"], ["aggiungi", "Aggiungi"]'
    if html.count(old) != 1 or not html.rstrip().endswith('</body>\n</html>') or 'id="lifeos-nutrition-date-compact"' in html:
        raise RuntimeError('Expected diary tab and closing body once.')
    before,end = html.replace(old,'[["oggi", "Diario"], ["aggiungi", "Aggiungi"]',1).rsplit('</body>',1)
    return before+CSS+'\n</body>'+end

if __name__ == '__main__':
    if len(sys.argv) == 3:
        src,out=map(Path,sys.argv[1:])
        out.write_text(transform(src.read_text()), encoding='utf-8')
    else:
        spec=importlib.util.spec_from_file_location('lo_release',HERE.parent/'deploy.py')
        deploy=importlib.util.module_from_spec(spec);spec.loader.exec_module(deploy)
        deploy.DEPLOY_BASE='e1273cdf-4262-4d6f-8bbd-690c140b5b7c'
        deploy.HTML_BASE='73c3b9a980fc3f8442616dd19467244532d9847bae44738d9ecd61a973f531ef'
        deploy.REVISION='lifeos-nutrition-diary-compact-20261220'
        deploy.transform=transform
        try:
            deploy.main()
        except Exception as e:
            print('::error::LifeOS diary publish stopped: '+type(e).__name__+' '+str(getattr(e,'code',''))+((' '+str(e)) if type(e) is RuntimeError else ''))
            sys.exit(1)
