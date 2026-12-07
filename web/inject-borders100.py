#!/usr/bin/env python3
"""Inserisce (o aggiorna) lo strato BORDERS-100 in fondo a web/app.html, dopo premium100: python3 web/inject-borders100.py"""
import re, pathlib
w = pathlib.Path(__file__).parent
app = w / "app.html"; s = app.read_text(encoding="utf8")
css = (w / "borders100/borders100.css").read_text(encoding="utf8")
s = re.sub(r'<style id="lifeos-borders100-css">.*?</style>\n?', "", s, flags=re.S)
i = s.rindex("</body>")
app.write_text(s[:i] + f'<style id="lifeos-borders100-css">\n{css}</style>\n' + s[i:], encoding="utf8")
print("ok", len(css))
