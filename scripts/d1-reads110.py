"""Re-use movements only inside one authenticated Finance read. Reference cache for tracked areas only."""
import hashlib, os
import json
import runpy
from pathlib import Path
import sys

BASE = 'b09c2d8204746ed7f57a9547002e673a81178c7a8e5dfaf6e6bb08f9c968804f'
HELPER = r"""
async function reportSpending110(env, first, last) {
  const valid = value => typeof value === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(value);
  const ordinal = m => Number(m.slice(0,4))*12 + Number(m.slice(5));
  if (!valid(first) || !valid(last) || first > last || ordinal(last)-ordinal(first) >= 60) throw Error("Periodo non valido.");
  await ensureFinanceCategories(env);
  const end = new Date(Date.UTC(+last.slice(0,4), +last.slice(5), 1)).toISOString().slice(0,10);
  const {results} = await env.DB.prepare(`SELECT m.actual_date AS date,m.amount,m.movement_type AS type,
    COALESCE(NULLIF(c.detail_category,''),NULLIF(m.category,''),'Da classificare') AS displayCategory
    FROM movements m LEFT JOIN movement_financial_categories c ON c.movement_source_row=m.source_row
    WHERE m.status='Eseguito' AND m.amount<0 AND m.movement_type IS NOT 'Entrata'
    AND m.description IS NOT NULL AND m.description<>'' AND m.actual_date>=? AND m.actual_date<?
    ORDER BY m.source_row`).bind(first+"-01",end).all();
  return {transactions:results};
}
const financeReads110 = new WeakMap();
function legacyRows110(rows, policies) {
  const treatments = new Map(policies.map(p => [Number(p.movement_source_row), p.treatment]));
  return rows.filter(r => r.movement_type === "Spesa" && Number(r.amount) < 0)
    .map(r => ({...r, treatment: treatments.get(Number(r.source_row)) ?? null}))
    .sort((a,b) => a.actual_date < b.actual_date ? -1 : a.actual_date > b.actual_date ? 1 : a.source_row - b.source_row);
}
"""

CLIENT = """
async function reportMonths110(months) {
  const ordered = [...new Set(months)].sort();
  if (!ordered.length) return {};
  if (globalThis.lifeOSLocalMode?.mode !== "server" || navigator.onLine === false) {
    const pairs = await Promise.all(ordered.map(async m => [m, await workerRequest("getFinanceData", [+m.slice(0,4), +m.slice(5)]).catch(() => null)]));
    return Object.fromEntries(pairs);
  }
  const rows = await workerRequest("getReportSpending110",[ordered[0], ordered[ordered.length-1]]);
  const result = Object.fromEntries(ordered.map(m => [m,{transactions:[]}]));
  for (const t of rows.transactions) result[t.date.slice(0,7)]?.transactions.push(t);
  return result;
}
"""

def report_page(page):
    code = (Path(__file__).resolve().parents[1] / "web/revisions110.js").read_text(encoding="utf8")
    edits = [
        ("  const cacheKey=(method,args)=>",code+"\n  const cacheKey=(method,args)=>"),
        ("const result=await transport(method,args);","const result=await cache110.read(method,args,fresh || device.pending.length>0);"),
        ("const result=await transport('saveTransaction',[write.payload]);","cache110.invalidate(); const result=await transport('saveTransaction',[write.payload]);"),
        ('async function stLoad() {', CLIENT + '\nasync function stLoad() {'),
        ('await Promise.all(months.map(async (month) => {\n          if (c.months.has(month)',
         '''const spend110 = await reportMonths110(months.filter(m => !c.months.has(m) || m === todayIso().slice(0,7))).catch(() => ({}));
        await Promise.all(months.map(async (month) => {
          if (c.months.has(month)'''),
        ('const data = await workerRequest("getFinanceData", [Number(month.slice(0, 4)), Number(month.slice(5, 7))]);\n            for (const k of Object.keys(c.spend))',
         'const data = spend110[month]; if (!data) throw Error("Dati non disponibili");\n            for (const k of Object.keys(c.spend))'),
        ('for (const month of an93Months(an93.start, todayIso().slice(0, 7))) {',
         '''const months110 = an93Months(an93.start, todayIso().slice(0, 7));
      const spend110 = await reportMonths110(months110.filter(m => m !== d.key)).catch(() => ({}));
      for (const month of months110) {'''),
        ('month === d.key ? d : await workerRequest("getFinanceData", [Number(month.slice(0, 4)), Number(month.slice(5, 7))])', 'month === d.key ? d : spend110[month]'),
        ('Promise.all(months.map((m) => ask("getFinanceData", [+m.slice(0, 4), +m.slice(5, 7)])))',
         'reportMonths110(months).then(Object.values).catch(() => [])')
    ]
    for old, new in edits:
        if page.count(old) != 1:
            raise ValueError(old)
        page = page.replace(old, new)
    return page

NATIVE_BASE = "76dafdbee018c962d9b43fddad51e27eebd02b183fcc02e3330ff9300436900c"

def transform(source, native=False):
    if hashlib.sha256(source.encode()).hexdigest() != (NATIVE_BASE if native else BASE):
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
    anchor = '  const condo = utilityConfig?.condo;' if native else '  try { plan.salaryMode ='
    replace(anchor, '  if (scratch) scratch.rows = legacyRows110(m.results, plan.budgetPolicies);\n' + anchor)
    replace('async function readLegacyContext(db, overview) {',
            'async function readLegacyContext(db, overview, rows110) {')
    replace('    db.prepare("SELECT m.*,p.treatment FROM movements m LEFT JOIN movement_budget_policies p ON p.movement_source_row=m.source_row WHERE m.movement_type=',
            '    rows110 ? {results: rows110} : db.prepare("SELECT m.*,p.treatment FROM movements m LEFT JOIN movement_budget_policies p ON p.movement_source_row=m.source_row WHERE m.movement_type=')
    replace('await readLegacyContext(env.DB, currentBase);',
            'await readLegacyContext(env.DB, currentBase, scratch110.rows);')
    newline = "\n" if native else "\r\n"
    replace('if (method === "getFinanceData")' + newline + '        return response(await loadFinance',
            '''if (method === "getReportSpending110") return response(await reportSpending110(env, args[0], args[1]));
      if (method === "getFinanceData")
        return response(await loadFinance''')
    anchor = 'if (method === "getReportSpending110")'
    replace(anchor, Path(__file__).with_name('revision-read110.js').read_text(encoding='utf8') + '\n      ' + anchor)
    if native:
        replace(anchor, Path(__file__).with_name('movement-identity110.js').read_text(encoding='utf8') + '\n      ' + anchor)
        replace("return json(augmentFinance(raw, view, currentView, currentBase), 200,", "return json({...augmentFinance(raw, view, currentView, currentBase),reports110:true}, 200,")
        return source
    embedded = runpy.run_path(str(Path(__file__).with_name('diary-web110.py')))['embedded']
    head, page, tail = embedded(source)
    return head + json.dumps(report_page(page)) + tail

if __name__ == '__main__' and sys.argv[1:] in (['--audit'],['--publish']):
    ROOT = Path(__file__).resolve().parents[1]
    common = runpy.run_path(str(ROOT / 'scripts/deploy-expense-split109.py'))
    deployment = common['load']('d1_deploy', 'deploy-unified-activities.py')
    deployment.helpers.WORKERS = ['lifeos']
    deployment.active_module = common['page_module']
    deployment.transform = transform
    os.environ.pop('LIFEOS_ALLOW_LATEST_UPLOAD', None)
    if sys.argv[1:] != ['--publish']:
        os.environ['LIFEOS_BACKEND_AUDIT_ONLY'] = '1'
    deployment.main(label='READS_110_SITE_VERIFIED')
elif __name__ == '__main__':
    sys.stdout.buffer.write(transform(Path(sys.argv[1]).read_bytes().decode()).encode())
