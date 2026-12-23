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
    # Build month cells once instead of serializing a disposable grid and
    # parsing it again in the calendar101 decorator.
    replace_block('        const [year, month] = life.month.split("-").map(Number),',
                  '        return `<div class="os-card"><div class="os-month-header">', """        const {cells,weeks,year,month,events,tasks,shift} =
          LifeCore.calendarGrid(life, osPrivate.doc?.entries, {
            holidays:osIslamicEvents, type:etType, people:etPeople, color:etColor,
            icons:ET_ICONS, icon:etIcon, date:osDate, shifts:osShift, abbr:osShiftAbbr,
            escape:value=>osSafe(String(value ?? ""))
          });
        document.body.style.setProperty("--calendar-rows", weeks);""")
    replace_block('  function items(day) {\n    const out = [];\n    for (const t of osIslamicEvents(day)',
                  '  // Aprire un evento dal calendario:', '')
    replace_block('function deskSummary({amount,done,total,events,tasks,day}) {',
                  '(()=>{\n  const ds=globalThis.lifeDesk;', """function deskSummary(values) {
  return LifeCore.summary(values);
}
""")
    # Keep the existing release gate and navigation independent of number changes.
    replace_block('  let previous = new Map(), frame = 0, releaseOpened = false;',
                  '    if (!releaseOpened && life.data', """  let frame = 0, releaseOpened = false;
  function refresh() {
    frame = 0;
    if (state.view !== "today") return;""")
    replace_block('.rp-odo-exact{position:absolute;', '.rp-draw svg{', '')
    page = page.replace('.rp-draw path,.rp-odo-track{', '.rp-draw path{')
    page = page.replace('    for(const node of today.querySelectorAll(".rp-odo-exact")) node.parentElement.textContent=node.textContent;', '')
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
    page=hook(WEB/'features/tasks/patch-drag.py')['patch'](page)
    page=hook(WEB/'features/calendar/patch-clocks.py')['patch'](page)
    replace_block('async function fdLoad() {','/* SITE-94: Fitia-like', '''const readDiaryDay = LifeCore.createDiaryReader();
function renderActiveDiary() {
  if (state.view === "nutrition") renderNutrition();
  else if (state.view === "today") renderLifeOS();
}
async function fdLoad() {
  if (!fd.day) fd.day = fdRomeDay();
  return readDiaryDay(fd, workerRequest, renderActiveDiary);
}''')
    for view in ('n98Oggi', 'n98Micro'):
        start='function '+view+'(list) {'
        if page.count(start)!=1:raise ValueError('Unexpected diary view '+view)
        page=page.replace(start,start+'''
  const notice = LifeCore.diaryNotice(fd, nbE);
  if (notice) return notice;''')
    replace_block('  if (fd.loading && fd.entries === null) cards.push(', '  const listCard =', '')
    replace_block('function fdLoadTargets() {','function fdGoals()', '''function fdLoadTargets() {
  return LifeCore.readTargets(fd, workerRequest, fdServerTargets !== undefined,
    targets => { fdServerTargets = targets; }, renderActiveDiary);
}''')
    replace_block("  const nut={day:'',entries:null,busy:false,at:0};", '  function homeNutritionCard(today){', '''  const nut={day:'',entries:null,loading:false,error:'',at:0};
  const readHomeDiary=LifeCore.createDiaryReader();
  const repaint=()=>{if(state.view==='today'&&life.data)document.getElementById('today').innerHTML=osToday();};
  function loadNutrition(day){
    if(typeof workerRequest!=='function')return;
    if(nut.day!==day){nut.day=day;nut.at=0;nut.entries=null;nut.error='';}
    else if(nut.loading||nut.error||Date.now()-nut.at<120000)return;
    void readHomeDiary(nut,workerRequest,()=>{nut.at=Date.now();repaint();});
  }
  document.addEventListener('click',e=>{
    if(!e.target.closest?.('[data-home-nutrition-retry]'))return;
    nut.error='';nut.at=0;repaint();
  });
''')
    if page.count('    loadNutrition(today);')!=1: raise ValueError('Dashboard nutrition request anchor')
    page=page.replace('    loadNutrition(today);', '    loadNutrition(today); fdLoadTargets();',1)
    original="    if(nut.entries===null||nut.day!==today)return "
    if page.count(original)!=1: raise ValueError('Dashboard nutrition loading anchor')
    page=page.replace(original, '''    if(nut.error)return `<section class="os-card d-nut">${head}<p class="os-empty" role="alert">Diario non disponibile.</p><button class="ghost" type="button" data-home-nutrition-retry>Riprova</button></section>`;
    if(nut.loading||nut.entries===null||nut.day!==today)return ''',1)
    more=(WEB/'ui/navigation/more.js').read_text(encoding='utf8')
    replace_block('<script id="lifeos-navphone100">', '</script>\n<style id="lifeos-finance100-css">', '<script id="lifeos-navphone100">\n'+more)
    replace_block('      const loTrendNameKey=', '      const loTrendContexts=new WeakMap();', '''      function loTrendModel(rows,key,current,configured) {
        return LifeCore.trendModel(rows,key,current,configured,finPrev);
      }''')
    old='Servono almeno due mesi precedenti con dati per segnalare variazioni.'
    if page.count(old)!=1: raise ValueError('Finance trend evidence anchor')
    page=page.replace(old,'Servono almeno due mesi precedenti consecutivi con dati per segnalare variazioni.')
    old='    root.innerHTML = page();\n    navDot();'
    if page.count(old)!=1: raise ValueError('Alert draft mount anchor')
    page=page.replace(old,'    root.innerHTML = page();\n    LifeCore.mountAlertDraft(root);\n    navDot();')
    # Replace the grid-only event glyph rule with the shared semantic style.
    start='/* Grid badges keep their category hue and glyph, not the solid circular fill.'
    if page.count(start)!=1: raise ValueError('Calendar personal badge anchor')
    left=page.index(start);right=page.index('</style>',left)
    page=page[:left]+(WEB/'features/calendar/personal-badge.css').read_text(encoding='utf8')+page[right:]
    page=hook(WEB/'features/bloom/patch-selection.py')['patch'](page)
    page=hook(WEB/'features/bloom/patch-editor-conflict.py')['patch'](page)
    page=hook(WEB/'features/finance/patch-info-observer.py')['patch'](page)
    # A modal can close between mutation notification and the next frame.
    old='''  const arm = (root = document) => {
    root.querySelectorAll(".modal:not([data-ux]),.nb-chips:not([data-ux]),.chart-scroll:not([data-ux])").forEach((el) => {'''
    new='''  const arm = (root = document) => {
    if (!root?.isConnected) return;
    const selector=".modal:not([data-ux]),.nb-chips:not([data-ux]),.chart-scroll:not([data-ux])";
    const candidates=[...(root.matches?.(selector)?[root]:[]), ...root.querySelectorAll(selector)];
    candidates.forEach((el) => {'''
    if page.count(old)!=1: raise ValueError('Modal observer arm anchor')
    page=page.replace(old,new)
    old='for (const n of m.addedNodes) if (n.nodeType === 1 && (n.classList?.contains("modal") || n.querySelector?.(".modal,.nb-chips,.chart-scroll"))) requestAnimationFrame(() => arm(n.parentNode));'
    new='for (const n of m.addedNodes) if (n.nodeType === 1 && (n.matches?.(".modal,.nb-chips,.chart-scroll") || n.querySelector?.(".modal,.nb-chips,.chart-scroll"))) requestAnimationFrame(() => arm(n));'
    if page.count(old)!=1: raise ValueError('Modal observer addition anchor')
    page=page.replace(old,new)
    # Keep the diary date controls together rather than wrapping each arrow.
    start='<button type="button" class="n98-round" data-fd-goto="${fdShift(d, -1)}"'
    end='aria-label="Giorno successivo">›</button>${d !== today ?'
    if page.count(start)!=1 or page.count(end)!=1: raise ValueError('Nutrition date navigator anchor')
    page=page.replace(start,'<div class="n98-date-nav" role="group" aria-label="Data del diario">'+start)
    page=page.replace(end,end.replace('</button>','</button></div>'))
    replace_block('function nbItemForm(i, full) {','async function nbSaveItem(form) {', '''function nbItemForm(i, full) {
  return LifeCore.bloomEditorForm(full,nb.bloom?.collections||[],nbE);
}''')
    old='return html.replace(\'<div class="form-actions">\', \'<div class="form-actions"><span class="b99-item-extra">\''
    if page.count(old)!=1: raise ValueError('Bloom secondary actions anchor')
    page=page.replace(old,'return html.replace(\'<div class="bloom-editor-secondary">\', \'<div class="bloom-editor-secondary"><span class="b99-item-extra">\'')
    old='return html.replace(/(<form[^>]*>)/, `$1<div class="wide lp-slot"'
    if page.count(old)!=1: raise ValueError('Bloom link preview anchor')
    page=page.replace(old,'return html.replace(\'<div class="bloom-editor-preview">\', `<div class="bloom-editor-preview"><div class="wide lp-slot"')
    old='const form = w.querySelector("form[data-nb-form=food]"); if (form) nbCalcHint(form);'
    if page.count(old)!=1: raise ValueError('Bloom editor initial focus anchor')
    page=page.replace(old,old+'''
  const itemForm=w.querySelector('form[data-nb-form=item]');
  if(itemForm){
    LifeCore.connectBloomMarkdown(itemForm);
    itemForm.addEventListener('invalid',e=>{const details=e.target.closest('details');if(details)details.open=true;},true);
    itemForm.elements[itemForm.elements.id.value?'body':'title'].focus({preventScroll:true});
  }''')
    css=(WEB/'features/bloom/editor.css').read_text(encoding='utf8')
    before,closing,after=page.rpartition('</body>')
    if not closing or not after.strip().startswith('</html>'): raise ValueError('Bloom editor styles anchor')
    hierarchy_css=(WEB/'features/nutrition/hierarchy.css').read_text(encoding='utf8')
    alert_css=(WEB/'features/alerts/draft-panel.css').read_text(encoding='utf8')
    page=before+'<style id="life-bloom-editor">'+css+'</style><style id="life-nutrition-expanded">'+hierarchy_css+'</style><style id="life-alert-draft">'+alert_css+'</style>'+closing+after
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
    replace_block('  function compute(entries, n) {', '  const tone = (p) => p >= 100', """  function compute(entries, n) {
    return LifeCore.nutrientPeriod(entries,n,keys(),goals(),{
      localDay:fdRomeDay, value:val, hasMicro
    });
  }
  const readPeriod = LifeCore.createPeriodReader();
  function load() {
    return readPeriod(mic,span(),workerRequest,()=>{
      if (state.view === "nutrition" && n98.view === "micro") renderNutrition();
    });
  }""")
    page = page.replace('gli alimenti senza dati micro contano zero;', 'la media usa i giorni con dati per il singolo nutriente.')
    page = page.replace('${r.below} su ${mic.res.logged} giorni sotto', '${r.below} su ${r.daysWithValues} sotto obiettivo')
    page = page.replace('media su ${res.logged} ${res.logged === 1 ? "giorno" : "giorni"} con diario su ${n}',
                        'Diario compilato in ${res.logged} ${res.logged === 1 ? "giorno" : "giorni"} su ${n}')
    page = page.replace('Gli alimenti senza dati contano zero: dove il dato manca, il valore reale è più alto di quello mostrato.',
                        'La media di ciascun nutriente include solo i giorni con dati disponibili.')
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
        page=hook(WEB/'features/nutrition/patch-mutations.py')['patch'](page)
        page=hook(WEB/'features/nutrition/patch-week.py')['patch'](page)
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
