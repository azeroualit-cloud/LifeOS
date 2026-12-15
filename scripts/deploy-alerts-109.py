"""Sito `lifeos`: avvisi tutti uguali (ALERTS-UNIFIED-2026-12-14). Parte dal modulo ONLINE e non sostituisce la pagina:
  1. nella pagina online (APP_HTML) inserisce o aggiorna SOLO lo strato web/alerts109 prima di </body>, così il lavoro degli
     altri thread già pubblicato resta com'è;
  2. nel Worker aggiunge (o aggiorna) il motore avvisi nuovo chiuso in un blocco LO_ALERTS109 (nessun nome in comune con il
     codice online) e fa chiamare quello al Cron orario al posto di runServerAlerts.
Binding, segreti, Cron e Cloudflare Access restano; se l'upload non si verifica il vecchio modulo viene rimesso (helper comune).
Con LIFEOS_BACKEND_AUDIT_ONLY=1 prepara e controlla tutto senza scrivere. Non stampa codice né credenziali."""
from pathlib import Path
import importlib.util, re

def load(name, path=None):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), path or Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module

site93 = load('deploy-site-93.py')
site108 = load('deploy-site-health-108.py')
inject = load('inject-alerts109.py', Path(__file__).resolve().parent.parent / 'web' / 'inject-alerts109.py').inject
deployment = site93.deployment
START, END = '/* LO_ALERTS109 start */', '/* LO_ALERTS109 end */'
CALL_OLD, CALL_NEW = 'runServerAlerts(env)', 'LO_ALERTS109.runServerAlerts(env)'

def engine():
    src = Path('web/server-alerts-api.js').read_text(encoding='utf-8')
    if 'function saMigrate(' not in src or 'async function runServerAlerts(' not in src: raise RuntimeError('Motore avvisi non riconosciuto; nessuna scrittura.')
    return f'\n{START}\nconst LO_ALERTS109 = (() => {{\n{src}\nreturn {{ runServerAlerts, saMigrate }};\n}})();\n{END}\n'

def transform(source):
    html = site108.live_html(source)
    if '</body>' not in html: raise RuntimeError('Pagina online senza </body>; nessuna scrittura.')
    source = site93.replace_app_html(source, inject(html))
    if START in source:
        a, b = source.index(START), source.index(END) + len(END)
        source = source[:a].rstrip('\n') + engine().rstrip('\n') + source[b:]
    else:
        calls = [m.start() for m in re.finditer(re.escape(CALL_OLD), source)]
        if len(calls) != 1: raise RuntimeError('Chiamata del Cron agli avvisi non riconosciuta (%d); nessuna scrittura.' % len(calls))
        source = source.replace(CALL_OLD, CALL_NEW, 1).rstrip('\n') + '\n' + engine()
    if source.count(CALL_NEW) != 1: raise RuntimeError('Cron non collegato al motore nuovo; nessuna scrittura.')
    return source

if __name__ == '__main__':
    deployment.helpers.WORKERS = ['lifeos']
    deployment.transform = transform
    try:
        deployment.main(label='ALERTS_109_DEPLOYED_AND_VERIFIED')
    except Exception as error:
        print('::error title=Deploy avvisi::' + type(error).__name__ + ': ' + str(error)[:300])
        raise SystemExit(1)
