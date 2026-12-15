"""Sito `lifeos`: «Il tuo anno» e «La tua settimana» a storie (WRAPPED-109). Solo la pagina cambia, il Worker resta com'è.
Parte dal modulo ONLINE e ci inserisce (o aggiorna) solo lo strato wrapped109 prima di </body>: tutto il resto pubblicato resta.
Se l'upload non si verifica il vecchio modulo viene rimesso (helper comune). Non stampa codice né credenziali."""
from pathlib import Path
import importlib.util

def load(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module

HERE = Path(__file__).resolve().parent
site93 = load(HERE / 'deploy-site-93.py', 'site93')
health = load(HERE / 'deploy-site-health-108.py', 'health108')
layer = load(HERE.parent / 'web/inject-wrapped109.py', 'wrapped109')
deployment = site93.deployment

def transform(source):
    live = health.live_html(source)
    if '<section id="stats"' not in live or '</body>' not in live: raise RuntimeError('Pagina online non riconosciuta; nessuna scrittura.')
    return site93.replace_app_html(source, layer.inject(live))

if __name__ == '__main__':
    deployment.helpers.WORKERS = ['lifeos']
    deployment.transform = transform
    try:
        deployment.main(label='SITE_WRAPPED_109_DEPLOYED_AND_VERIFIED')
    except Exception as error:
        print('::error title=Deploy lifeos::' + type(error).__name__ + ': ' + str(error)[:300])
        raise SystemExit(1)
