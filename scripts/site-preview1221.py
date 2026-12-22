"""Compose migrated modules into the existing site. No network or publishing."""
from pathlib import Path
import runpy
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / 'web'

def hook(file):
    return runpy.run_path(str(file))

def migrate(page):
    def replace_block(start, end, body):
        nonlocal page
        if page.count(start) != 1:
            raise ValueError('Unknown or ambiguous block: '+start)
        a=page.index(start)
        b=page.index(end,a)
        page=page[:a]+body+'\n'+page[b:]

    bundle=subprocess.check_output(['node','bundle.mjs'],cwd=WEB).decode('utf8')
    page=page.replace('<head>', '<head><script id="life-core">'+bundle+'</script>',1)
    replace_block('      async function workerRequest(method, args, deskTag=null, deskFields={}) {',
                  '      window.google =', '''      async function workerRequest(method, args, deskTag=null, deskFields={}) {
        return LifeCore.request(method,args,deskTag,deskFields,lifeOSContract);
      }''')
    replace_block('      const state = {','      const euroFormatter','      const state = LifeCore.createState(now);')
    replace_block('      function setView(view) {','      /** Render finanziario', '''      function setView(view) {
        LifeCore.navigate(view,state,life,{
          page:osPageActions, load, render, life:renderLifeOS, homeFinance:osLoadHomeFinance,
          section(name) {
            const views={admin:renderAdmin,alerts:renderAlerts,guide:renderGuide,
              stats:renderStats,nutrition:renderNutrition,bloom:renderBloom};
            views[name]?.();
          }
        });
      }
''')
    page=hook(WEB/'features/tasks/patch.py')['patch'](page)
    replace_block('async function fdLoad() {','/* SITE-94: Fitia-like', '''const readDiaryDay = LifeCore.createDiaryReader();
function renderActiveDiary() {
  if (state.view === "nutrition") renderNutrition();
}
async function fdLoad() {
  if (!fd.day) fd.day = fdRomeDay();
  return readDiaryDay(fd, workerRequest, renderActiveDiary);
}''')
    replace_block('function fdLoadTargets() {','function fdGoals()', '''function fdLoadTargets() {
  return LifeCore.readTargets(fd, workerRequest, fdServerTargets !== undefined,
    targets => { fdServerTargets = targets; }, renderActiveDiary);
}''')
    replace_block('function fdScaleMicros(app, factor) {','function fdMicroValue(e, k) {',
                  'function fdScaleMicros(app, factor) {\n  LifeCore.scaleMicros(app, factor);\n}')
    replace_block('function fdMicroValue(e, k) {','const FD_MICRO_LIMIT =', '''function fdMicroValue(e, k) {
  return LifeCore.nutrientValue(e,k);
}
const FD_MICRO_REF = LifeCore.dailyReferences;''')
    for goals, fallback in [('goals',0),('goals',1),('g',0)]:
        replace = f'Number({goals}[k]) || FD_MICRO_REF[k] || {fallback}'
        if page.count(replace) != 1:
            raise ValueError('Unknown nutrient goal: '+replace)
        page = page.replace(replace,f'LifeCore.dailyGoal(k, {goals}[k], {fallback})')
    page = page.replace('Number(hub?.goals?.doc?.micro?.[id] ?? fd.microGoals?.[id]) || FD_MICRO_REF[id] || null',
                        'LifeCore.dailyGoal(id, hub?.goals?.doc?.micro?.[id] ?? fd.microGoals?.[id])')
    replace_block('async function n98SaveEntry(f, qty, unit, time) {','async function n98Add()', '''async function n98SaveEntry(f, qty, unit, time) {
  const amount = n98Amount(f, qty, unit);
  const at = fdRomeIso(fd.day || fdRomeDay(), time);
  const entry = LifeCore.createDiaryRow(f, qty, unit, at, amount, fdAppEntry(f, amount.base, amount, {}));
  const result = await workerRequest("saveFoodDiaryEntry", [entry]);
  return { ...result, id: entry.id };
}''')
    replace_block('async function n98Rescale(e, qty) {','const n98Qty =', '''async function n98Rescale(e, qty) {
  n98.editQty = null;
  try {
    const entry = LifeCore.rescaleRow(e,qty);
    if (!entry) return renderNutrition();
    const res = await workerRequest("saveFoodDiaryEntry", [entry]);
    if (!res.saved) n98.msg = "La voce è cambiata su un altro dispositivo: ricarico.";
  } catch (x) { n98.msg = String(x.message || x); }
  fd.entries = null;
  return fdLoad();
}''')
    for amount,ref in [('total','ref'),('avg','ref'),('v','g'),('v','ref')]:
        page=page.replace(f'Math.round({amount} / {ref} * 100)', f'LifeCore.percentage({amount}, {ref})')
    return page

def patch_page(page):
    if 'id="life-design-1221"' in page:
        return page
    page=hook(ROOT/'scripts/diary-parity.py')['patch_page'](page)
    if 'function deskSummary(' in page:
        page=migrate(page)
        page=hook(WEB/'features/finance/patch.py')['patch'](page)
    page=hook(WEB/'ui/patch.py')['patch'](page)
    motion=hook(WEB/'patch-design-motion.py')
    page=motion['patch'](page)
    css=motion['assets']('css')
    js=(WEB/'features/nutrition/form.js').read_text(encoding='utf8')+'\n;\n'+motion['assets']('js')
    if page.count('</head>') != 1 or '</body>' not in page:
        raise ValueError('Unexpected page structure')
    before, _, after=page.rpartition('</body>')
    return before+f'<style id="life-design-1221">{css}</style><script id="life-design-js">{js}</script></body>'+after

if __name__ == '__main__':
    source, target=map(Path,sys.argv[1:])
    if source.resolve()==target.resolve():
        raise ValueError('Use a separate output')
    target.write_text(patch_page(source.read_text(encoding='utf8')),encoding='utf8')
