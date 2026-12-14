"""Sito `lifeos`: Admin con «Esporta tutto (ZIP)» (EXPORT-ALL-109). Solo la pagina cambia, il Worker resta com'è.
Parte dal modulo online e ci applica solo le modifiche dell'esportazione (4 punti di inserimento verificati), così non sovrascrive altro pubblicato nel frattempo.
Se l'upload non si verifica il vecchio modulo viene rimesso (helper comune). Non stampa codice né credenziali."""
from pathlib import Path
import importlib.util, os, sys

def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module

site93 = load('deploy-site-93.py')
health = load('deploy-site-health-108.py')
deployment = site93.deployment

A_HELP = 'async function exportTable(table, onPage) {'
A_BTN = '<button data-adm="csv" ${adm.busy ? "disabled" : ""}>Movimenti (CSV)</button>'
A_BRANCH = '          } else {\n            const names = (adm.status ||'
A_DL = 'const url = URL.createObjectURL(new Blob([text], { type }));'

def between(text, start, end):
    a = text.index(start); b = text.index(end, a)
    return text[a:b]

def transform(source):
    """Applica SOLO le modifiche dell'esportazione alla pagina ONLINE (non la sostituisce): qualunque altra cosa sia stata pubblicata resta."""
    mine = Path('web/app.html').read_text(encoding='utf-8')
    if 'data-adm="zip"' not in mine: raise RuntimeError('web/app.html senza esportazione ZIP; nessuna scrittura.')
    live = health.live_html(source)
    if 'data-adm="zip"' in live: raise RuntimeError('L\'esportazione ZIP è già online; nessuna scrittura.')
    helpers = '      ' + between(mine, '/* EXPORT-ALL-109', '      ' + A_HELP).strip() + '\n      '
    button = between(mine, '<button data-adm="zip"', A_BTN)
    branch = between(mine, '          } else if (kind === "zip") {', A_BRANCH)
    out = live
    for anchor, new in [(A_HELP, helpers + A_HELP), (A_BTN, button + A_BTN), (A_BRANCH, branch + A_BRANCH),
                        (A_DL, 'const url = URL.createObjectURL(text instanceof Blob ? text : new Blob([text], { type }));')]:
        if out.count(anchor) != 1: raise RuntimeError('Punto di inserimento non riconosciuto (%s…); nessuna scrittura.' % anchor[:40])
        out = out.replace(anchor, new, 1)
    return site93.replace_app_html(source, out)

if __name__ == '__main__':
    deployment.helpers.WORKERS = ['lifeos']
    deployment.transform = transform
    try:
        deployment.main(label='SITE_EXPORT_109_DEPLOYED_AND_VERIFIED')
    except Exception as error:
        print('::error title=Deploy lifeos::' + type(error).__name__ + ': ' + str(error)[:300])
        raise SystemExit(1)
