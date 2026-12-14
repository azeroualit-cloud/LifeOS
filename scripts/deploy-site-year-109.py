"""Sito `lifeos`: Statistiche di Nutrizione leggono Apple Salute dove il diario del sito è vuoto (STORICO-ANNO-109).
Solo APP_HTML cambia (il Worker ha già listHealthDays). Prima di scrivere: APP_HTML online deve essere IDENTICA a web/app.html
del ramo base claude/site-sq8hld (BASE_APP_HTML), se no si ferma senza scrivere. Se l'upload non si verifica, l'helper rimette il modulo precedente."""
from pathlib import Path
import importlib.util, os, re

def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module

health = load('deploy-site-health-108.py')
site93 = health.site93

def transform(source):
    html = Path('web/app.html').read_text(encoding='utf-8')
    if 'STORICO-ANNO-109' not in html: raise RuntimeError('web/app.html senza la correzione; nessuna scrittura.')
    if 'async function listHealthDays(' not in source: raise RuntimeError('Il Worker online non ha listHealthDays; nessuna scrittura.')
    base = Path(os.environ.get('BASE_APP_HTML', '/tmp/base-app.html')).read_text(encoding='utf-8')
    if health.live_html(source) != base: raise RuntimeError('La pagina online non è quella del ramo base: qualcosa è stato pubblicato da altrove; nessuna scrittura.')
    return site93.replace_app_html(source, html)

if __name__ == '__main__':
    health.deployment.helpers.WORKERS = ['lifeos']
    health.deployment.transform = transform
    try:
        health.deployment.main(label='SITE_YEAR_109_DEPLOYED_AND_VERIFIED')
    except Exception as error:
        print('::error title=Deploy lifeos::' + type(error).__name__ + ': ' + str(error)[:300])
        raise SystemExit(1)
