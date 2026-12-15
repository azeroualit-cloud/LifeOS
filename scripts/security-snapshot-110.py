"""SECURITY-REVIEW-110: copia in sola lettura dei due Worker online (lifeos = sito, lifeos-native-test = app) per la revisione.
Scarica codice, nomi e tipi dei binding (mai i valori dei segreti), cron, workers.dev e route; prova le URL senza login.
Il risultato esce solo cifrato (chiave pubblica scripts/security-snapshot-110.pub.pem). Nessuna scrittura su Cloudflare."""
import importlib.util, json, os, subprocess, urllib.request, urllib.error
from pathlib import Path

spec = importlib.util.spec_from_file_location('d61', Path(__file__).with_name('deploy-lifeos-61.py'))
d61 = importlib.util.module_from_spec(spec); spec.loader.exec_module(d61)
TOKEN = os.environ['CLOUDFLARE_API_TOKEN'].strip()
BASE = 'https://api.cloudflare.com/client/v4/accounts/' + d61.ACCOUNT


def api(path):
    req = urllib.request.Request(BASE + path, headers={'Authorization': 'Bearer ' + TOKEN})
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            raw = r.read()
            if 'json' in r.headers.get('Content-Type', ''): return json.loads(raw).get('result')
            return raw, r.headers
    except urllib.error.HTTPError as e:
        return {'error': e.code}


def probe(url, method='GET', body=None, headers=None):
    req = urllib.request.Request(url, data=body, method=method, headers={'User-Agent': 'lifeos-review', **(headers or {})})
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k): return None
    opener = urllib.request.build_opener(NoRedirect)
    try:
        r = opener.open(req, timeout=30); status, h, data = r.status, dict(r.headers), r.read(400)
    except urllib.error.HTTPError as e:
        status, h, data = e.code, dict(e.headers), e.read(400)
    except Exception as e:
        return {'url': url, 'error': type(e).__name__}
    keep = {k: v for k, v in h.items() if k.lower() in ('location', 'content-type', 'set-cookie', 'access-control-allow-origin',
            'content-security-policy', 'x-frame-options', 'strict-transport-security', 'cache-control', 'www-authenticate')}
    return {'url': url, 'method': method, 'status': status, 'headers': keep, 'body': data.decode('utf-8', 'replace')}


out = {}
for name in d61.WORKERS:
    settings = api('/workers/scripts/' + name + '/settings') or {}
    bindings = [{k: v for k, v in b.items() if k != 'text' or b.get('type') == 'plain_text'} for b in settings.get('bindings', [])]
    content = api('/workers/scripts/' + name + '/content/v2')
    entry, parts = d61.modules(*content) if isinstance(content, tuple) else (None, [])
    out[name] = {
        'settings': {k: v for k, v in settings.items() if k != 'bindings'}, 'bindings': bindings,
        'entry': entry, 'modules': {n: d.decode('utf-8', 'replace') for n, _, d in parts},
        'schedules': api('/workers/scripts/' + name + '/schedules'),
        'subdomain': api('/workers/scripts/' + name + '/subdomain'),
        'domains': api('/workers/domains?service=' + name),
        'deployments': api('/workers/scripts/' + name + '/deployments'),
        'versions': (api('/workers/scripts/' + name + '/versions') or {}),
    }
    host = 'https://' + name + '.a-zeroual-it.workers.dev'
    out[name]['probes'] = [probe(host + p) for p in ('/', '/login', '/setup', '/manifest.webmanifest', '/api/getLifeData')] + [
        probe(host + '/api/getLifeData', 'POST', b'[]', {'Content-Type': 'application/json'}),
        probe(host + '/api/getLifeData', 'POST', b'[]', {'Content-Type': 'application/json', 'Origin': host}),
        probe(host + '/api/getLifeData', 'OPTIONS', None, {'Origin': 'https://evil.example', 'Access-Control-Request-Method': 'POST'}),
        probe(host + '/auth/login', 'POST', b'{"user":"nas","password":"x"}', {'Content-Type': 'application/json', 'Origin': host}),
    ]
    print(name, 'moduli', len(parts), 'binding', [(b.get('name'), b.get('type')) for b in bindings])

def d1(sql):
    req = urllib.request.Request(BASE + '/d1/database/' + d61.DATABASE + '/query', data=json.dumps({'sql': sql}).encode(), method='POST',
                                 headers={'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=90) as r: return json.loads(r.read())['result'][0]['results']

# Solo struttura (CREATE TABLE/INDEX/TRIGGER) e conteggi: nessun dato.
schema = d1("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE '_cf_%' ORDER BY type,name")
counts = {}
for t in [x['name'] for x in schema if x['type'] == 'table']:
    try: counts[t] = d1('SELECT COUNT(*) AS n FROM "' + t.replace('"', '""') + '"')[0]['n']
    except Exception as e: counts[t] = type(e).__name__
out['d1'] = {'schema': schema, 'counts': counts}
# Limite dei termini UNION ALL nel D1 vero (getAdminStatus li usa a blocchi): solo SELECT di costanti, nessun dato.
limit = {}
for n in (5, 6, 8, 10, 20, 50, 100):
    try: d1(' UNION ALL '.join('SELECT %d AS i' % i for i in range(n))); limit[n] = 'ok'
    except Exception as e: limit[n] = type(e).__name__
out['d1']['compound'] = limit
print('UNION ALL', limit)
print('d1 oggetti', len(schema))
# Errori degli ultimi 3 giorni dai log dei Worker (Workers Observability): eccezioni ed errori, per trovare i bug veri.
import time
def telemetry(worker):
    now = int(time.time() * 1000)
    body = {'queryId': 'lifeos-review-' + worker, 'timeframe': {'from': now - 3 * 864e5, 'to': now}, 'view': 'events', 'limit': 500,
            'parameters': {'filters': [{'key': '$metadata.service', 'operation': 'eq', 'type': 'string', 'value': worker},
                                       {'key': '$metadata.error', 'operation': 'exists', 'type': 'string'}]}}
    req = urllib.request.Request(BASE + '/workers/observability/telemetry/query', data=json.dumps(body).encode(), method='POST',
                                 headers={'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=90) as r: return json.loads(r.read()).get('result')
    except urllib.error.HTTPError as e: return {'error': e.code, 'body': e.read()[:300].decode('utf-8', 'replace')}
for name in d61.WORKERS:
    out[name]['errors'] = telemetry(name)
    print(name, 'log errori:', 'errore API' if 'error' in (out[name]['errors'] or {}) else 'letti')
Path('snap.json').write_text(json.dumps(out))
sh = lambda c: subprocess.run(c, shell=True, check=True)
sh('openssl rand -out k.bin 32')
sh('openssl enc -aes-256-cbc -pbkdf2 -salt -in snap.json -out snap.json.enc -pass file:k.bin')
sh('openssl pkeyutl -encrypt -pubin -inkey scripts/security-snapshot-110.pub.pem -in k.bin -out k.bin.enc')
sh('rm -f snap.json k.bin')
print('SNAPSHOT_CIFRATO_PRONTO')
