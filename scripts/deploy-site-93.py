"""Site Worker `lifeos`: new web interface and the shared food diary (DEPLOY-WORKERS-93-2026-11-22).

Starts from the live module (never from a local copy of the backend), so everything already
online is kept. Three changes only, each checked before writing:
  1. APP_HTML is replaced by the site interface `site/app.html` (from codex/revision77);
  2. the diary block (`site/diary.js`, the tail of web/life-api.js) is added once behind a marker;
  3. the five diary routes are added next to the Bloom routes.
Bindings, secrets and Cloudflare Access are preserved by the shared deploy helper, which also
rolls back if the upload cannot be verified. Never logs source or credentials.
"""
from pathlib import Path
import importlib.util, json, re

spec = importlib.util.spec_from_file_location('deployment', Path(__file__).with_name('deploy-unified-activities.py'))
deployment = importlib.util.module_from_spec(spec)
spec.loader.exec_module(deployment)

MARKER = '// LIFEOS_SITE_DIARY_93'
ANCHOR = 'async function getFinanceMeta(env) {'
ROUTE_AFTER = 'if (method === "importBloom") return response(await importBloom(env, args[0]));'
ROUTES = ''.join('\n      if (method === "%s") return response(await %s(env, %s));' % (m, m, a) for m, a in [
    ('listFoodDiary', 'args[0]'), ('listFoodDiaryDays', 'args[0], args[1]'), ('saveFoodDiaryEntry', 'args[0]'),
    ('deleteFoodDiaryEntry', 'args[0], args[1]'), ('importFoodDiary', 'args[0]'),
    ('getSettings', 'args[0]'), ('saveSettings', 'args[0], args[1], args[2]'), ('addAlertLog', 'args[0]'), ('listAlertLog', 'args[0]')])


def diary_block():
    text = Path('site/diary.js').read_text(encoding='utf-8')
    if not text.startswith('let ndReady = null;') or 'async function saveFoodDiaryEntry(' not in text:
        raise RuntimeError('Blocco del diario non riconosciuto; nessuna scrittura.')
    return MARKER + '\n' + text.rstrip('\n') + '\n'


def replace_app_html(source, html):
    """Replaces the string assigned to APP_HTML whatever the quoting (bundlers may use ` or ')."""
    found = list(re.finditer(r'\b(?:var|let|const)\s+APP_HTML\s*=\s*', source))
    if len(found) != 1:
        raise RuntimeError('APP_HTML non trovato nel Worker online (%d); nessuna scrittura.' % len(found))
    start = found[0].end()
    quote = source[start:start + 1]
    if quote not in ('"', "'", '`'):
        raise RuntimeError('APP_HTML non e una stringa; nessuna scrittura.')
    i = start + 1
    while i < len(source):
        c = source[i]
        if c == '\\':
            i += 2
            continue
        if quote == '`' and source.startswith('${', i):
            raise RuntimeError('APP_HTML con espressioni; nessuna scrittura.')
        if c == quote:
            break
        i += 1
    else:
        raise RuntimeError('Fine di APP_HTML non trovata; nessuna scrittura.')
    if '</html>' not in source[start:i + 1]:
        raise RuntimeError('APP_HTML online non contiene una pagina; nessuna scrittura.')
    return source[:start] + json.dumps(html, ensure_ascii=True) + source[i + 1:]


CSP_FINAL = ("default-src 'self' data:; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net; style-src 'unsafe-inline'; "
             "img-src 'self' data: https://tile.openstreetmap.org; "
             "connect-src 'self' https://api.open-meteo.com https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co https://*.hf.co; "
             "worker-src blob:")
CSP_KNOWN = [
    "default-src 'self' data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://api.open-meteo.com",
    "default-src 'self' data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self' https://api.open-meteo.com",
]


def allow_map_tiles(source):
    """SITE-BLOOM-ALERTS-99: OpenStreetMap tiles for the Bloom map. SITE-RESTRUCTURE-REST-99 (user: «implementa tutto»):
    Trascrivi runs Whisper in the browser, so the page may start a blob worker, load transformers.js from jsDelivr,
    compile WebAssembly and download the model from Hugging Face. Audio never leaves the browser."""
    if CSP_FINAL in source:
        return source
    for known in CSP_KNOWN:
        if source.count(known) == 1:
            return source.replace(known, CSP_FINAL, 1)
    raise RuntimeError('Regola di sicurezza della pagina non riconosciuta; nessuna scrittura.')


def transform(source):
    source = allow_map_tiles(source)
    html = Path('site/app.html').read_text(encoding='utf-8')
    if '<html' not in html or 'fdSection' not in html:
        raise RuntimeError('Interfaccia del sito non riconosciuta; nessuna scrittura.')
    source = replace_app_html(source, html)
    block = diary_block()
    if MARKER in source:
        if block not in source:
            # Build 95: an older diary block is replaced in place (it ends right before ANCHOR).
            start = source.index(MARKER)
            end = source.index(ANCHOR, start)
            if source.count(MARKER) != 1 or source.count(ANCHOR) != 1:
                raise RuntimeError('Blocco del diario non riconosciuto nel Worker online; nessuna scrittura.')
            source = source[:start] + block + source[end:]
    else:
        for name in ['listFoodDiary', 'saveFoodDiaryEntry', 'ndTables']:
            if re.search(r'\bfunction ' + name + r'\(', source):
                raise RuntimeError('Nome gia presente nel Worker: ' + name + '; nessuna scrittura.')
        if source.count(ANCHOR) != 1:
            raise RuntimeError('Punto di inserimento del diario non riconosciuto; nessuna scrittura.')
        source = source.replace(ANCHOR, block + ANCHOR, 1)
    missing = ''.join('\n' + line for line in ROUTES.split('\n') if line.strip() and line.strip() not in source)
    if missing:
        if source.count(ROUTE_AFTER) != 1:
            raise RuntimeError('Rotte Bloom non trovate; nessuna scrittura.')
        source = source.replace(ROUTE_AFTER, ROUTE_AFTER + missing, 1)
    return source


if __name__ == '__main__':
    deployment.helpers.WORKERS = ['lifeos']
    deployment.transform = transform
    try:
        deployment.main(label='SITE_93_DEPLOYED_AND_VERIFIED')
    except Exception as error:
        # Messages are fixed Italian texts or exception classes: no source, records or credentials.
        print('::error title=Deploy lifeos::' + type(error).__name__ + ': ' + str(error)[:300])
        raise SystemExit(1)
