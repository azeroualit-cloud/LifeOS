"""Read aggregate Cloudflare D1 usage only. Never print query text or credentials."""
import datetime
import json
import os
import runpy
import sys
import urllib.request
from pathlib import Path

def daily(account, database, token, since):
    query = '''{viewer{accounts(filter:{accountTag:"%s"}){
      d1AnalyticsAdaptiveGroups(limit:7,filter:{databaseId:"%s",date_geq:"%s"}){
        dimensions{date} sum{readQueries rowsRead writeQueries rowsWritten}
      }
    }}}''' % (account, database, since.isoformat())
    request = urllib.request.Request('https://api.cloudflare.com/client/v4/graphql',
        data=json.dumps({'query':query}).encode(), headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'})
    with urllib.request.urlopen(request,timeout=30) as response:
        payload = json.load(response)
    if payload.get('errors'):
        raise RuntimeError('Metriche non disponibili')
    return sorted(payload['data']['viewer']['accounts'][0]['d1AnalyticsAdaptiveGroups'], key=lambda row: row['dimensions']['date'])

if __name__ == '__main__':
    config = runpy.run_path(str(Path(__file__).with_name('deploy-lifeos-61.py')))
    token = os.environ.get('CLOUDFLARE_API_TOKEN')
    if not token:
        import tomllib
        credentials = tomllib.loads((Path.home()/'.wrangler/config/default.toml').read_text())
        token = credentials.get('oauth_token') or credentials.get('api_token')
    if not token:
        sys.exit('Accedi a Cloudflare per leggere le metriche.')
    today = datetime.datetime.now(datetime.timezone.utc).date()
    print('Giorno UTC | Righe lette | Righe scritte | Query lettura | Query scrittura')
    for result in daily(config['ACCOUNT'],config['DATABASE'],token,today-datetime.timedelta(days=6)):
        totals = result['sum']
        print(result['dimensions']['date'],*(totals[k] for k in ('rowsRead','rowsWritten','readQueries','writeQueries')),sep=' | ')
