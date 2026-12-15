"""SECURITY-REVIEW-110 (Nas 14/12: «revisione di sicurezza e dei bug del sito e del worker con correzione e test»).
Parte dai moduli ONLINE dei due Worker e cambia solo questi punti, ognuno verificato prima di scrivere:
  1. AUTH-LIMIT-110 (lifeos e lifeos-native-test): dopo 5 password sbagliate in 15 minuti dallo stesso IP la password
     non viene più provata (429) fino a fine finestra. Conta solo i tentativi con password (POST /auth/login o
     Authorization: Basic), mai i cookie di sessione: l'app che ha già la sessione non può bloccarsi. In memoria,
     niente scritture D1. Il confronto della password al login diventa a tempo costante (come già checkPassword).
  2. ADMIN-STATUS-110 (solo lifeos): il D1 vero accetta al massimo 5 SELECT in un UNION ALL (misurato il 14/12);
     getAdminStatus ne mandava fino a 100 e falliva sempre. Ora blocchi da 5, tutti in un solo batch.
APP_HTML, binding, segreti, cron e Cloudflare Access restano com'erano; se l'upload non si verifica l'helper rimette i
moduli di prima. Nei log solo esiti, mai codice o dati. Con LIFEOS_BACKEND_AUDIT_ONLY=1 controlla e non scrive."""
from pathlib import Path
import importlib.util, json, re, sys

spec = importlib.util.spec_from_file_location('deployment', Path(__file__).with_name('deploy-unified-activities.py'))
deployment = importlib.util.module_from_spec(spec); spec.loader.exec_module(deployment)

MARK_AUTH = '// AUTH-LIMIT-110'
MARK_ADMIN = '// ADMIN-STATUS-110'

AUTH_HELPERS = MARK_AUTH + ''': password sbagliate per IP, in memoria del Worker (nessuna scrittura D1).
var authFailures = new Map();
function authLocked(ip) {
  const e = authFailures.get(ip);
  return !!e && e.n >= 5 && e.until > Date.now();
}
function authFailed(ip) {
  const now = Date.now(), e = authFailures.get(ip);
  if (e && e.until > now) e.n++;
  else {
    if (authFailures.size > 1000) authFailures.clear();
    authFailures.set(ip, { n: 1, until: now + 9e5 });
  }
}
async function sameSecret(a, b) {
  const enc = new TextEncoder(), [x, y] = (await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))])).map((d) => new Uint8Array(d));
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
'''

LOGIN = 'if (request.method === "POST" && path === "/auth/login") {'
LOGIN_GUARD = ('const authIp = request.headers.get("cf-connecting-ip") || "", withPassword = request.method === "POST" && path === "/auth/login" || '
               '(request.headers.get("authorization") || "").startsWith("Basic ");\n'
               '      if (withPassword && authLocked(authIp)) return fail("Troppi tentativi. Riprova tra 15 minuti.", 429);\n      ')
COMPARE_OLD = 'input.password !== env.APP_PASSWORD'
COMPARE_NEW = '!await sameSecret(input.password, env.APP_PASSWORD)'
BAD_LOGIN_OLD = 'return fail("Credenziali non valide.", 401);'
BAD_LOGIN_NEW = '{ authFailed(authIp); return fail("Credenziali non valide.", 401); }'
SESSION_OLD = 'if (!await validSession(request, env.APP_PASSWORD) && !await checkPassword(request, env.APP_PASSWORD)) {'
SESSION_NEW = SESSION_OLD + '\n        if (withPassword) authFailed(authIp);'

ADMIN_NEW = (MARK_ADMIN + ': D1 accetta al massimo 5 SELECT per UNION ALL: blocchi da 5, un solo batch.\n'
             '  const parts = [];\n'
             '  for (let i = 0; i < tables.length; i += 5) parts.push(env.DB.prepare(tables.slice(i, i + 5).map((n, k) => "SELECT " + (i + k) + " AS i, COUNT(*) AS n FROM " + q(n)).join(" UNION ALL ")));\n'
             '  for (const part of parts.length ? await env.DB.batch(parts) : []) for (const r of part.results) counts[Number(r.i)] = { name: tables[Number(r.i)], rows: Number(r.n || 0) };\n')


def once(source, old, new, what):
    if source.count(old) != 1: raise RuntimeError('Punto non riconosciuto (' + what + '); nessuna scrittura.')
    return source.replace(old, new, 1)


def harden_auth(source):
    if MARK_AUTH in source: return source
    for name in ('authLocked', 'authFailed', 'sameSecret', 'authFailures'):
        if 'function ' + name + '(' in source or 'var ' + name + ' ' in source: raise RuntimeError('Nome già presente: ' + name + '; nessuna scrittura.')
    source = once(source, 'async function checkPassword(req, secret) {', AUTH_HELPERS + 'async function checkPassword(req, secret) {', 'checkPassword')
    source = once(source, LOGIN, LOGIN_GUARD + LOGIN, 'login')
    source = once(source, COMPARE_OLD, COMPARE_NEW, 'confronto password')
    source = once(source, BAD_LOGIN_OLD, BAD_LOGIN_NEW, 'login sbagliato')
    return once(source, SESSION_OLD, SESSION_NEW, 'sessione')


def fix_admin_status(source):
    # Il modulo online ha righe con \r\n (upload precedenti): i punti si cercano senza badare al fine riga.
    if MARK_ADMIN in source: return source
    if source.count('async function getAdminStatus(env) {') != 1: raise RuntimeError('getAdminStatus non riconosciuto; nessuna scrittura.')
    start = source.index('async function getAdminStatus(env) {')
    loop = re.compile(r'  for \(let i = 0; i < tables\.length; i \+= 100\) \{\r?\n    const part = tables\.slice\(i, i \+ 100\);\r?\n'
                      r'.*?UNION ALL.*?\r?\n.*?counts\[Number\(r\.i\)\].*?\r?\n  \}\r?\n')
    m = loop.search(source, start, start + 1500)
    if not m: raise RuntimeError('Ciclo di getAdminStatus diverso dal previsto; nessuna scrittura.')
    return source[:m.start()] + ADMIN_NEW + source[m.end():]


GUARD_V1 = 'if (withPassword && authLocked(authIp)) return fail('
GUARD_V2 = ('if (withPassword && (authLocked(authIp) || env.AUTH_LIMIT && !(await env.AUTH_LIMIT.limit({ key: authIp }).catch(() => ({ success: true }))).success)) return fail(')
RATE_LIMIT = {'type': 'ratelimit', 'name': 'AUTH_LIMIT', 'namespace_id': '1110', 'simple': {'limit': 5, 'period': 60}}


def colo_limit(source):
    # AUTH-LIMIT-110 v2: la memoria vale per una sola istanza (dall'esterno 6 tentativi su 6 istanze diverse = sempre 401).
    # Il limitatore di Cloudflare (binding AUTH_LIMIT) conta per tutta la sede: 5 tentativi con password al minuto per IP.
    return source if GUARD_V2 in source else once(source, GUARD_V1, GUARD_V2, 'blocco per sede')


def transform_site(source):
    return colo_limit(fix_admin_status(harden_auth(source)))


def transform_app(source):
    return colo_limit(harden_auth(source))


def with_rate_limit_binding():
    # L'helper ricarica i binding dalle impostazioni online: qui si aggiunge AUTH_LIMIT se manca (resto invariato).
    original = deployment.helpers.multipart
    def multipart(parts):
        name, kind, data = parts[0]
        if name == 'metadata':
            meta = json.loads(data)
            if not any(b.get('name') == 'AUTH_LIMIT' for b in meta['bindings']): meta['bindings'].append(RATE_LIMIT)
            parts = [(name, kind, json.dumps(meta).encode()), *parts[1:]]
        return original(parts)
    deployment.helpers.multipart = multipart


if __name__ == '__main__':
    worker = sys.argv[1] if len(sys.argv) > 1 else ''
    if worker not in ('lifeos', 'lifeos-native-test'): raise SystemExit('Uso: deploy-security-110.py lifeos|lifeos-native-test')
    deployment.helpers.WORKERS = [worker]
    deployment.transform = transform_site if worker == 'lifeos' else transform_app
    with_rate_limit_binding()
    try:
        deployment.main(label='SECURITY_110_' + worker.upper().replace('-', '_') + '_DEPLOYED_AND_VERIFIED')
    except Exception as error:
        print('::error title=Deploy ' + worker + '::' + type(error).__name__ + ': ' + str(error)[:300])
        raise SystemExit(1)
