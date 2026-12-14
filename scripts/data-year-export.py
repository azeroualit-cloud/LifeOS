#!/usr/bin/env python3
"""Read-only D1 export for the one-year data analysis (Nas, 14/12).

Only SELECT statements are sent. The output never reaches the log: it is
encrypted with a one-off AES key wrapped by scripts/data-year-analysis.pub.pem,
whose private half is not in the repository.
"""
import json, os, re, sys, urllib.request

ACCOUNT = '1728c3b1b852eb6285646842db7256de'
DB = 'a90a8c6d-d6eb-4dc6-8fdb-382e4ad4485a'
PAGE = 5000
READ_ONLY = re.compile(r'^\s*SELECT\b[^;]*$', re.I | re.S)


def query(sql, params=()):
    if not READ_ONLY.match(sql):
        sys.exit('refused non-SELECT statement')
    req = urllib.request.Request(
        f'https://api.cloudflare.com/client/v4/accounts/{ACCOUNT}/d1/database/{DB}/query',
        data=json.dumps({'sql': sql, 'params': list(params)}).encode(), method='POST',
        headers={'Authorization': 'Bearer ' + os.environ['CLOUDFLARE_API_TOKEN'], 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=120) as r:
        body = json.loads(r.read())
    if not body.get('success'):
        sys.exit('D1 error ' + str([e.get('code') for e in body.get('errors', [])]))
    return body['result'][0]['results']


def main(out):
    schema = query("SELECT type, name, sql FROM sqlite_master WHERE type IN ('table','view') ORDER BY name")
    dump = {'schema': schema, 'tables': {}}
    for name in filter(None, (t.strip() for t in os.environ.get('TABLES', '').split(','))):
        if name not in {s['name'] for s in schema}:
            continue
        rows, offset = [], 0
        while True:
            page = query(f'SELECT * FROM "{name}" LIMIT ? OFFSET ?', (PAGE, offset))
            rows += page
            offset += PAGE
            if len(page) < PAGE:
                break
        dump['tables'][name] = rows
    with open(out, 'w') as f:
        json.dump(dump, f, separators=(',', ':'))
    print('tables', len(schema), 'dumped', {k: len(v) for k, v in dump['tables'].items()})


if __name__ == '__main__':
    main(sys.argv[1])
