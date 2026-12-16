"""Read-only audit: which server methods the iPhone app calls exist on the app Worker (lifeos-native-test) and the site Worker (lifeos).

Never writes, never prints source, records or credentials: only method names, booleans, status codes, hashes and sizes.
"""
import os, json, hashlib, urllib.request, urllib.error, importlib.util, re, http.cookiejar
from pathlib import Path

spec = importlib.util.spec_from_file_location('h', Path(__file__).with_name('deploy-lifeos-61.py'))
h = importlib.util.module_from_spec(spec); spec.loader.exec_module(h)
TOKEN = os.environ['CLOUDFLARE_API_TOKEN'].strip()
METHODS = {m.strip() for m in Path(__file__).with_name('app-methods-107.txt').read_text().split() if m.strip()}
# Build 107 listed a legacy queue key. Count it again if a new caller appears.
METHODS.discard("saveHealthEntry")
def remote_literals(path, source):
    if path == "Sources/NativeOffline109.swift":
        source = source.replace('return !["getExpenseRequestStatus", "getShiftCalendar", "getExpenseRouting"].contains(method)', '')
    if path in {"Sources/DemoData.swift", "Sources/LocalLifeMutation.swift", "Sources/PendingWritesSection.swift",
                "Sources/NativeSyncPolicy.swift", "Sources/NativeStore.swift"}:
        # Legacy local mutations and migration filters, not requests. Leave calls intact.
        source = re.sub(r'(case |case "paintShift", |(?:write|\$0)\.method [!=]= |\["saveActivity", |"setRoutineCheck", "paintShift", )"saveHealthEntry"', r'\1""', source)
    return source

# The app sources of this checkout add any method named after build 107 (same rule that made the list).
VERB = r'(get|save|set|delete|list|apply|import|add|update|create|remove|rename|edit|resume|cancel|change|paint|split|trash|archive|restore|health|undo|move|reorder|mark|toggle|complete|clear|sync|upload|fetch|send|duplicate|copy|record|log|register|confirm|skip|pause|close|open|link|unlink|merge|classify|settle|pay|refresh|reset|search|export|estimate|publish|rotate)'
for f in [f for d in ['Sources', 'Share', 'Shared', 'Widget'] for f in Path(__file__).resolve().parent.parent.joinpath('native-next', d).glob('**/*.swift')]:
    METHODS |= {m[0] for m in re.findall(r'"(' + VERB + r'[A-Z][A-Za-z0-9]*)"', remote_literals(f.relative_to(Path(__file__).resolve().parent.parent / 'native-next').as_posix(), f.read_text(encoding='utf-8')))}
METHODS = sorted(METHODS - {'syncId', 'syncVersion'})  # HealthKit metadata keys, not server methods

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

strict = os.environ.get('LIFEOS_READ_ONLY_109') == '1'
report = {}
for worker in ['lifeos-native-test', 'lifeos']:
    try:
        deps = api('/workers/scripts/' + worker + '/deployments')['deployments']
        live = [(v['version_id'][:8], v['percentage']) for v in deps[0]['versions']]
        if strict and worker == 'lifeos-native-test':
            latest = api('/workers/scripts/' + worker + '/versions')['items'][0]['id']
            if [v['version_id'] for v in deps[0]['versions']] != [latest]:
                raise RuntimeError('Active version differs')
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
if strict and (code != 200 or not list(jar) or not report.get('lifeos-native-test')):
    raise SystemExit('Missing authenticated session or active source')
probe = [m for m in METHODS if m.startswith(('get', 'list')) or m == 'healthSyncSummary'] + ['healthSyncSummary', 'listHealthDays', 'listHealthWorkouts']
absent = [m for m, ok in report.get('lifeos-native-test', {}).items() if not ok] if strict else []
for m in sorted(set(probe)):
    args = {'getSettings': ['event-types'], 'getLifeData': ['2026-12'], 'getFinanceOverview': [2026, 12], 'getFinanceData': [2026, 12], 'getFinancePlans': ['2026-12'], 'listFoodDiary': [1e15], 'listHealthDays': ['2026-01-01', '2026-01-02'], 'listHealthWorkouts': ['2026-01-01', '2026-01-02']}.get(m, [])
    code, body = call('/api/' + m, args)
    missing = body.strip() == 'Operazione non disponibile.'.encode()
    print('PROBE %-28s HTTP %s %s' % (m, code, 'NON DISPONIBILE' if missing else ('ok' if code == 200 else 'esiste (rifiuta argomenti vuoti)')))
    if missing or (strict and code not in (200, 400, 422)): absent.append(m)
    if strict and code == 200:
        json.loads(body)
# Empty lists: the server checks them before writing anything (applyEventOps/applyTypeOps refuse them, the Health ones return 0).
for m in [] if strict else ['applyEventOps', 'applyTypeOps', 'importHealthSamples', 'deleteHealthSamples']:
    code, body = call('/api/' + m, [[]])
    missing = body.strip() == 'Operazione non disponibile.'.encode()
    if missing: absent.append(m)
    print('PROBE %-28s HTTP %s %s' % (m, code, 'NON DISPONIBILE' if missing else 'esiste'))
# CONTRACT-GATE-108: with LIFEOS_CONTRACT_GATE=1 the job fails when the app calls a method the online app Worker lacks.
# Known gaps are listed in scripts/app-contract-known-gaps.txt (one name per line, with the reason); nothing else is tolerated.
if os.environ.get('LIFEOS_CONTRACT_GATE') == '1':
    known = {line.split()[0] for line in Path(__file__).with_name('app-contract-known-gaps.txt').read_text().splitlines() if line.strip() and not line.startswith('#')}
    unexpected = sorted(set(absent) - known)
    print('GATE mancanti', sorted(set(absent)), 'tollerati', sorted(known & set(absent)))
    if unexpected:
        print('::error title=Contratto app-server::Il server dell app non ha: ' + ', '.join(unexpected))
        raise SystemExit(1)
    print('CONTRACT_GATE_OK')
