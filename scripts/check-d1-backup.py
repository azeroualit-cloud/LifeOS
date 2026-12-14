"""Controllo notturno del backup del database D1 `liquidita-4-prova`.
Il backup è D1 Time Travel (di Cloudflare): privato, continuo, ripristino a qualunque minuto degli ultimi 30 giorni, nessuna copia fuori
da Cloudflare (il repo GitHub è pubblico: niente dati qui). Questo script verifica ogni notte che Time Travel risponda e che il database
non sia vuoto o svuotato; se qualcosa non va esce con errore e GitHub avvisa con una mail (nessun messaggio quando va tutto bene).
Non stampa dati: solo nomi di tabella, conteggi e il bookmark (un puntatore temporale, inutile senza accesso all'account).
Ripristino (dal PC): npx wrangler d1 time-travel restore liquidita-4-prova --bookmark=<bookmark> (oppure --timestamp=<ISO>)."""
import json, os, sys, urllib.error, urllib.request

ACCOUNT = '1728c3b1b852eb6285646842db7256de'
DATABASE = 'a90a8c6d-d6eb-4dc6-8fdb-382e4ad4485a'
BASE = f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/d1/database/{DATABASE}'
# Tabelle che non devono mai essere vuote: se una lo è, qualcosa è stato cancellato.
MUST_HAVE_ROWS = ('movements',)

def call(path, body=None):
    token = os.environ['CLOUDFLARE_API_TOKEN'].strip()
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(BASE + path, data=data, method='POST' if data else 'GET',
                                     headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            payload = json.loads(response.read())
    except urllib.error.HTTPError as error:
        raise RuntimeError('%s %s: HTTP %d %s' % (request.get_method(), path, error.code, error.read()[:300].decode('utf-8', 'replace')))
    if not payload.get('success'):
        raise RuntimeError('Cloudflare ha risposto con errore: ' + str(payload.get('errors'))[:200])
    return payload['result']

def main():
    bookmark = call('/time_travel/bookmark').get('bookmark')
    if not bookmark: raise RuntimeError('Time Travel non ha restituito un bookmark.')
    names = [r['name'] for r in call('/query', {'sql': "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY name"})[0]['results']]
    counts = {}
    for i in range(0, len(names), 50):
        part = names[i:i + 50]
        sql = ' UNION ALL '.join('SELECT %d AS i, COUNT(*) AS n FROM "%s"' % (k, n.replace('"', '""')) for k, n in enumerate(part))
        for r in call('/query', {'sql': sql})[0]['results']: counts[part[int(r['i'])]] = int(r['n'])
    empty = [t for t in MUST_HAVE_ROWS if counts.get(t, 0) == 0]
    summary = f'Time Travel attivo. Tabelle: {len(counts)}, righe: {sum(counts.values())}. Bookmark: {bookmark}'
    print(summary)
    with open(os.environ.get('GITHUB_STEP_SUMMARY', os.devnull), 'a', encoding='utf-8') as f:
        f.write('### Backup D1 (Time Travel)\n' + summary + '\n\n' + '\n'.join(f'- {t}: {n}' for t, n in sorted(counts.items())) + '\n')
    if empty: raise RuntimeError('Tabelle vuote che non dovrebbero esserlo: ' + ', '.join(empty))

if __name__ == '__main__':
    try: main()
    except Exception as error:
        print('::error title=Backup D1::' + type(error).__name__ + ': ' + str(error)[:300]); sys.exit(1)
