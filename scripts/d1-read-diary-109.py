"""Sola lettura del D1: diario cibo e Apple Salute per mese (STORICO-ANNO-109). Nessuna scrittura."""
import os, json, urllib.request, importlib.util
from pathlib import Path
spec = importlib.util.spec_from_file_location('h', Path('scripts/deploy-lifeos-61.py')); h = importlib.util.module_from_spec(spec); spec.loader.exec_module(h)
tok = os.environ['CLOUDFLARE_API_TOKEN'].strip()
def q(sql):
    req = urllib.request.Request('https://api.cloudflare.com/client/v4/accounts/' + h.ACCOUNT + '/d1/database/' + h.DATABASE + '/query', data=json.dumps({'sql': sql}).encode(), method='POST', headers={'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json'})
    r = json.loads(urllib.request.urlopen(req, timeout=60).read())
    return r['result'][0]['results']
def show(t, rows):
    print('==', t)
    for r in rows: print(json.dumps(r, ensure_ascii=False))
assert q("SELECT 1 AS ok")[0]['ok'] == 1
show('diario totale', q("SELECT COUNT(*) righe, COUNT(DISTINCT day) giorni, MIN(day) primo, MAX(day) ultimo FROM web_food_diary WHERE deleted=0"))
show('diario ultimi 365 giorni (righe, limite lettura 5000)', q("SELECT COUNT(*) righe, COUNT(DISTINCT day) giorni, MIN(day) primo, MAX(day) ultimo FROM web_food_diary WHERE deleted=0 AND day >= date('now','-365 day')"))
show('diario per mese', q("SELECT substr(day,1,7) mese, COUNT(*) righe, COUNT(DISTINCT day) giorni, ROUND(SUM(kcal)/COUNT(DISTINCT day)) kcal_giorno FROM web_food_diary WHERE deleted=0 GROUP BY 1 ORDER BY 1"))
try:
    show('Apple Salute: energia per mese', q("SELECT substr(day,1,7) mese, COUNT(DISTINCT day) giorni, MIN(day) primo, MAX(day) ultimo FROM web_health_samples WHERE type='HKQuantityTypeIdentifierDietaryEnergyConsumed' GROUP BY 1 ORDER BY 1"))
    show('Apple Salute: ultimo sync', q("SELECT MAX(day) ultimo_giorno, COUNT(*) righe FROM web_health_samples"))
except Exception as e:
    print('web_health_samples non leggibile:', e)
