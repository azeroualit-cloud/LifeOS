"""Re-use movements only inside one authenticated Finance read. No persisted cache."""
import hashlib
from pathlib import Path
import sys

BASE = 'b09c2d8204746ed7f57a9547002e673a81178c7a8e5dfaf6e6bb08f9c968804f'
HELPER = """
const financeReads110 = new WeakMap();
function legacyRows110(rows, policies) {
  const treatments = new Map(policies.map(p => [Number(p.movement_source_row), p.treatment]));
  return rows.filter(r => r.movement_type === "Spesa" && Number(r.amount) < 0)
    .map(r => ({...r, treatment: treatments.get(Number(r.source_row)) ?? null}))
    .sort((a,b) => a.actual_date < b.actual_date ? -1 : a.actual_date > b.actual_date ? 1 : a.source_row - b.source_row);
}
"""

def transform(source):
    if hashlib.sha256(source.encode()).hexdigest() != BASE:
        raise ValueError("Unexpected site version")
    def replace(old, new):
        nonlocal source
        if source.count(old) != 1:
            raise ValueError(old)
        source = source.replace(old, new)
    replace('async function loadFinance(env, year, monthNumber, lightweight = false) {',
            HELPER + 'async function loadFinance(env, year, monthNumber, lightweight = false, scratch) {')
    for flag in ['', ', true']:
        replace(f'response(await loadFinance(env, args[0], args[1]{flag}))',
                f'response(await loadFinance(env, args[0], args[1]{flag or ", false"}, financeReads110.get(request)))')
    replace('const auth = readMethods.has(method) ? await base.fetch(request, env, ctx)',
            '''const scratch110 = {};
      if (readMethods.has(method) && nativeV2) financeReads110.set(request, scratch110);
      const auth = readMethods.has(method) ? await base.fetch(request, env, ctx)''')
    replace('return base.fetch(new Request(new URL("/api/" + name, url), { method: "POST", headers, body: JSON.stringify(values) }), env, ctx);',
            '''const child110 = new Request(new URL("/api/" + name, url), { method: "POST", headers, body: JSON.stringify(values) });
        if (nativeV2 && name === "getFinanceOverview" && readMethods.has(method)) financeReads110.set(child110, scratch110);
        return base.fetch(child110, env, ctx);''')
    replace('  try { plan.salaryMode =', '''  if (scratch) scratch.rows = legacyRows110(m.results, plan.budgetPolicies);
  try { plan.salaryMode =''')
    replace('async function readLegacyContext(db, overview) {',
            'async function readLegacyContext(db, overview, rows110) {')
    replace('    db.prepare("SELECT m.*,p.treatment FROM movements m LEFT JOIN movement_budget_policies p ON p.movement_source_row=m.source_row WHERE m.movement_type=',
            '    rows110 ? {results: rows110} : db.prepare("SELECT m.*,p.treatment FROM movements m LEFT JOIN movement_budget_policies p ON p.movement_source_row=m.source_row WHERE m.movement_type=')
    replace('await readLegacyContext(env.DB, currentBase);',
            'await readLegacyContext(env.DB, currentBase, scratch110.rows);')
    return source

if __name__ == '__main__':
    sys.stdout.buffer.write(transform(Path(sys.argv[1]).read_bytes().decode()).encode())
