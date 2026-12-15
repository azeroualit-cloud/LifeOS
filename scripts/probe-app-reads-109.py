"""PERF-109: size and time of the app's three big reads on the online app Worker. Read only.

Prints only method names, HTTP status, bytes and milliseconds: never records, never credentials.
"""
import os, json, time, datetime, urllib.request, urllib.error, http.cookiejar

ORIGIN = 'https://lifeos-native-test.a-zeroual-it.workers.dev'
jar = http.cookiejar.CookieJar()
client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

def call(path, payload):
    req = urllib.request.Request(ORIGIN + path, data=json.dumps(payload).encode(), method='POST',
                                 headers={'Origin': ORIGIN, 'Content-Type': 'application/json', 'User-Agent': 'LifeOS-Native-Check/1.0', 'X-LifeOS-Plans-Version': '2'})
    start = time.monotonic()
    try:
        with client.open(req, timeout=60) as r: body, code = r.read(), r.status
    except urllib.error.HTTPError as e: body, code = e.read(), e.code
    return code, len(body), (time.monotonic() - start) * 1000

code, _, _ = call('/auth/login', {'user': 'nas', 'password': os.environ.get('LIFEOS_TEST_PASSWORD', '')})
print('LOGIN', code)
today = datetime.date.today()
month = today.strftime('%Y-%m')
print('| Lettura | HTTP | KB | ms (rete + server) |')
print('|---|---|---|---|')
for method, args in [('getLifeData', [month]), ('getFinanceOverview', [today.year, today.month]), ('getFinanceData', [today.year, today.month])]:
    times = []
    for _ in range(3):
        code, size, ms = call('/api/' + method, args)
        times.append(ms)
    print('| %s | %s | %.0f | %.0f |' % (method, code, size / 1024, sorted(times)[1]))
