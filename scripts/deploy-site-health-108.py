"""Sito `lifeos`: Statistiche con Passi e Allenamenti (STATS-HEALTH-108). Parte dal modulo online, non da una copia locale.
Tre cose, ognuna verificata prima di scrivere:
  1. APP_HTML online deve essere IDENTICA a quella del ramo base del sito (BASE_APP_HTML): se no, qualcosa è stato pubblicato
     da altrove e si ferma senza scrivere (niente modifiche perse);
  2. APP_HTML viene sostituita da web/app.html di questo ramo;
  3. si aggiunge listHealthDays (sola lettura, web/health-api.js) con la sua route, una volta sola.
Binding, segreti e Cloudflare Access restano com'erano; se l'upload non si verifica il vecchio modulo viene rimesso (helper comune).
Non stampa codice né credenziali."""
from pathlib import Path
import importlib.util, json, os, re

def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module

site93 = load('deploy-site-93.py')
deployment = site93.deployment
ROUTE_AFTER = 'if (method === "listFoodDiaryDays") return response(await listFoodDiaryDays(env, args[0], args[1]));'
ROUTE = '\n      if (method === "listHealthDays") return response(await listHealthDays(env, args[0], args[1]));'
ANCHOR = 'async function listFoodDiaryDays('

def live_html(source):
    found = list(re.finditer(r'\b(?:var|let|const)\s+APP_HTML\s*=\s*', source))
    if len(found) != 1: raise RuntimeError('APP_HTML non trovato nel Worker online; nessuna scrittura.')
    start = found[0].end()
    if source[start] != '"': raise RuntimeError('APP_HTML online non è una stringa JSON; nessuna scrittura.')
    i = start + 1
    while source[i] != '"': i += 2 if source[i] == '\\' else 1
    return json.loads(source[start:i + 1])

def transform(source):
    html = Path('web/app.html').read_text(encoding='utf-8')
    if 'stHealthDetail' not in html: raise RuntimeError('web/app.html senza Passi e Allenamenti; nessuna scrittura.')
    if 'async function listHealthDays(' not in source:
        base = Path(os.environ.get('BASE_APP_HTML', '/tmp/base-app.html')).read_text(encoding='utf-8')
        if live_html(source) != base: raise RuntimeError('La pagina online non è quella del ramo base: qualcosa è stato pubblicato da altrove; nessuna scrittura.')
    source = site93.replace_app_html(source, html)
    if 'async function listHealthDays(' not in source:
        fn = Path('web/health-api.js').read_text(encoding='utf-8').strip('\n') + '\n'
        if source.count(ANCHOR) != 1 or source.count(ROUTE_AFTER) != 1: raise RuntimeError('Punti di inserimento di listHealthDays non riconosciuti; nessuna scrittura.')
        source = source.replace(ANCHOR, fn + ANCHOR, 1).replace(ROUTE_AFTER, ROUTE_AFTER + ROUTE, 1)
    return source

if __name__ == '__main__':
    deployment.helpers.WORKERS = ['lifeos']
    deployment.transform = transform
    try:
        deployment.main(label='SITE_HEALTH_108_DEPLOYED_AND_VERIFIED')
    except Exception as error:
        print('::error title=Deploy lifeos::' + type(error).__name__ + ': ' + str(error)[:300])
        raise SystemExit(1)
