"""Reuse the financial history in the web data check and align spending reports."""
import hashlib
import json
from pathlib import Path
import runpy
import sys

scripts = Path(__file__).resolve().parent
base = '7a7eee14f093752725b3be667df19b2a654e4bfdf155468783ce4044b60b4bbd'


def asset(name):
    return (scripts.parent / 'web' / name).read_text(encoding='utf8')


def transform(source):
    if hashlib.sha256(source.encode()).hexdigest() != base:
        raise ValueError('Unexpected web module')
    head, page, tail = runpy.run_path(str(scripts/'diary-web110.py'))['embedded'](source)
    skin = page.index('<template id="wrapped-skin">')
    scripts_start = page.index('<script id="lifeos-wrapped109-js">',skin)
    scripts_end = page.index('</script>',scripts_start)
    js = asset('wrapped.js').replace('/* PLAYER */', asset('wrapped-player.js'))
    page = (page[:skin] + '<template id="wrapped-skin">' + asset('wrapped-player.css') +
            '</template><script id="lifeos-wrapped109-js">' + js + page[scripts_end:])
    start = page.index('async function dc97Run()')
    prior = page.index('    const prevData =',start)
    end = page.index('    const payDay =',prior)
    check = page[start:prior].replace('workerRequest("getFinanceData", [y, m]).catch(() => null)', 'workerRequest("getFinanceData", [y, m, "salaryDays"])')
    page = page[:start] + check + """    const payDays = finance.salaryDays || [];
""" + page[end:]
    predicate = 't.amount < 0 && t.type !== "Entrata"'
    if page.count(predicate)!=3:
        raise ValueError('Unexpected spending filters')
    page = page.replace(predicate, 't.type === "Spesa" && t.amount < 0')
    page = page.replace('    const an93 = { monthly:', '    window.addEventListener("lifeos-data-changed",()=>{an93.byMonth=null;an93.loadingKey="";});\n    const an93 = { monthly:')
    page = page.replace('      an93.byMonth = result;', '      if(an93.loadingKey!==key)return;\n      an93.byMonth = result;')
    page = page.replace('      async function stLoadHealth(p) {', '      window.addEventListener("lifeos-data-changed",()=>{st.mcache={shifts:{},spend:{},months:new Set()};st.loadingKey=null;st.data=null;});\n      async function stLoadHealth(p) {')
    old = 'per = (fn) => wk.keys.map((k) => fn(days.filter((x) => wk.of(x) === k)));'
    if page.count(old)!=1:
        raise ValueError('Unexpected weekly stats')
    page = page.replace(old, """groups = new Map(wk.keys.map(k=>[k,[]]));
        for(const day of days)if(day>=wk.keys[0])groups.get(wk.of(day))?.push(day);
        const per = fn => Array.from(groups.values(),fn);""")
    page = page.replace("if (st.loadingKey !== key) return;", "if (st.loadingKey !== key || st.mcache !== c) return;")
    source = head + json.dumps(page) + tail
    for old,new in [
        ('async function loadFinance(env, year, monthNumber, lightweight = false, scratch) {',
         'async function loadFinance(env, year, monthNumber, lightweight = false, scratch, includeSalaryDays = false) {'),
        ('loadFinance(env, args[0], args[1], false, financeReads110.get(request))',
         'loadFinance(env, args[0], args[1], false, financeReads110.get(request), args[2]==="salaryDays")'),
        ('  result.forecastHistory = forecastCashHistory(m.results, plan, nowDay());',
         '  if(includeSalaryDays)result.salaryDays=salaryDays(m.results,year,monthNumber);\n  result.forecastHistory = forecastCashHistory(m.results, plan, nowDay());'),
        ("m.amount<0 AND m.movement_type IS NOT 'Entrata'", "m.amount<0 AND m.movement_type='Spesa'")
    ]:
        if source.count(old)!=1:
            raise ValueError(old,source.count(old))
        source=source.replace(old,new)
    return source+'\n'+asset('report-payday.js')


if __name__ == '__main__':
    if sys.argv[1:] not in (['--audit'], ['--publish']):
        sys.stdout.buffer.write(transform(Path(sys.argv[1]).read_bytes().decode()).encode())
    else:
        common = runpy.run_path(str(scripts/'deploy-expense-split109.py'))
        deploy = common['load']('wrapped_deploy', 'deploy-unified-activities.py')
        deploy.helpers.WORKERS = ['lifeos']
        deploy.active_module = common['page_module']
        deploy.transform = transform
        if sys.argv[1:] == ['--audit']:
            import os
            os.environ['LIFEOS_BACKEND_AUDIT_ONLY'] = '1'
        deploy.main(label='WEB_REPORTS_VERIFIED', verification_delay=5)
