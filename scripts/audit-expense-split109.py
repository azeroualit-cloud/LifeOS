"""Read-only financial integrity audit. Prints aggregate counts, never records or credentials.

Uses CLOUDFLARE_API_TOKEN. No writes, repairs, exports or deployment.
Legacy payments may attribute only part of a larger movement: verify their explicit link.
"""
import json
import os
import urllib.request
from collections import Counter

ACCOUNT = '1728c3b1b852eb6285646842db7256de'
DATABASE = 'a90a8c6d-d6eb-4dc6-8fdb-382e4ad4485a'


def audit(query):
    flags = Counter()
    rows = query("SELECT m.amount,p.recovery_json FROM movements m JOIN movement_budget_policies p ON p.movement_source_row=m.source_row WHERE p.treatment='recovery'")
    for row in rows:
        try:
            shares = json.loads(row['recovery_json'])
            amounts = [s['amount_cents'] for s in shares]
            months = [s['month'] for s in shares]
            if not shares or any(type(a) is not int or a < 0 for a in amounts):
                flags['invalid_recovery_shares'] += 1
                continue
            if sum(amounts) == 1 and len(shares) > 1:
                flags['one_cent_multimonth_review_required'] += 1
            if sum(amounts) > round(abs(row['amount']) * 100):
                flags['recovery_exceeds_expense'] += 1
            if len(set(months)) != len(months):
                flags['duplicate_recovery_month'] += 1
        except (ValueError, KeyError, TypeError):
            flags['invalid_recovery_policy'] += 1
    state = json.loads(query('SELECT document FROM finance_plans_v2_state WHERE id=1')[0]['document'])
    payments = [p for p in state['payments'].values() if p.get('status') == 'posted']
    ids = list({p.get('movementId') or p.get('existingMovementId') for p in payments} - {None})
    movements, links = {}, []
    if ids:
        placeholders = ','.join('?' for _ in ids)
        movements = {m['source_row']: m for m in query('SELECT source_row,amount,status,movement_type FROM movements WHERE source_row IN (' + placeholders + ')', ids)}
        links = query('SELECT cycle_id,movement_source_row,attributed_cents,role FROM extraordinary_movement_links WHERE movement_source_row IN (' + placeholders + ')', ids)
    partial = 0
    for p in payments:
        row = p.get('movementId') or p.get('existingMovementId')
        m = movements.get(row)
        if not m:
            flags['payment_missing_movement'] += 1
            continue
        if round(abs(m['amount']) * 100) != p['amountCents']:
            legacy = str(p.get('planId', '')).removeprefix('legacy-extra-')
            attributed = sum(l['attributed_cents'] for l in links if l['movement_source_row'] == row and l['role'] == 'payment' and str(l['cycle_id']) == legacy)
            if p.get('legacy') and attributed == p['amountCents'] and 0 < attributed <= round(abs(m['amount']) * 100):
                partial += 1
            else:
                flags['payment_amount_mismatch'] += 1
        if m['movement_type'] != 'Spesa' or m['status'] != 'Eseguito':
            flags['payment_movement_state_mismatch'] += 1
    recoveries = [p for p in state['plans'].values() if p.get('kind') == 'recovery']
    for p in recoveries:
        if type(p.get('amountCents')) is not int or p['amountCents'] <= 0:
            flags['invalid_legacy_recovery_amount'] += 1
    return {'recovery_policies': len(rows), 'plans': len(state['plans']),
            'legacy_recovery_plans': len(recoveries), 'posted_plan_payments': len(payments),
            'verified_legacy_partial_payments': partial,
            'routing_requests': len(state.get('expenseRoutingCommands', {})), 'flags': dict(flags)}


def main():
    token = os.environ.get('CLOUDFLARE_API_TOKEN', '').strip()
    if not token:
        raise RuntimeError('Cloudflare credential unavailable.')

    def query(sql, params=None):
        request = urllib.request.Request(
            'https://api.cloudflare.com/client/v4/accounts/' + ACCOUNT + '/d1/database/' + DATABASE + '/query',
            data=json.dumps({'sql': sql, 'params': params or []}).encode(),
            headers={'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'})
        with urllib.request.urlopen(request, timeout=60) as response:
            result = json.loads(response.read())
        if not result.get('success') or not result['result'][0].get('success'):
            raise RuntimeError('Read-only audit query failed.')
        return result['result'][0]['results']

    result = audit(query)
    print(json.dumps(result, sort_keys=True))
    return int(bool(result['flags']))


if __name__ == '__main__':
    raise SystemExit(main())
