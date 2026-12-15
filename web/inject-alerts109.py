"""ALERTS-UNIFIED-2026-12-14: inserisce (o aggiorna) lo strato Avvisi in fondo a una pagina del sito, prima di </body>.
Uso: python3 web/inject-alerts109.py web/app.html  oppure  import e inject(html) dal deploy (modulo online)."""
from pathlib import Path
import re, sys
HERE = Path(__file__).resolve().parent / "alerts109"
def layer():
    css = (HERE / "alerts109.css").read_text(encoding="utf-8")
    js = (HERE / "alerts109.js").read_text(encoding="utf-8")
    if "</script" in js.lower() or "</style" in css.lower(): raise RuntimeError("strato non valido")
    return f'<style id="lifeos-alerts109-css">\n{css}</style>\n<script id="lifeos-alerts109">\n{js}</script>\n'
def inject(html):
    html = re.sub(r'<style id="lifeos-alerts109-css">.*?</style>\n<script id="lifeos-alerts109">.*?</script>\n', "", html, flags=re.S)
    if html.count("</body>") < 1: raise RuntimeError("</body> non trovato")
    i = html.rindex("</body>")
    return html[:i] + layer() + html[i:]
if __name__ == "__main__":
    p = Path(sys.argv[1]); p.write_text(inject(p.read_text(encoding="utf-8")), encoding="utf-8"); print("strato avvisi inserito in", p)
