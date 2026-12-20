"""Consolidate Finance category display around the existing monthly report."""
from pathlib import Path
import sys

STYLE = r"""
<style id="lifeos-expense-trends-style">
#overview .fo2>.lo-trend-card{grid-column:span 8;min-inline-size:0}
@container fin (max-width:1000px){#overview .fo2>.lo-trend-card{grid-column:1/-1}}
.lo-trend-card{
  --lo-trend-gap:var(--lo-space-m,var(--s3,.75rem));
  
  --lo-trend-fill:var(--acc,var(--accent,var(--ink)));
  display:grid;align-content:start;gap:var(--lo-trend-gap)
}
.lo-trend-card :is(h2,h3,p,figure){margin:0}
.lo-trend-card .finance-heading{margin:0}
.lo-trend-card small,.lo-trend-note{color:var(--ink-2,var(--ink));font-size:.875em}
.lo-trend-notices{list-style:none;padding:0;margin:0;display:grid;gap:var(--lo-space-xs,.35rem)}
.lo-trend-notice button{
  display:flex;align-items:center;justify-content:space-between;gap:var(--lo-trend-gap);width:100%;
  min-block-size:max(var(--tap,2.75rem),2.75rem);padding:.5em var(--lo-trend-gap);
  text-align:start;border:1px solid var(--line);border-radius:var(--r-md,.65rem);
  background:var(--surface-2);color:var(--ink)
}
.lo-trend-notice button[aria-pressed=true]{border-color:var(--lo-trend-fill)}
.lo-trend-notice button>span{display:grid;gap:.2em;min-inline-size:0}
.lo-trend-notice strong{overflow-wrap:anywhere}
.lo-trend-notice button>b{font-variant-numeric:tabular-nums;white-space:nowrap}
.lo-trend-filters{display:flex;flex-wrap:wrap;align-items:end;gap:var(--lo-trend-gap)}
.lo-trend-filters label{display:grid;gap:.35em;min-inline-size:0;max-inline-size:100%}
.lo-trend-filters select{
  inline-size:min(100%,24rem);max-inline-size:100%;min-block-size:max(var(--tap,2.75rem),2.75rem);
  font-size:1rem
}
.lo-trend-chart{display:grid;gap:var(--lo-trend-gap);min-inline-size:0}
.lo-trend-chart figcaption{font-size:.875em;color:var(--ink-2,var(--ink))}
.lo-trend-bars{
  display:grid;grid-template-columns:repeat(var(--lo-trend-n,6),minmax(0,1fr));gap:var(--lo-space-s,.5rem);
  padding:0;margin:0;list-style:none
}
.lo-trend-bar{display:grid;gap:.35em;justify-items:center;min-inline-size:0;height:auto}
.lo-trend-bar .lo-trend-meter{
  inline-size:min(100%,3.5rem);block-size:clamp(4.5rem,15vw,8rem);display:flex;align-items:flex-end;
  border-block-end:1px solid var(--line)
}
.lo-trend-meter::before{
  content:"";inline-size:100%;block-size:var(--lo-trend-h,0%);background:var(--lo-trend-fill);
  border-radius:var(--r-sm,.4rem) var(--r-sm,.4rem) 0 0
}
.lo-trend-bar[data-kind=missing] .lo-trend-meter{border-block-end-style:dashed}
.lo-trend-bar .lo-trend-month{text-align:center;font-size:.81em;white-space:nowrap}
.lo-trend-context{display:flex;flex-wrap:wrap;gap:.3em var(--lo-trend-gap);font-size:.875em;color:var(--ink-2,var(--ink))}
.lo-trend-context b{font-variant-numeric:tabular-nums;color:var(--ink)}
.lo-trend-values summary,.lo-trend-legacy summary{min-block-size:max(var(--tap,2.75rem),2.75rem);align-content:center}
.lo-trend-values dl{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.32rem var(--lo-trend-gap);margin:.5rem 0 0}
.lo-trend-values :is(dt,dd){margin:0}
.lo-trend-values dd{text-align:end;font-variant-numeric:tabular-nums}
.lo-trend-legacy{border-block-start:1px solid var(--line)}
.lo-trend-legacy>div{display:grid;gap:var(--lo-trend-gap)}
.lo-trend-empty{padding-block:.25em}
</style>
"""

JS = r"""
      /* Finance: salient spend changes first; reports and detail stay opt-in. */
      const loTrendSelected = { category:"" };
      const loTrendLoads = new Map();
      function loTrendMonthName(key) {
        return new Date(key + "-15T12:00:00Z").toLocaleDateString("it-IT",{
          month:"long",year:"numeric",timeZone:"UTC"
        });
      }
      function loTrendCard(d, legacyCategories) {
        const key=d.key || `${d.year}-${String(d.month).padStart(2,"0")}`;
        if(state.assetsVisible===false) {
          return '<section class="finance-chart lo-trend-card"><div class="finance-heading"><h2>Spese da tenere d’occhio</h2></div><p class="lo-trend-note">Mostra gli importi per vedere variazioni e grafici.</p></section>';
        }
        queueMicrotask(()=>loTrendLoad(key));
        return `<section class="finance-chart lo-trend-card" data-lo-trend-key="${escapeHtml(key)}">
          <div class="finance-heading"><h2>Spese da tenere d’occhio</h2></div>
          <div data-lo-trend-summary aria-live="polite"><p class="lo-trend-note">Carico lo storico delle categorie…</p></div>
          <div class="lo-trend-filters" hidden><label>Esplora una categoria<select data-lo-trend-cat aria-label="Categoria di spesa"></select></label></div>
          <div data-lo-trend-graph></div>
          <details class="lo-trend-legacy">
            <summary>Dettaglio spese e medie</summary>
            <div>${legacyCategories}${finCatAvg(d)}</div>
          </details>
        </section>`;
      }
      /* The old monthly-average panel and the new card share one existing report
         request and one in-flight promise for each selected month. */
      function loTrendMonths(key) {
        if(finAvgCache.has(key)) return Promise.resolve(finAvgCache.get(key));
        if(loTrendLoads.has(key)) return loTrendLoads.get(key);
        const load=workerRequest("getFinanceCategoryPeriod",[key,12]).then(r=>{
          if(!Array.isArray(r?.months)) throw Error("dati incompleti");
          if(loTrendLoads.get(key)===load) finAvgCache.set(key,r.months);
          return r.months;
        }).finally(()=>{
          if(loTrendLoads.get(key)===load)loTrendLoads.delete(key);
        });
        loTrendLoads.set(key,load);
        return load;
      }
      addEventListener("lifeos-data-changed",()=>{
        finAvgCache.clear();loTrendLoads.clear();
      });
      const loTrendNameKey=name=>String(name||"Altro").trim().toLocaleLowerCase("it-IT")||"altro";
      const loTrendSafeMonth=/^20\d\d-(0[1-9]|1[0-2])$/;
      function loTrendModel(rows,key,current,configured) {
        const labels=new Map(configured.filter(n=>typeof n==="string"&&n.trim())
          .map(n=>[loTrendNameKey(n),n.trim()]));
        const history=new Map();
        for(const row of rows) {
          if(!loTrendSafeMonth.test(row?.month)||row.month>current||!Array.isArray(row.categories))continue;
          const values=new Map();
          for(const c of row.categories) {
            if(!c||typeof c.name!=="string"||!Number.isFinite(Number(c.amount))||Number(c.amount)<0)continue;
            const name=loTrendNameKey(c.name);
            if(!labels.has(name))labels.set(name,c.name.trim()||"Altro");
            values.set(name,(values.get(name)||0)+Math.round(Number(c.amount)*100));
          }
          // The API includes empty calendar months even before tracked movements.
          // Their coverage is unknown; never turn those rows into zero totals.
          if([...values.values()].some(v=>v>0))history.set(row.month,values);
        }
        const closedLimit=key<current?key:finPrev(current);
        const closed=[...history.keys()].filter(m=>m<=closedLimit).sort();
        const reference=key<current?(history.has(key)?key:null):closed.at(-1);
        const baseline=reference?Array.from({length:3},(_,i)=>finPrev(reference,i+1)).filter(m=>history.has(m)):[];
        const focused=reference&&baseline.length>=2?[...labels.keys()].map(name=>{
          const actual=history.get(reference).get(name)||0;
          const avg=baseline.reduce((sum,m)=>sum+(history.get(m).get(name)||0),0)/baseline.length;
          return {name,actual,avg,delta:Math.round(actual-avg)};
        }).filter(r=>{
          const size=Math.abs(r.delta);
          return size>=3500&&(size>=10000||r.avg===0||size>=r.avg*.20);
        }).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||labels.get(a.name).localeCompare(labels.get(b.name),"it")).slice(0,3):[];
        const end=key<current?key:current;
        const slots=Array.from({length:12},(_,i)=>finPrev(end,11-i));
        return {labels,history,reference,baseline,focused,slots,current};
      }
      const loTrendContexts=new WeakMap();
      async function loTrendLoad(key) {
        const root=document.querySelector(`.lo-trend-card[data-lo-trend-key="${key}"]`);
        if(!root)return;
        const summary=root.querySelector("[data-lo-trend-summary]");
        try {
          const months=await loTrendMonths(key);
          if(!root.isConnected||state.assetsVisible===false)return;
          const categories=financialCategoryOptions("Spesa");
          const model=loTrendModel(months,key,todayIso().slice(0,7),
            [...categories,...(state.data?.transactions||[]).map(t=>t.category)]);
          loTrendContexts.set(root,model);
          const base=model.reference
            ? `Mese chiuso: ${loTrendMonthName(model.reference)}${model.baseline.length>=2?` · media di ${model.baseline.length} mesi chiusi precedenti`:""}.`
            : "Non risultano dati per un mese chiuso da confrontare.";
          const rows=model.focused.map(r=>{
            const label=escapeHtml(model.labels.get(r.name));
            const delta=(r.delta>0?"+":"−")+exactEuro(Math.abs(r.delta)/100);
            const detail=r.avg===0?"Nessuna spesa nei mesi di riferimento":`${exactEuro(r.actual/100)} nel mese · ${exactEuro(r.avg/100)} di media`;
            return `<li class="lo-trend-notice"><button type="button" data-lo-trend-pick="${escapeHtml(r.name)}" aria-pressed="false"><span><strong>${label}</strong><small>${detail}</small></span><b>${delta}</b></button></li>`;
          }).join("");
          summary.innerHTML=`<p class="lo-trend-note">${base}</p>`+(rows
            ? `<ul class="lo-trend-notices" aria-label="Variazioni rilevanti">${rows}</ul>`
            : `<p class="lo-trend-empty">${model.baseline.length<2?"Servono almeno due mesi precedenti con dati per segnalare variazioni.":"Nessuna variazione di spesa rilevante."}</p>`);
          const select=root.querySelector("[data-lo-trend-cat]");
          select.replaceChildren(new Option("Scegli una categoria",""),...[...model.labels]
            .sort((a,b)=>a[1].localeCompare(b[1],"it"))
            .map(([id,label])=>new Option(label,id)));
          root.querySelector(".lo-trend-filters").hidden=false;
          select.value=model.labels.has(loTrendSelected.category)?loTrendSelected.category:"";
          loTrendPaint(root,select.value);
        } catch {
          if(root.isConnected)summary.innerHTML='<p class="lo-trend-note">Non riesco a caricare lo storico. <button type="button" data-lo-trend-retry>Riprova</button></p>';
        }
      }
      function loTrendPaint(root,key,announce=false) {
        const model=loTrendContexts.get(root), plot=root.querySelector("[data-lo-trend-graph]");
        if(!model||state.assetsVisible===false)return;
        loTrendSelected.category=key;
        for(const button of root.querySelectorAll("[data-lo-trend-pick]")){
          button.setAttribute("aria-pressed",String(key===button.dataset.loTrendPick));
        }
        if(!key||!model.labels.has(key)){plot.replaceChildren();return;}
        const name=escapeHtml(model.labels.get(key));
        const values=model.slots.map(month=>{
          const row=model.history.get(month);
          return {month,value:row?(row.get(key)||0):null,partial:month===model.current};
        });
        const recent=values.filter(x=>!x.partial).slice(-6), max=Math.max(1,...recent.map(x=>x.value||0));
        const amount=x=>x.value===null?"Nessun dato":exactEuro(x.value/100);
        const label=x=>loTrendMonthName(x.month)+(x.partial?" (mese in corso)":"");
        const bars=recent.map(x=>{
          const caption=new Date(x.month+"-15T12:00:00Z").toLocaleDateString("it-IT",{month:"short",timeZone:"UTC"});
          return `<li class="lo-trend-bar" data-kind="${x.value===null?"missing":"closed"}" title="${escapeHtml(label(x)+": "+amount(x))}" aria-label="${escapeHtml(label(x)+": "+amount(x))}"><span class="lo-trend-meter" aria-hidden="true" style="--lo-trend-h:${((x.value||0)/max*100).toFixed(2)}%"></span><span class="lo-trend-month" aria-hidden="true">${escapeHtml(caption)}</span></li>`;
        }).join("");
        const benchmark=model.reference&&model.baseline.length>=2
          ? `<p class="lo-trend-context"><span>${loTrendMonthName(model.reference)} <b>${exactEuro((model.history.get(model.reference).get(key)||0)/100)}</b></span><span>Media dei ${model.baseline.length} mesi precedenti <b>${exactEuro(model.baseline.reduce((sum,m)=>sum+(model.history.get(m).get(key)||0),0)/model.baseline.length/100)}</b></span></p>`
          : "";
        const current=values.find(x=>x.partial);
        const partial=current?`<p class="lo-trend-note">Mese in corso, parziale: <b>${amount(current)}</b>. Escluso dal grafico e dal confronto.</p>`:"";
        plot.innerHTML=`<figure class="lo-trend-chart">
          <h3${announce?' tabindex="-1"':""}>${name}: andamento mensile</h3>
          ${benchmark}
          <ol class="lo-trend-bars" aria-label="Spesa negli ultimi sei mesi chiusi">${bars}</ol>
          <figcaption>Ultimi 6 mesi chiusi. I mesi senza dati sono lasciati vuoti.</figcaption>
          ${partial}
          <details class="lo-trend-values"><summary>Importi per mese · 12 mesi</summary><dl>${values.map(x=>`<dt>${escapeHtml(label(x))}</dt><dd>${amount(x)}</dd>`).join("")}</dl></details>
        </figure>`;
        if(announce)plot.querySelector("h3").focus({preventScroll:true});
      }
      document.addEventListener("change",e=>{
        if(e.target.matches?.("[data-lo-trend-cat]"))loTrendPaint(e.target.closest(".lo-trend-card"),e.target.value);
      });
      document.addEventListener("click",e=>{
        const pick=e.target.closest?.("[data-lo-trend-pick]"),retry=e.target.closest?.("[data-lo-trend-retry]");
        if(pick){
          const root=pick.closest(".lo-trend-card");
          root.querySelector("[data-lo-trend-cat]").value=pick.dataset.loTrendPick;
          loTrendPaint(root,pick.dataset.loTrendPick,true);
        }else if(retry)loTrendLoad(retry.closest(".lo-trend-card").dataset.loTrendKey);
      });
"""


def transform(html):
    def edit(old,new):
        nonlocal html
        if html.count(old)!=1:
            raise ValueError(f"Expense trend anchor changed: {old[:120]}")
        html=html.replace(old,new,1)
    edit('${ch.cat}${finCatAvg(d)}${finPlans(d)}','${loTrendCard(d,ch.cat)}${finPlans(d)}')
    edit('      function finAvgFrom(key) {',JS+'\n      function finAvgFrom(key) {')
    edit('''          if (!finAvgCache.has(key)) { const r = await workerRequest("getFinanceCategoryPeriod", [key, 12]); if (!Array.isArray(r?.months)) throw Error("dati incompleti"); finAvgCache.set(key, r.months); }
          const months = finAvgCache.get(key), norm = globalThis.lifeOSNormCategory;''',
         '''          const months = await loTrendMonths(key), norm = globalThis.lifeOSNormCategory;''')
    edit('finAvgCache.delete(key); }','}')
    edit('\n</body>\n',STYLE+'\n</body>\n')
    return html


if __name__=="__main__":
    src,dest=map(Path,sys.argv[1:])
    dest.write_text(transform(src.read_text()))
