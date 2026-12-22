"""Week reader migration and explicit unavailable/retry state in both summaries."""
def patch(page):
    def change(old,new,count=1):
        nonlocal page
        if page.count(old)!=count:raise ValueError('Week reader anchor: '+old[:60])
        page=page.replace(old,new)
    start='async function fdLoadWeek(from) {';end='/** Point at a share of the arc length'
    if page.count(start)!=1 or page.count(end)!=1:raise ValueError('Week reader implementation anchor')
    left=page.index(start);right=page.index(end,left)
    page=page[:left]+'''const fdWeekReader=LifeCore.createWeekReader();
function fdWeekSelected(){return fdMonday(fd.day || fdRomeDay());}
function fdInvalidateWeek(){fdWeekReader.invalidate(fd);}
function fdLoadWeek(from){
  return fdWeekReader.read(fd,from,fdShift(from,6),workerRequest,fdWeekSelected,fdRomeDay,
    ()=>{if(state.view === "nutrition")renderNutrition();});
}
function fdWeekNotice(from){
  if(fd.week?.from!==from)return '<p class="n98-hint" role="status">Caricamento del riepilogo…</p>';
  if(fd.week.error)return '<p class="n98-hint" role="alert">Riepilogo della settimana non disponibile. <button type="button" class="ghost" data-fd-week-retry>Riprova</button></p>';
  return '';
}
document.addEventListener('click',e=>{
  if(!e.target.closest?.('[data-fd-week-retry]'))return;
  fdInvalidateWeek();renderNutrition();
});
'''+page[right:]
    change('if ((!fd.week || fd.week.from !== from) && fd.weekLoading !== from) fdLoadWeek(from);','if (fd.week?.from !== from) fdLoadWeek(from);',2)
    change('fd.week = null;','fdInvalidateWeek();',4)
    change('LifeCore.requireDiaryAcknowledgement(r, "saved");\n    fd.entries = null; closeDialog(); fdLoad();','LifeCore.requireDiaryAcknowledgement(r, "saved");\n    fdInvalidateWeek(); fd.entries = null; closeDialog(); fdLoad();')
    change('LifeCore.requireDiaryAcknowledgement(result, "deleted");\n      fd.entries = null; closeDialog(); fdLoad();','LifeCore.requireDiaryAcknowledgement(result, "deleted");\n      fdInvalidateWeek(); fd.entries = null; closeDialog(); fdLoad();')
    change('err.textContent = String(e.message || e); fd.entries = null; fdLoad();','err.textContent = String(e.message || e); fdInvalidateWeek(); fd.entries = null; fdLoad();')
    change('err.textContent = String(x.message || x); fd.entries = null; fdLoad();','err.textContent = String(x.message || x); fdInvalidateWeek(); fd.entries = null; fdLoad();')
    change('  fd.entries = null;\n  return fdLoad();\n}\nconst n98Qty', '  fdInvalidateWeek(); fd.entries = null;\n  return fdLoad();\n}\nconst n98Qty')
    change('    <div class="fw-week">${days}</div>', '    <div class="fw-week">${days}</div>${fdWeekNotice(from)}')
    change('background:${future ? "transparent" : FD_BAND_COLOR[band]}','background:${future || !Object.hasOwn(totals,d) ? "transparent" : FD_BAND_COLOR[band]}')
    change('const logged = vals.filter((v) => v > 0), avg', 'const weekNotice=fdWeekNotice(from);\n  const logged = vals.filter((v) => v > 0), avg')
    change('+ `<div class="n98-week">${vals.map((v, i)', '+ (weekNotice || `<div class="n98-week">${vals.map((v, i)')
    change('${g?.kcal ? `<b class="n98-goal" style="bottom:calc(${g.kcal / max * 100}% * .78 + 18px)"></b>` : ""}</div>`, "Settimana"));','${g?.kcal ? `<b class="n98-goal" style="bottom:calc(${g.kcal / max * 100}% * .78 + 18px)"></b>` : ""}</div>`), "Settimana"));')
    change('}: ${fdNum(v)} kcal"><i></i><span>${"LMMGVSD"[i]}','}: ${Object.hasOwn(totals,d) ? fdNum(v)+" kcal" : "Non registrato"}"><i></i><span>${"LMMGVSD"[i]}')
    change('aria-label="${esc(label)}: ${fdNum(v)} kcal">','aria-label="${esc(label)}: ${Object.hasOwn(totals,d) ? fdNum(v)+" kcal" : "Non registrato"}">')
    change('<b class="nu-v">${v > 0 ? fdNum(v) : "–"}</b>','<b class="nu-v">${Object.hasOwn(totals,d) ? fdNum(v) : "–"}</b>')
    return page
