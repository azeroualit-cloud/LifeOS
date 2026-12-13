"""Read-only audit: which server methods the iPhone app calls exist on the app Worker (lifeos-native-test) and the site Worker (lifeos).

Never writes, never prints source, records or credentials: only method names, booleans, status codes, hashes and sizes.
"""
import os, json, hashlib, urllib.request, urllib.error, importlib.util, re, http.cookiejar
from pathlib import Path

spec = importlib.util.spec_from_file_location('h', Path(__file__).with_name('deploy-lifeos-61.py'))
h = importlib.util.module_from_spec(spec); spec.loader.exec_module(h)
TOKEN = os.environ['CLOUDFLARE_API_TOKEN'].strip()
METHODS = [m.strip() for m in Path(__file__).with_name('app-methods-107.txt').read_text().split() if m.strip()]

def api(path, raw=False):
    req = urllib.request.Request('https://api.cloudflare.com/client/v4/accounts/' + h.ACCOUNT + path, headers={'Authorization': 'Bearer ' + TOKEN})
    with urllib.request.urlopen(req, timeout=90) as r:
        body = r.read()
        return (body, r.headers) if raw else json.loads(body)['result']

def source(name):
    entry, parts = h.modules(*api('/workers/scripts/' + name + '/content/v2', raw=True))
    return entry, {n: d.decode('utf-8', 'replace') for n, k, d in parts if n.endswith(('.js', '.mjs')) or 'javascript' in k}

def handled(text, m):
    q = '"' + m + '"'
    return q in text or "'" + m + "'" in text or re.search(r'\b' + re.escape(m) + r'\s*[:(]', text) is not None

report = {}
for worker in ['lifeos-native-test', 'lifeos']:
    try:
        deps = api('/workers/scripts/' + worker + '/deployments')['deployments']
        live = [(v['version_id'][:8], v['percentage']) for v in deps[0]['versions']]
        entry, mods = source(worker)
        text = '\n'.join(mods.values())
        print('WORKER', worker, 'deployed', live, 'deployed_at', deps[0].get('created_on'), 'content_v2_sha', hashlib.sha256(text.encode()).hexdigest()[:12], 'modules', len(mods), 'bytes', len(text))
        print('  markers', {k: (k in text) for k in ['LIFEOS_BLOOM_FOODS_93', 'LIFEOS_UNIFIED_ACTIVITIES_68', 'applyEventOps', 'importHealthSamples', 'validSession', 'APP_PASSWORD']})
        report[worker] = {m: handled(text, m) for m in METHODS}
    except Exception as e:
        print('WORKER', worker, 'ERRORE', type(e).__name__, getattr(e, 'code', ''))

print('\nMETODO                         APP-WORKER  SITO')
for m in METHODS:
    a = report.get('lifeos-native-test', {}).get(m); s = report.get('lifeos', {}).get(m)
    flag = '  <-- MANCA nel Worker app' if a is False else ''
    print('%-30s %-11s %-5s%s' % (m, a, s, flag))

# Live probe of the DEPLOYED app Worker: only read methods and the two op methods with an empty list (rejected before any write).
origin = 'https://lifeos-native-test.a-zeroual-it.workers.dev'
jar = http.cookiejar.CookieJar(); client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
def call(path, payload):
    req = urllib.request.Request(origin + path, data=json.dumps(payload).encode(), method='POST', headers={'Origin': origin, 'Content-Type': 'application/json', 'User-Agent': 'LifeOS-Native-Check/1.0', 'X-LifeOS-Plans-Version': '2'})
    try:
        with client.open(req, timeout=60) as r: return r.status, r.read()
    except urllib.error.HTTPError as e: return e.code, e.read()
code, _ = call('/auth/login', {'user': 'nas', 'password': os.environ['LIFEOS_TEST_PASSWORD']})
print('\nLOGIN', code)
probe = [m for m in METHODS if m.startswith(('get', 'list')) or m == 'healthSyncSummary'] + ['healthSyncSummary', 'listHealthDays', 'listHealthWorkouts']
for m in sorted(set(probe)):
    args = {'getSettings': ['event-types'], 'getLifeData': ['2026-12'], 'getFinanceOverview': [2026, 12], 'getFinanceData': [2026, 12], 'getFinancePlans': ['2026-12'], 'listFoodDiary': [1e15], 'listHealthDays': ['2026-01-01', '2026-01-02'], 'listHealthWorkouts': ['2026-01-01', '2026-01-02']}.get(m, [])
    code, body = call('/api/' + m, args)
    missing = body.strip() == 'Operazione non disponibile.'.encode()
    print('PROBE %-28s HTTP %s %s' % (m, code, 'NON DISPONIBILE' if missing else ('ok' if code == 200 else 'esiste (rifiuta argomenti vuoti)')))
for m in ['applyEventOps', 'applyTypeOps']:
    code, body = call('/api/' + m, [[]])
    print('PROBE %-28s HTTP %s %s' % (m, code, 'NON DISPONIBILE' if body.strip() == 'Operazione non disponibile.'.encode() else 'esiste'))
# Session check: an old cookie stays valid across deploys only if the HMAC key (APP_PASSWORD) is unchanged; a cookie-less call must give 401.
anon = urllib.request.build_opener()
req = urllib.request.Request(origin + '/api/getLifeData', data=b'["2026-12"]', method='POST', headers={'Origin': origin, 'Content-Type': 'application/json'})
try:
    with anon.open(req, timeout=60) as r: print('NO_COOKIE HTTP', r.status)
except urllib.error.HTTPError as e: print('NO_COOKIE HTTP', e.code, e.read()[:60].decode('utf-8', 'replace'))
