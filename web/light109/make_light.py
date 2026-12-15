"""LIGHT-109: builds the light twin of the dark-only premium layers (premium100, borders100, p1grafite100, ux100, calendar101).
Usage: python3 make_light.py <app.html in> <app.html out>"""
import re, sys
src = open(sys.argv[1]).read()
LAYERS = ['lifeos-p1grafite100-css','lifeos-ux100-css','lifeos-premium100-css','lifeos-borders100-css','lifeos-calendar101-css']
DARK = 'html:not([data-theme=light])'
MAP = {
 # text
 'f7f8f8':'1d1d1f','fff':'1d1d1f','ffffff':'1d1d1f','e4e6ea':'1d1d1f','d0d6e0':'3a3a3c','8a8f98':'6e6e73','62666d':'8e8e93',
 # backgrounds and surfaces
 '08090a':'f2f2f7','0b0c0e':'f2f2f7','0b0b0b':'1d1d1f','0f1011':'ffffff','111215':'ffffff','151618':'ffffff','1c1d20':'f2f2f7',
 '15161a':'ffffff','101113':'ffffff','18191d':'f7f7f9','131417':'ffffff',
 # states and section colours (light values of the app, NativeDesign light)
 '4cc38a':'1f7a4c','eb5757':'c62f2f','e0a03a':'94580a','f0a33a':'94580a','8fb4ff':'2f6fdf','9aa0ff':'4650c8','8f95ff':'4a4fc7',
 'a8c7ff':'174cab','f2ba87':'73501f','f3c84b':'805e00','ff9a9a':'b3261e','ffc874':'94580a',
 # shifts: LifeOSShiftPalette light
 '639bcf':'8facd9','6caf7a':'9bcb83','adb2bc':'727780','df986d':'e79862','dec34e':'a88b18',
}
def grey(v):
    """Neutral of the dark theme -> neutral of the light theme (Apple light: canvas f2f2f7, cards white)."""
    if v <= 10: return 'f2f2f7'
    if v <= 18: return 'ffffff'
    if v <= 28: return 'f5f5f7'
    if v <= 45: return 'ebebef'
    if v >= 225: return '1d1d1f'
    w = 255 - v
    return '%02x%02x%02x' % (w, w, w)
def full(h):
    return ''.join(c*2 for c in h) if len(h) in (3,4) else h
def color(m):
    h = full(m.group(1).lower()); base, a = h[:6], h[6:]
    if base in ('ffffff',) and a: return '#000000' + format(min(255, int(a,16)*8//5), '02x')  # light veil -> a slightly stronger dark veil
    if base == '000000' and a: return '#000000' + format(max(1, int(a,16)//3), '02x')  # softer shadows
    if base in MAP: return '#' + MAP[base] + a
    r, g, b = int(base[:2],16), int(base[2:4],16), int(base[4:],16)
    if max(r,g,b) - min(r,g,b) <= 12: return '#' + grey((r+g+b)//3) + a
    return m.group(0)
def split_selectors(sel):
    parts, depth, cur = [], 0, ''
    for ch in sel:
        if ch == '(': depth += 1
        if ch == ')': depth -= 1
        if ch == ',' and depth == 0: parts.append(cur); cur = ''
        else: cur += ch
    return parts + [cur]
def convert(css):
    out = []
    for sel, body in re.findall(r'([^{}]+)\{([^{}]*)\}', css):
        if DARK not in sel: continue
        parts = [p.strip() for p in split_selectors(sel) if DARK in p]
        if not parts: continue
        sel2 = ','.join(p.replace(DARK, 'html[data-theme=light]') for p in parts)
        body2 = re.sub(r'#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b', color, body)
        out.append(sel2 + '{' + body2 + '}')
    return '\n'.join(out)
chunks = []
for lid in LAYERS:
    st = src.find('<style id="' + lid + '"'); assert st > 0, lid
    body = src[src.find('>', st)+1 : src.find('</style>', st)]
    body = re.sub(r'/\*.*?\*/', '', body, flags=re.S)
    # unwrap @media blocks one level so their rules are converted too
    def media(m): 
        inner = convert(m.group(2))
        return m.group(1) + '{' + inner + '}' if inner else ''
    medias = ''.join(media(m) for m in re.finditer(r'(@media[^{]+)\{((?:[^{}]*\{[^{}]*\})*)\s*\}', body))
    flat = re.sub(r'@media[^{]+\{(?:[^{}]*\{[^{}]*\})*\s*\}', '', body)
    chunks.append('/* from ' + lid + ' */\n' + convert(flat) + '\n' + medias)
chunks.append('/* switch knobs stay white, as on iOS */\nhtml[data-theme=light] body:not(#a):not(#b):not(#c):not(#d):not(#e) :is(.hub-switch,.fa-switch)[aria-checked=true]::after,html[data-theme=light] body:not(#a):not(#b):not(#c):not(#d):not(#e) :is(.hub-switch,.fa-switch)[aria-checked=true] *{background:#fff!important;box-shadow:0 1px 3px #0003!important}')
layer = '<style id="lifeos-light109-css">\n/* LIGHT-109 (15/12, Nas punto 35): tema chiaro completo. Gemello chiaro degli strati scuri premium; generato da web/light109/make_light.py. */\n' + '\n'.join(chunks) + '\n</style>\n'
assert 'lifeos-light109-css' not in src
i = src.rfind('</body>'); assert i > 0
open(sys.argv[2], 'w').write(src[:i] + layer + src[i:])
print('rules', layer.count('{'), 'bytes', len(layer))
