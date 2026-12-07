#!/usr/bin/env python3
"""Inserisce (o aggiorna) lo strato CALENDARIO-101 in fondo a web/app.html (dopo premium100): python3 web/inject-calendar101.py"""
import re, pathlib
w = pathlib.Path(__file__).parent
app = w / "app.html"; s = app.read_text(encoding="utf8")
css = (w / "calendar101/calendar101.css").read_text(encoding="utf8")
js = (w / "calendar101/calendar101.js").read_text(encoding="utf8")
s = re.sub(r'<style id="lifeos-calendar101-css">.*?</style>\n?', "", s, flags=re.S)
s = re.sub(r'<script id="lifeos-calendar101">.*?</script>\n?', "", s, flags=re.S)
i = s.rindex("</body>")
app.write_text(s[:i] + f'<style id="lifeos-calendar101-css">\n{css}</style>\n<script id="lifeos-calendar101">\n{js}</script>\n' + s[i:], encoding="utf8")
print("ok", len(css), len(js))
