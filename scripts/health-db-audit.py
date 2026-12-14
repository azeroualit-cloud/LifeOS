"""HEALTH-MIRROR-109: confronto in sola lettura fra la copia di Apple Salute (web_health_samples) e il diario (web_food_diary).
Stampa solo conteggi e giorni, mai nomi di cibi. Nessuna scrittura: solo SELECT."""
import json, os, urllib.request

ACCOUNT = '1728c3b1b852eb6285646842db7256de'
DATABASE = 'a90a8c6d-d6eb-4dc6-8fdb-382e4ad4485a'
ENERGY = 'HKQuantityTypeIdentifierDietaryEnergyConsumed'


def query(sql):
    assert sql.lstrip().upper().startswith('SELECT')
    request = urllib.request.Request(
        f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/d1/database/{DATABASE}/query',
        data=json.dumps({'sql': sql}).encode(), method='POST',
        headers={'Authorization': 'Bearer ' + os.environ['CLOUDFLARE_API_TOKEN'].strip(), 'Content-Type': 'application/json'})
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.load(response)['result'][0]['results']


def show(title, sql):
    print('\n== ' + title)
    for row in query(sql):
        print('  ' + ' | '.join(f'{k}={v}' for k, v in row.items()))


# A diary meal in Health = its energy sample «lifeos-nutrition-<id>-3». Meals without declared nutrition write no energy sample.
DECLARED = "d.deleted = 0 AND COALESCE(json_extract(d.app, '$.nutritionNotDeclared'), 0) = 0"
LINK = "h.type = '%s' AND UPPER(h.sync_id) = UPPER('lifeos-nutrition-' || d.id || '-3')" % ENERGY

show('Salute nel database, per tipo', 'SELECT type, COUNT(*) AS righe, MIN(day) AS primo, MAX(day) AS ultimo FROM web_health_samples GROUP BY type ORDER BY righe DESC')
show('Ultima ricezione dal telefono', "SELECT datetime(MAX(received)/1000, 'unixepoch') AS ultima FROM web_health_samples")
show('Calorie in Salute per app', f"SELECT source, COUNT(*) AS righe, SUM(sync_id LIKE 'lifeos-nutrition-%') AS da_lifeos, ROUND(SUM(value)) AS kcal FROM web_health_samples WHERE type = '{ENERGY}' GROUP BY source ORDER BY righe DESC")
show('Diario', "SELECT SUM(deleted = 0) AS vivi, SUM(deleted = 1) AS cancellati, SUM(deleted = 0 AND COALESCE(json_extract(app, '$.nutritionNotDeclared'), 0) = 1) AS integratori_senza_macro FROM web_food_diary")
show('Doppioni in Salute (stesso sync id)', "SELECT type, COUNT(*) AS gruppi FROM (SELECT type, sync_id FROM web_health_samples WHERE sync_id <> '' GROUP BY type, sync_id HAVING COUNT(*) > 1) GROUP BY type")
show('Pasti del diario che Salute non ha', f'SELECT COUNT(*) AS pasti, MIN(d.day) AS primo, MAX(d.day) AS ultimo FROM web_food_diary d WHERE {DECLARED} AND NOT EXISTS (SELECT 1 FROM web_health_samples h WHERE {LINK})')
show('  per mese', f"SELECT substr(d.day, 1, 7) AS mese, COUNT(*) AS pasti FROM web_food_diary d WHERE {DECLARED} AND NOT EXISTS (SELECT 1 FROM web_health_samples h WHERE {LINK}) GROUP BY mese ORDER BY mese DESC LIMIT 24")
show('Pasti LifeOS in Salute che il diario non ha (o ha cancellato)', f"SELECT COUNT(*) AS campioni, MIN(h.day) AS primo, MAX(h.day) AS ultimo FROM web_health_samples h WHERE h.type = '{ENERGY}' AND h.sync_id LIKE 'lifeos-nutrition-%-3' AND NOT EXISTS (SELECT 1 FROM web_food_diary d WHERE d.deleted = 0 AND {LINK})")
show('Calorie diverse fra diario e Salute (oltre 1 kcal)', f'SELECT COUNT(*) AS pasti FROM web_food_diary d JOIN web_health_samples h ON {LINK} WHERE {DECLARED} AND ABS(COALESCE(d.kcal, 0) - h.value) > 1')
show('Giorno diverso fra diario e Salute', f'SELECT COUNT(*) AS pasti FROM web_food_diary d JOIN web_health_samples h ON {LINK} WHERE {DECLARED} AND d.day <> h.day')
show('Ultimi 14 giorni: kcal Salute (tutte le app) vs diario', f"""SELECT h.day, ROUND(SUM(h.value)) AS salute, ROUND(SUM(CASE WHEN h.sync_id LIKE 'lifeos-nutrition-%' THEN h.value ELSE 0 END)) AS salute_lifeos,
  (SELECT ROUND(SUM(kcal)) FROM web_food_diary d WHERE d.deleted = 0 AND d.day = h.day) AS diario
  FROM web_health_samples h WHERE h.type = '{ENERGY}' AND h.day >= date('now', '-14 day') GROUP BY h.day ORDER BY h.day DESC""")
