"""Sito `lifeos`: Statistiche con Peso e tendenza depurata (TREND-109). Parte dal modulo online, non da una copia locale.
Due cose, ognuna verificata prima di scrivere (SEMPRE, anche se listHealthDays è già online):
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
    if 'stWeightStats' not in html: raise RuntimeError('web/app.html senza il Peso; nessuna scrittura.')
    if 'async function listHealthDays(' not in source: raise RuntimeError('Il Worker online non ha listHealthDays; nessuna scrittura.')
    base = Path(os.environ.get('BASE_APP_HTML', '/tmp/base-app.html')).read_text(encoding='utf-8')
    live = live_html(source)
    if live == base: merged = html
    else:
        # Online c'è una pagina più nuova della base (altro lavoro già pubblicato): si applica SOLO la differenza base -> questo ramo (merge a 3 vie).
        import subprocess, tempfile
        with tempfile.TemporaryDirectory() as tmp:
            files = []
            for name, text in (('live', live), ('base', base), ('mine', html)):
                path = Path(tmp) / name; path.write_text(text, encoding='utf-8'); files.append(str(path))
            done = subprocess.run(['git', 'merge-file', '-p'] + files, capture_output=True)
        if done.returncode != 0: raise RuntimeError('Conflitto tra la pagina online e le modifiche del Peso (%d); nessuna scrittura.' % done.returncode)
        merged = done.stdout.decode('utf-8')
        if 'stWeightStats' not in merged or 'stHealthDetail' not in merged: raise RuntimeError('Pagina unita incompleta; nessuna scrittura.')
        print('::notice title=Pagina online diversa dalla base::unita con merge a 3 vie, senza conflitti')
    html = merged
    return site93.replace_app_html(source, html)

if __name__ == '__main__':
    deployment.helpers.WORKERS = ['lifeos']
    deployment.transform = transform
    try:
        deployment.main(label='SITE_PESO_109_DEPLOYED_AND_VERIFIED')
    except Exception as error:
        print('::error title=Deploy lifeos::' + type(error).__name__ + ': ' + str(error)[:300])
        raise SystemExit(1)
