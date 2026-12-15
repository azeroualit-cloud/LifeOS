"""WRAPPED-109: inserisce (o sostituisce) lo strato wrapped109 prima di </body>. Uso: python3 inject-wrapped109.py [app.html]
Funziona sia sul sorgente sia sulla pagina online: tocca solo i due tag con id lifeos-wrapped109-*."""
import re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent

def inject(html):
    css = (HERE / 'wrapped109/wrapped.css').read_text(encoding='utf-8')
    js = (HERE / 'wrapped109/wrapped.js').read_text(encoding='utf-8')
    if '</script' in js.lower() or '</style' in css.lower(): raise ValueError('strato con tag di chiusura')
    html = re.sub(r'<style id="lifeos-wrapped109-css">.*?</style>\s*<script id="lifeos-wrapped109-js">.*?</script>\s*', '', html, flags=re.S)
    block = f'<style id="lifeos-wrapped109-css">\n{css}</style>\n<script id="lifeos-wrapped109-js">\n{js}</script>\n'
    if html.count('</body>') != 1: raise ValueError('</body> non unico')
    return html.replace('</body>', block + '</body>')

if __name__ == '__main__':
    p = Path(sys.argv[1] if len(sys.argv) > 1 else HERE / 'app.html')
    p.write_text(inject(p.read_text(encoding='utf-8')), encoding='utf-8')
    print('ok', p)
