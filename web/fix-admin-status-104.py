#!/usr/bin/env python3
"""ADMIN-BUSY-104: corregge «server occupato» nella pagina Admin del sito, nel Worker «lifeos» esportato da Cloudflare.
Uso: python3 fix-admin-status-104.py <worker-in.js> <worker-out.js>
getAdminStatus contava le righe con una query per tabella, una dopo l'altra: D1 limita le query per richiesta, e con
molte tabelle la richiesta falliva («server occupato»). Ora un solo SELECT ... UNION ALL per blocchi di 100 tabelle
(stesso codice di web/admin-api.js su claude/project-thread-jykir6, commit 57997a0). Sola lettura, nessun nuovo binding.
Se il Worker ha già la correzione, il file esce identico. Ogni stato sconosciuto ferma lo script senza scrivere nulla.
Il file di uscita contiene dati privati del Worker: non committarlo."""
import re, sys

src, out = sys.argv[1:3]
s = open(src, encoding="utf-8").read()
MARK = "ADMIN-BUSY-104"
assert s.count("async function getAdminStatus(") == 1, "getAdminStatus non trovata (o doppia)"
if MARK in s or "COUNT(*) AS n FROM \" + q(n)).join(\" UNION ALL \")" in s:
    print("già corretto: nessuna modifica")
else:
    start = s.index("async function getAdminStatus(")
    body = s[start:start + 4000]
    pat = re.compile(
        r"(?P<indent>[ \t]*)const counts = \[\];\s*\n"
        r"[ \t]*for \(const (?P<v>\w+) of tables\) \{\s*"
        r"const row = await env\.DB\.prepare\(\s*.{0,200}?COUNT\(\*\) AS n FROM.{0,200}?\)\.first\(\);\s*"
        r"counts\.push\(\{\s*name(?:\s*:\s*(?P=v))?,\s*rows:\s*Number\(row\?\.n \|\| 0\)\s*\}\);\s*\}",
        re.S,
    )
    found = list(pat.finditer(body))
    assert len(found) == 1, "ciclo dei conteggi non riconosciuto in getAdminStatus: %d corrispondenze" % len(found)
    m = found[0]
    i = m.group("indent")
    new = (
        i + "// " + MARK + ": una sola query per blocchi di 100 tabelle (D1 limita le query per richiesta).\n"
        + i + "const q = (n) => '\"' + n.replaceAll('\"', '\"\"') + '\"';\n"
        + i + "const counts = [];\n"
        + i + "for (let i = 0; i < tables.length; i += 100) {\n"
        + i + "  const part = tables.slice(i, i + 100);\n"
        + i + "  const rows = (await env.DB.prepare(part.map((n, k) => \"SELECT \" + (i + k) + \" AS i, COUNT(*) AS n FROM \" + q(n)).join(\" UNION ALL \")).all()).results;\n"
        + i + "  for (const r of rows) counts[Number(r.i)] = { name: tables[Number(r.i)], rows: Number(r.n || 0) };\n"
        + i + "}"
    )
    s = s[:start] + body[:m.start()] + new + body[m.end():] + s[start + 4000:]
    print("corretto: getAdminStatus con una query per blocco")
open(out, "w", encoding="utf-8").write(s)
