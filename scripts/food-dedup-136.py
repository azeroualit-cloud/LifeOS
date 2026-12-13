"""FOOD-DEDUP-2026-12-13: cibi duplicati nel D1 di lifeos (tabelle condivise sito + app).

Modi (variabile MODE):
  backup  copia in D1 (web_*_backup_20261213) + dump cifrato per l'artifact. Nessuna modifica ai dati.
  apply   legge scripts/food-dedup-136-plan.json (solo id) e unisce: ripunta i pasti del diario
          (app.foodID) e le pile di integratori al cibo tenuto, poi cancella i doppioni
          (il trigger web_foods_tombstone li segnala all'app).
Nei log solo conteggi e id, mai nomi o valori.
"""
import json, os, subprocess, sys, time, urllib.request, urllib.error

ACCOUNT = '1728c3b1b852eb6285646842db7256de'
DATABASE = 'a90a8c6d-d6eb-4dc6-8fdb-382e4ad4485a'
TOKEN = os.environ['CLOUDFLARE_API_TOKEN'].strip()
STAMP = '20261213'
TABLES = ['web_foods', 'web_foods_app', 'web_food_diary', 'web_settings']


def q(sql, params=None):
    body = {'sql': sql}
    if params: body['params'] = params
    req = urllib.request.Request(
        f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/d1/database/{DATABASE}/query',
        data=json.dumps(body).encode(), method='POST',
        headers={'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json'})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.loads(r.read())['result'][0]['results']
        except urllib.error.HTTPError as e:
            codes = []
            try: codes = [x.get('code') for x in json.loads(e.read() or b'{}').get('errors', [])]
            except Exception: pass
            print('HTTP', e.code, codes, 'tentativo', attempt + 1)
            if attempt == 3: raise
            time.sleep(3 + attempt * 4)


def count(t):
    return q(f'SELECT COUNT(*) AS n FROM {t}')[0]['n']


def exists(t):
    return bool(q("SELECT name FROM sqlite_master WHERE type='table' AND name=?", [t]))


def backup():
    tables = q("SELECT name, sql FROM sqlite_master WHERE type IN ('table','trigger') ORDER BY name")
    print('TABELLE', len(tables))
    for t in tables:
        if 'food' in (t['sql'] or '').lower() or 'food' in t['name']: print('  food:', t['name'])
    dump = {'schema': tables}
    for t in TABLES:
        if not exists(t):
            print('MANCA', t); continue
        b = f'{t}_backup_{STAMP}'
        if not exists(b): q(f'CREATE TABLE {b} AS SELECT * FROM {t}')
        n, nb = count(t), count(b)
        print('BACKUP', t, n, '->', b, nb, 'OK' if n == nb else 'DIVERSO')
        rows, off = [], 0
        while True:
            part = q(f'SELECT * FROM {t} ORDER BY rowid LIMIT 500 OFFSET {off}')
            rows += part; off += 500
            if len(part) < 500: break
        dump[t] = rows
        print('DUMP', t, len(rows))
    tomb = q("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='web_foods_tombstone'")[0]['n']
    print('TRIGGER_TOMBSTONE', tomb)
    with open('dump.json', 'w') as f: json.dump(dump, f, ensure_ascii=False)
    sh = lambda c: subprocess.run(c, shell=True, check=True)
    sh('openssl rand -out k.bin 32')
    sh('openssl enc -aes-256-cbc -pbkdf2 -salt -in dump.json -out dump.json.enc -pass file:k.bin')
    sh('openssl pkeyutl -encrypt -pubin -inkey scripts/food-dedup-136.pub.pem -in k.bin -out k.bin.enc')
    sh('rm -f dump.json k.bin')


def apply():
    plan = json.load(open('scripts/food-dedup-136-plan.json'))
    groups = plan['merge']
    for t in TABLES:
        if exists(t) and not exists(f'{t}_backup_{STAMP}'):
            sys.exit('Backup mancante per ' + t + ': fermo.')
    now_ms = int(time.time() * 1000)
    repointed = deleted = stacks = 0
    for keep, drops in groups:
        if not q('SELECT id FROM web_foods WHERE id=?', [keep]):
            print('SALTO gruppo: manca il tenuto', keep); continue
        for d in drops:
            if d == keep: continue
            rows = q("SELECT id FROM web_food_diary WHERE json_extract(app,'$.foodID')=?", [d])
            if rows:
                q("UPDATE web_food_diary SET app=json_set(app,'$.foodID',?), modified=?, revision=revision+1 WHERE json_extract(app,'$.foodID')=?", [keep, now_ms, d])
                repointed += len(rows)
            q('DELETE FROM web_foods_app WHERE id=?', [d])
            res = q('SELECT id FROM web_foods WHERE id=?', [d])
            if res:
                q('DELETE FROM web_foods WHERE id=?', [d]); deleted += 1
    # pile di integratori nelle impostazioni condivise
    mapping = {d: k for k, ds in groups for d in ds if d != k}
    for row in q("SELECT key, doc FROM web_settings WHERE key='supplement-stacks'"):
        doc = json.loads(row['doc'] or '{}'); changed = False
        for s in doc.get('stacks', []) or []:
            for it in s.get('items', []) or []:
                if it.get('foodID') in mapping: it['foodID'] = mapping[it['foodID']]; changed = True; stacks += 1
        if changed:
            q('UPDATE web_settings SET doc=?, modified=? WHERE key=?', [json.dumps(doc, ensure_ascii=False), now_ms, row['key']])
    print('GRUPPI', len(groups), 'CANCELLATI', deleted, 'PASTI_RIPUNTATI', repointed, 'INTEGRATORI_RIPUNTATI', stacks)
    print('CIBI_ORA', count('web_foods'))
    left = [d for d in mapping if q('SELECT id FROM web_foods WHERE id=?', [d])]
    dangling = q("SELECT COUNT(*) AS n FROM web_food_diary WHERE json_extract(app,'$.foodID') IN (SELECT value FROM json_each(?))", [json.dumps(list(mapping))])[0]['n']
    print('VERIFICA doppioni rimasti', len(left), 'pasti ancora sui doppioni', dangling)
    if left or dangling: sys.exit(1)


{'backup': backup, 'apply': apply}[os.environ.get('MODE', 'backup')]()
