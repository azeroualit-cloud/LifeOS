#!/usr/bin/env python3
"""Inserisce (o aggiorna) lo strato UX-100 in web/app.html: python3 web/inject-ux100.py"""
import re, pathlib
w = pathlib.Path(__file__).parent
app = w / "app.html"; s = app.read_text(encoding="utf8")
css = (w / "ux100/ux100.css").read_text(encoding="utf8"); js = (w / "ux100/ux100.js").read_text(encoding="utf8")
s = re.sub(r'<style id="lifeos-ux100-css">.*?</style>\n?', "", s, flags=re.S)
s = re.sub(r'<script id="lifeos-ux100-js">.*?</script>\n?', "", s, flags=re.S)
block = f'<style id="lifeos-ux100-css">\n{css}</style>\n<script id="lifeos-ux100-js">\n{js}</script>\n'
i = s.find('<style id="lifeos-premium100-css">')
if i < 0: i = s.rindex("</body>")  # ux100 resta prima di premium100
app.write_text(s[:i] + block + s[i:], encoding="utf8")
print("ok", len(block))
