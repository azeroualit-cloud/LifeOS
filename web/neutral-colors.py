#!/usr/bin/env python3
"""COLORI-NEUTRI: porta ogni colore di web/app.html a un grigio con la stessa luminosita' (OKLab), cosi' i contrasti restano.
Resta solo il rosso di errori/eliminazioni/negativi (--neg). L'accento si aggiunge dopo cambiando --accent in neutral.css.
Uso (dopo inject-ux100.py): python3 web/neutral-colors.py"""
import re, pathlib
w = pathlib.Path(__file__).parent
app = w / "app.html"; s = app.read_text(encoding="utf8")
s = re.sub(r'<style id="lifeos-neutral-css">.*?</style>\n?', "", s, flags=re.S)

def gray(r, g, b):
    if r == g == b: return (r, g, b)
    lin = lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    R, G, B = (lin(c / 255) for c in (r, g, b))
    l = (.4122214708*R + .5363325363*G + .0514459929*B) ** (1/3)
    m = (.2119034982*R + .6806995451*G + .1073969566*B) ** (1/3)
    t = (.0883024619*R + .2817188376*G + .6299787005*B) ** (1/3)
    L = .2104542553*l + .7936177850*m - .0040720468*t
    y = L ** 3  # grigio: a = b = 0
    v = 12.92 * y if y <= .0031308 else 1.055 * y ** (1/2.4) - .055
    v = max(0, min(255, round(v * 255)))
    return (v, v, v)

def hexsub(m):
    h = m.group(1)
    full = "".join(c * 2 for c in h) if len(h) == 3 else h
    rgb = tuple(int(full[i:i+2], 16) for i in (0, 2, 4))
    if len(set(rgb)) == 1: return m.group(0)
    return "#" + "".join(f"{c:02x}" for c in gray(*rgb)) + full[6:]

def rgbsub(m):
    rgb = tuple(int(m.group(i)) for i in (2, 3, 4))
    return m.group(1) + ",".join(map(str, gray(*rgb)))


# testo su sfondo accento: deve seguire --on-accent (altrimenti nero su nero nel tema chiaro)
ACC = r'background(?:-color)?:\s*var\(--(?:acc|accent|a-task|a-cal|d-fin|d-cal|d-task|d-hab|d-blm|sec-[a-z]+)\)'
def fixrule(m):
    r = m.group(0)
    if not re.search(ACC, r): return r
    return re.sub(r'(?<![-\w])color:\s*(#0b0b0b|#fff|#ffffff|#000|#000000|#111113)(\s*!important)?', lambda k: 'color:var(--on-accent)' + (k.group(2) or ''), r)
s = re.sub(r'\{[^{}]*\}', fixrule, s)
# le entita' &#123; e i selettori #id non sono colori
s = re.sub(r'(?<!&)#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\w-])', hexsub, s)
s = re.sub(r'(rgba?\(\s*)(\d+)\s*,\s*(\d+)\s*,\s*(\d+)', rgbsub, s)
css = (w / "neutral.css").read_text(encoding="utf8")
i = s.rindex("</body>")
app.write_text(s[:i] + f'<style id="lifeos-neutral-css">\n{css}</style>\n' + s[i:], encoding="utf8")
print("ok")
