#!/usr/bin/env python3
"""Inserisce (o aggiorna) lo strato PREMIUM-100 in fondo a web/app.html, dopo ux100; toglie lo strato D (hig100): python3 web/inject-premium100.py"""
import re, pathlib
w = pathlib.Path(__file__).parent
app = w / "app.html"; s = app.read_text(encoding="utf8")
css = (w / "premium100/premium100.css").read_text(encoding="utf8").replace("__INTER__", (w / "premium100/inter-latin.woff2.b64").read_text().strip())
s = re.sub(r'<style id="lifeos-hig100-css">.*?</style>\n?', "", s, flags=re.S)
s = re.sub(r'<style id="lifeos-premium100-css">.*?</style>\n?', "", s, flags=re.S)
i = s.rindex("</body>")
app.write_text(s[:i] + f'<style id="lifeos-premium100-css">\n{css}</style>\n' + s[i:], encoding="utf8")
print("ok", len(css))
