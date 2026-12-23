"""Vendor-backed, paint-only floating glass after the historical source guard.

The original effects module remains immutable so its reviewed release hash can
still be reproduced. Replace only its now-superseded lens code, retain artwork,
then attach the pinned vendor engine to the existing floating surfaces.
"""
from pathlib import Path
import hashlib

WEB=Path(__file__).resolve().parents[2]
HERE=Path(__file__).resolve().parent
VENDOR=HERE/'vendor'

def unique(text,old,new):
    if text.count(old)!=1: raise ValueError('Unexpected glass patch anchor')
    return text.replace(old,new,1)

def patch(page):
    # Keep the existing art/contrast rules and cascade layer; old lens rules
    # are retired, so two engines never observe or render the same surface.
    oldcss=(WEB/'ui/site-effects/effects.css').read_text(encoding='utf8')
    start=oldcss.index('  [data-life-lens] {')
    stop=oldcss.index('  .sidebar .nav .nav-symbol')
    tail=oldcss.index('  @supports not ((backdrop-filter:blur(1px))')
    css=oldcss[:start]+oldcss[stop:tail]+'}\n'
    page=unique(page,f'<style id="life-floating-1222">{oldcss}</style>',f'<style id="life-floating-1222">{css}</style>')
    oldjs=(WEB/'ui/site-effects/effects.js').read_text(encoding='utf8')
    start=oldjs.index("  const filters=svg('svg'")
    stop=oldjs.index("  const motion=matchMedia")
    tail=oldjs.index("  const watch='.sidebar,.nav-more-sheet,.ux-selbar';")
    art=oldjs[:start]+oldjs[stop:tail]+"  dashboard();\n})();\n"
    page=unique(page,'<script>\n'+oldjs+'\n</script>','<script>\n'+art+'\n</script>')
    js=(VENDOR/'liquid-glass.js').read_bytes()
    vc=(VENDOR/'liquid-glass.css').read_bytes()
    assert hashlib.sha256(js).hexdigest()=='7ba3fc3d782ee5f2db28f4e494ba320231bc9ec6172473c98c42d49ce6055b01'
    assert hashlib.sha256(vc).hexdigest()=='94c74cbc016cee9f28dd9d34e336415e96ae6b26615ddd7a9ab3d97139296618'
    license=(VENDOR/'LICENSE').read_text(encoding='utf8')
    controller=(HERE/'controller.js').read_text(encoding='utf8')
    material=(HERE/'surfaces.css').read_text(encoding='utf8')
    if '*/' in license or '</style' in material.lower(): raise ValueError('Malformed glass asset')
    page=unique(page,'</head>',f'<style id="lifeos-glass-physical">{vc.decode()}\n{material}</style>\n</head>')
    before,closing,after=page.rpartition('</body>')
    if not closing: raise ValueError('Missing body end')
    script=('/*!\n'+license+'\n*/\n'+js.decode()+'\n'+controller).replace('</script',r'<\/script')
    return before+'<script id="lifeos-glass-engine">\n'+script+'\n</script>\n'+closing+after
