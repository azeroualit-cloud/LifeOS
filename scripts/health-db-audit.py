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


# A diary meal in Health = its energy sample «lifeos-nutrition-<id>-3»; meals without declared nutrition write none.
# The comparison is done here (two reads), not with a join on D1: the join scans the whole table and D1 answers 429.
show('Salute nel database, per tipo', 'SELECT type, COUNT(*) AS righe, MIN(day) AS primo, MAX(day) AS ultimo FROM web_health_samples GROUP BY type ORDER BY righe DESC')
show('Ultima ricezione dal telefono', "SELECT datetime(MAX(received)/1000, 'unixepoch') AS ultima_utc FROM web_health_samples")
show('Calorie in Salute per app', f"SELECT source, COUNT(*) AS righe, SUM(sync_id LIKE 'lifeos-nutrition-%') AS da_lifeos, MIN(day) AS primo, MAX(day) AS ultimo FROM web_health_samples WHERE type = '{ENERGY}' GROUP BY source ORDER BY righe DESC")
show('Doppioni in Salute (stesso sync id)', "SELECT type, COUNT(*) AS gruppi FROM (SELECT type, sync_id FROM web_health_samples WHERE sync_id <> '' GROUP BY type, sync_id HAVING COUNT(*) > 1) GROUP BY type")

diary = query("SELECT UPPER(id) AS id, day, kcal, deleted, COALESCE(json_extract(app, '$.nutritionNotDeclared'), 0) AS nd FROM web_food_diary")
health = query(f"SELECT UPPER(sync_id) AS sid, day, value FROM web_health_samples WHERE type = '{ENERGY}' AND sync_id LIKE 'lifeos-nutrition-%-3'")
inHealth = {r['sid'][len('LIFEOS-NUTRITION-'):-2]: r for r in health}
alive = {r['id']: r for r in diary if not r['deleted'] and not r['nd']}
deleted = {r['id'] for r in diary if r['deleted']}
missing = sorted((r['day'] for k, r in alive.items() if k not in inHealth))
extra = sorted((r['day'], 'cancellato nel diario' if k in deleted else 'assente dal diario') for k, r in inHealth.items() if k not in alive)
kcal = sum(1 for k, r in alive.items() if k in inHealth and abs((r['kcal'] or 0) - inHealth[k]['value']) > 1)
day = sum(1 for k, r in alive.items() if k in inHealth and r['day'] != inHealth[k]['day'])
print(f"\n== Diario: {len(alive)} pasti con macro, {sum(1 for r in diary if not r['deleted'] and r['nd'])} senza macro, {len(deleted)} cancellati")
print(f"== Pasti LifeOS in Salute: {len(inHealth)}")
print(f"== Nel diario ma non in Salute: {len(missing)} {missing[:20]}")
print(f"== In Salute ma non vivi nel diario: {len(extra)} {extra[:20]}")
print(f"== Stesso pasto, kcal diverse (>1): {kcal}; giorno diverso: {day}")
show('Ultimi 14 giorni: kcal in Salute (tutte le app) e parte LifeOS', f"""SELECT day, ROUND(SUM(value)) AS salute, ROUND(SUM(CASE WHEN sync_id LIKE 'lifeos-nutrition-%' THEN value ELSE 0 END)) AS lifeos
  FROM web_health_samples WHERE type = '{ENERGY}' AND day >= date('now', '-14 day') GROUP BY day ORDER BY day DESC""")
