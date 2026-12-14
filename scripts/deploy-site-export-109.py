"""Sito `lifeos`: Admin con «Esporta tutto (ZIP)» (EXPORT-ALL-109). Solo la pagina cambia, il Worker resta com'è.
Parte dal modulo online: se APP_HTML online non è identica a quella del ramo base (BASE_APP_HTML) si ferma senza scrivere (niente modifiche perse).
Se l'upload non si verifica il vecchio modulo viene rimesso (helper comune). Non stampa codice né credenziali."""
from pathlib import Path
import importlib.util, os, sys

def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module

site93 = load('deploy-site-93.py')
health = load('deploy-site-health-108.py')
deployment = site93.deployment

def transform(source):
    html = Path('web/app.html').read_text(encoding='utf-8')
    if 'data-adm="zip"' not in html: raise RuntimeError('web/app.html senza esportazione ZIP; nessuna scrittura.')
    base = Path(os.environ.get('BASE_APP_HTML', '/tmp/base-app.html')).read_text(encoding='utf-8')
    live = health.live_html(source)
    if live != html and live != base:
        at = next((i for i, (a, b) in enumerate(zip(live, base)) if a != b), min(len(live), len(base)))
        print('::notice title=Differenza pagina online::lunghezza online %d, ramo base %d, prima differenza al carattere %d: online «%s» / base «%s»' % (len(live), len(base), at, live[at:at + 70].replace('\n', ' '), base[at:at + 70].replace('\n', ' ')))
        raise RuntimeError('La pagina online non è quella del ramo base: qualcosa è stato pubblicato da altrove; nessuna scrittura.')
    return site93.replace_app_html(source, html)

if __name__ == '__main__':
    deployment.helpers.WORKERS = ['lifeos']
    deployment.transform = transform
    try:
        deployment.main(label='SITE_EXPORT_109_DEPLOYED_AND_VERIFIED')
    except Exception as error:
        print('::error title=Deploy lifeos::' + type(error).__name__ + ': ' + str(error)[:300])
        raise SystemExit(1)
