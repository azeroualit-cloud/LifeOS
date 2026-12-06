#!/usr/bin/env python3
"""Una tantum (6/12): porta a grigio (stessa luminosità, OKLab) i colori esadecimali a 6/8 cifre e rgb()/rgba() di web/app.html.
Esenti: dichiarazioni --pos/--neg/--warn/--green/--red (colori con significato) e i selettori #id. Sicuro da rieseguire."""
import re, pathlib
p = pathlib.Path(__file__).parent / "app.html"; s = p.read_text(encoding="utf8")
def gray(r, g, b):
    lin = lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    R, G, B = (lin(c / 255) for c in (r, g, b))
    l = (.4122214708*R + .5363325363*G + .0514459929*B) ** (1/3)
    m = (.2119034982*R + .6806995451*G + .1073969566*B) ** (1/3)
    t = (.0883024619*R + .2817188376*G + .6299787005*B) ** (1/3)
    y = (.2104542553*l + .7936177850*m - .0040720468*t) ** 3
    v = 12.92 * y if y <= .0031308 else 1.055 * y ** (1/2.4) - .055
    return max(0, min(255, round(v * 255)))
KEEP = re.compile(r'--(?:pos|neg|warn|green|red)[\w-]*\s*:')
def fix_decl(m):
    d = m.group(0)
    if KEEP.search(d): return d
    def hx(k):
        h = k.group(1); rgb = tuple(int(h[i:i+2], 16) for i in (0, 2, 4))
        if len(set(rgb)) == 1: return k.group(0)
        v = gray(*rgb); return "#" + f"{v:02x}" * 3 + h[6:]
    def rg(k):
        rgb = (int(k.group(2)), int(k.group(3)), int(k.group(4)))
        if len(set(rgb)) == 1: return k.group(0)
        v = gray(*rgb); return f"{k.group(1)}{v},{v},{v}"
    d = re.sub(r'(?<![&\w#-])#([0-9a-fA-F]{8}|[0-9a-fA-F]{6})(?![\w-])', hx, d)
    return re.sub(r'(rgba?\(\s*)(\d+)\s*,\s*(\d+)\s*,\s*(\d+)', rg, d)
# solo dentro dichiarazioni "proprietà: valore" (dopo i due punti, fino a ; } o fine riga)
s2 = re.sub(r'(?<=[:\s,(])--[\w-]+\s*:[^;}\n]*|(?<=[\s{;])[a-z-]+\s*:[^;}\n]*', fix_decl, s)
out = []
for line in s2.split("\n"):
    if re.search(r'--(?:pos|neg|warn|green|red)[\w-]*\s*:', line): out.append(line); continue
    out.append(re.sub(r'(?<![&\w#-])#([0-9a-fA-F]{6})(?![\w-])', lambda k: k.group(0) if len(set((k.group(1)[0:2], k.group(1)[2:4], k.group(1)[4:6]))) == 1 else "#" + f"{gray(*[int(k.group(1)[i:i+2],16) for i in (0,2,4)]):02x}" * 3, line))
s2 = "\n".join(out)
p.write_text(s2, encoding="utf8"); print("cambiati", sum(1 for a, b in zip(s.split("\n"), s2.split("\n")) if a != b), "righe")
