#!/usr/bin/env python3
"""STATS-HEALTH-108: aggiunge listHealthDays (sola lettura di web_health_samples) al Worker «lifeos» esportato.
Uso: python3 add-health-108.py <worker-in.js> <worker-out.js>
Serve a Statistiche del sito (Passi e Allenamenti). Se il Worker ha già il metodo, il file esce identico.
Ogni stato sconosciuto ferma lo script senza scrivere nulla. Il file di uscita contiene dati privati: non committarlo."""
import sys
from pathlib import Path

src, out = sys.argv[1:3]
s = open(src, encoding="utf-8").read()
fn = (Path(__file__).parent / "health-api.js").read_text(encoding="utf-8").strip("\n") + "\n"
if "async function listHealthDays(" in s:
    print("già presente: nessuna modifica")
else:
    anchor = "async function listFoodDiaryDays("
    assert s.count(anchor) == 1, "ancora listFoodDiaryDays non trovata (o doppia)"
    s = s.replace(anchor, fn + anchor)
    route = 'if (method === "listFoodDiaryDays") return response(await listFoodDiaryDays(env, args[0], args[1]));'
    assert s.count(route) == 1, "route listFoodDiaryDays non trovata (o doppia)"
    s = s.replace(route, route + '\n      if (method === "listHealthDays") return response(await listHealthDays(env, args[0], args[1]));')
    print("aggiunto: listHealthDays")
open(out, "w", encoding="utf-8").write(s)
