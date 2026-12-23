"""Local integration only. Leave existing rule IDs and transaction keys untouched."""
def patch(html):
    if 'window.lifeFinanceRuleField =' in html:
        return html
    def once(old, new):
        nonlocal html
        if html.count(old) != 1:
            raise ValueError('Finance anchor missing or ambiguous: ' + old[:60])
        html = html.replace(old, new)

    once('EXPENSE_GROUPS.splice(0, EXPENSE_GROUPS.length, ...groups.map((g) => [String(g.name), g.items.map(String)]));', '''
        const {clean, seen} = LifeCore.expenseGroups(groups);
        if (!clean.length) return false;
        EXPENSE_GROUPS.splice(0, EXPENSE_GROUPS.length, ...clean);
        LO_LEAVES.splice(0, LO_LEAVES.length, ...clean.map(([area,items]) => [area,items.map(x=>[x,x])]));
        LO_AREA.clear();
        for (const [area, items] of clean) for (const x of items) LO_AREA.set(x,area);
        LO_SHORT.clear();''')
    once('...new Set(groups.flatMap((g) => g.items.map(String)))', '...seen')
    once('x.st.toLowerCase() === v.toLowerCase()', 'x.st === v')
    once('window.lifeosFinanceCategories = () =>', '''window.lifeFinanceRuleField = (current, esc) => {
        const choices = [...new Set(LO_LEAVES.flatMap(([,items]) => items.map(([,key])=>key)))];
        if (current && !choices.includes(current)) choices.push(current);
        return `<label class="al9-in">Categoria<select name="p_category" required><option value="">Scegli categoria</option>${choices.map(key => `<option value="${esc(key)}"${current === key ? " selected" : ""}>${esc(key)}</option>`).join("")}</select></label>`;
      };
      window.lifeosFinanceCategories = () =>''')
    once('const v = x.params?.[k] ?? def;', '''const v = x.params?.[k] ?? def;
    if (k === "category") return window.lifeFinanceRuleField(v,hubE);''')
    once('function field([k, label, kind, def, unit], p) {', '''function field([k, label, kind, def, unit], p) {
    if (k === "category") return window.lifeFinanceRuleField(p[k] ?? def,esc);''')
    html = html.replace('["category", "Categoria", "text", "Benzina"]','["category", "Categoria", "text", ""]')
    once('["Benzina oltre 150 €", { type: "categoryOver", time: "19:00", params: { category: "Benzina", amount: 150 } }]', '["Soglia mensile per categoria", { type: "categoryOver", time: "19:00", params: { category: "", amount: 150 } }]')
    once('label: "Categoria oltre una cifra", area: "fin"', 'label: "Soglia fissa mensile per categoria", area: "fin"')
    once('label: "Ritmo sopra la norma", area: "fin"', 'label: "Tendenza di spesa degli ultimi 3 mesi", area: "fin"')
    once('label: "Spese ricorrenti fuori norma", area: "fin"', 'label: "Ricorrenti sopra la stima", area: "fin"')
    once('sample: (p) => `${p.category || "Categoria"}: ${Number(p.amount) + 13} € questo mese, oltre ${p.amount} €.`', 'sample: (p) => p.category ? `${p.category} · soglia fissa di ${p.amount ?? 150} € nel mese.` : "Scegli la categoria da monitorare."')
    once('sample: (p) => `Luce: 96 €, il ${Number(p.percent) + 8}% sopra la norma (70 €).`', 'sample: (p) => `Avviso se la spesa effettiva supera la stima configurata di +${p.percent ?? 25}% e almeno +${p.euro ?? 15} €; non è una baseline adattiva dello storico.`')
    once('const id = tg.dataset.al9Toggle; save((d) => {', '''const id = tg.dataset.al9Toggle;
      const rules = doc().rules || [];
      const current = rules.find(r=>r.id===id);
      if (current?.enabled === false && LifeCore.duplicateThreshold({...current,enabled:true},rules)) {
        hub.error = "Esiste già una soglia attiva per questa categoria, cifra, orario, giorni e modalità di consegna.";
        renderAlerts();
        return;
      }
      save((d) => {''')
    once('const rule = readForm(e.target);', '''const rule = readForm(e.target);
    if (LifeCore.duplicateThreshold(rule,hub.alerts?.doc?.rules || [])) {
      const field = e.target.elements.p_category;
      field.setCustomValidity("Questa soglia è già attiva con lo stesso orario e gli stessi giorni.");
      field.reportValidity(); field.setCustomValidity(""); return;
    }''')
    from pathlib import Path
    import runpy
    html = runpy.run_path(str(Path(__file__).with_name('category-admin-patch.py')))['patch'](html)
    start='        if (s.recurringOn) for (const r of d.recurring || []) {'
    end='        if (s.weeklyOn) {'
    if html.count(start)!=1 or html.count(end)!=1: raise ValueError('Recurring alert anchor')
    left=html.index(start); right=html.index(end,left)
    html=html[:left]+'        out.push(...LifeCore.recurringAlerts(d,s,todayIso(),exactEuro));\n'+html[right:]
    once('      function faIgnore(key, body) {', '      const faDismissal = a => a.dismissal ?? a.body;\n      const faIsIgnored = (stored,a) => stored===faDismissal(a) || (a.legacyBody!==undefined && stored===a.legacyBody);\n      function faIgnore(key, body) {')
    once('ign[a.key] !== a.body','!faIsIgnored(ign[a.key],a)')
    once('ign[a.key] === a.body','faIsIgnored(ign[a.key],a)')
    once('data-fa-body="${escapeHtml(a.body)}"','data-fa-body="${escapeHtml(faDismissal(a))}"')
    once('const loTrendSelected = { category:"" };','const loTrendSelected = { category:"", group:"" };')
    once('<div class="lo-trend-filters" hidden><label>Esplora una categoria<select data-lo-trend-cat aria-label="Categoria di spesa"></select></label></div>',
         '<div class="lo-trend-filters" hidden><label>Gruppo<select data-lo-trend-group aria-label="Gruppo di spesa"></select></label><label>Categoria<select data-lo-trend-cat aria-label="Categoria di spesa"></select></label></div>')
    once('const loTrendContexts=new WeakMap();', '''const loTrendContexts=new WeakMap();
      function loTrendFilterOptions(root,model) {
        const group=root.querySelector("[data-lo-trend-group]"),select=root.querySelector("[data-lo-trend-cat]");
        if(!model.groups.some(g=>g.id===loTrendSelected.group))loTrendSelected.group="";
        group.replaceChildren(new Option("Tutti i gruppi",""),...model.groups.map(g=>new Option(g.label,g.id)));
        group.value=loTrendSelected.group;
        const chosen=model.groups.find(g=>g.id===group.value);
        const keys=chosen?chosen.keys:[...model.labels.keys()];
        const options=keys.map(k=>[k,model.labels.get(k)]).sort((a,b)=>a[1].localeCompare(b[1],"it"));
        select.replaceChildren(new Option("Scegli una categoria",""),...options.map(([id,label])=>new Option(label,id)));
        select.value=keys.includes(loTrendSelected.category)?loTrendSelected.category:"";
        return select.value;
      }''')
    once('loTrendContexts.set(root,model);','model.groups=LifeCore.trendGroups(model.labels,EXPENSE_GROUPS);\n          loTrendContexts.set(root,model);')
    selection_start='          const select=root.querySelector("[data-lo-trend-cat]");'
    selection_end='          loTrendPaint(root,select.value);'
    if html.count(selection_start)!=1 or html.count(selection_end)!=1: raise ValueError('Trend filter anchor')
    left=html.index(selection_start);right=html.index(selection_end,left)+len(selection_end)
    html=html[:left]+'''          root.querySelector(".lo-trend-filters").hidden=false;
          loTrendPaint(root,loTrendFilterOptions(root,model));'''+html[right:]
    once('if(e.target.matches?.("[data-lo-trend-cat]"))loTrendPaint(e.target.closest(".lo-trend-card"),e.target.value);',
         '''if(e.target.matches?.("[data-lo-trend-group]")) {
          const root=e.target.closest(".lo-trend-card"),model=loTrendContexts.get(root);
          if(!model)return;
          loTrendSelected.group=e.target.value;
          loTrendPaint(root,loTrendFilterOptions(root,model));
        }else if(e.target.matches?.("[data-lo-trend-cat]"))loTrendPaint(e.target.closest(".lo-trend-card"),e.target.value);''')
    once('root.querySelector("[data-lo-trend-cat]").value=pick.dataset.loTrendPick;',
         '''const model=loTrendContexts.get(root);
          if(!model)return;
          loTrendSelected.category=pick.dataset.loTrendPick;
          const owner=model.groups.find(g=>g.keys.includes(loTrendSelected.category));
          if(loTrendSelected.group && owner?.id!==loTrendSelected.group)loTrendSelected.group=owner?.id||"";
          loTrendFilterOptions(root,model);''')
    once('.lo-trend-filters{display:flex;flex-wrap:wrap;align-items:end;gap:var(--lo-trend-gap)}',
         '.lo-trend-filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,11rem),1fr));align-items:end;gap:var(--lo-trend-gap)}.lo-trend-filters[hidden]{display:none}')
    once('inline-size:min(100%,24rem);max-inline-size:100%;min-block-size:max(var(--tap,2.75rem),2.75rem);',
         'inline-size:100%;min-inline-size:0;max-inline-size:100%;min-block-size:var(--ui-target,44px);')
    once('return {month,value:row?(row.get(key)||0):null,partial:month===model.current};',
         'return {month,value:row?.get(key)??null,partial:month===model.current};')
    once('const benchmark=model.reference&&model.baseline.length>=2',
         'const comparison=model.comparisons.get(key);\n        const benchmark=comparison')
    once('(model.history.get(model.reference).get(key)||0)/100','comparison.actual/100')
    once('model.baseline.length} mesi precedenti','comparison.months} mesi precedenti')
    once('model.baseline.reduce((sum,m)=>sum+(model.history.get(m).get(key)||0),0)/model.baseline.length/100','comparison.avg/100')
    once('"Nessuna variazione di spesa rilevante."',
         'model.comparisons.size?"Nessuna variazione rilevante tra le categorie confrontabili.":"Nessuna categoria con almeno due osservazioni precedenti consecutive."')
    once('I mesi senza dati sono lasciati vuoti.','Gli importi non registrati per questa categoria restano vuoti; non sono zeri.')
    once('media di ${model.baseline.length} mesi chiusi precedenti','confronto per categoria su 2-3 mesi chiusi consecutivi')
    once('Nessuna spesa nei mesi di riferimento','Zero negli importi registrati dei mesi di riferimento')
    once('${exactEuro(r.avg/100)} di media','${exactEuro(r.avg/100)} di media su ${r.months} mesi')
    # The expanded older averages use the same observations as the main graph.
    # Preserve the selected date range without dividing by unknown calendar months.
    start='          const months = await loTrendMonths(key), norm = globalThis.lifeOSNormCategory;'
    end='        } catch (e) { box.innerHTML = `<p class="empty">Non riesco a caricare i mesi'
    if html.count(start)!=1 or html.count(end)!=1: raise ValueError('Finance average coverage anchor')
    left=html.index(start); right=html.index(end,left)
    html=html[:left]+r'''          const months = await loTrendMonths(key);
          if(!box.isConnected||finAvgFrom(key)!==from)return;
          const model=loTrendModel(months,key,todayIso().slice(0,7),[]);
          const selected=Array.from({length:12},(_,i)=>finPrev(key,12-i)).filter(month=>month>=from);
          const now=model.history.get(key);
          const count=selected.length;
          const fmtValue=v=>v===null?"Nessun dato":state.assetsVisible===false?"•••• €":Math.round(v/100).toLocaleString("it-IT")+" €";
          const rows=[...model.labels].map(([id,k])=>{
            const observed=selected.map(m=>model.history.get(m)?.get(id)).filter(v=>v!==undefined);
            return {k,observed:observed.length,a:observed.length?observed.reduce((sum,v)=>sum+v,0)/observed.length:null,n:now?.get(id)??null};
          }).filter(r=>r.a!==null||r.n!==null).sort((a,b)=>Math.max(b.a??0,b.n??0)-Math.max(a.a??0,a.n??0));
          if(!rows.length){box.innerHTML='<p class="empty">Nessun importo registrato nel periodo.</p>';return;}
          const max=Math.max(1,...rows.map(r=>Math.max(r.a??0,r.n??0)));
          const comparable=r=>r.observed===count&&r.a!==null&&r.a>0&&r.n!==null&&key<todayIso().slice(0,7);
          const tone=r=>!comparable(r)?"neutral":r.n<=r.a?"ok":r.n<=r.a*1.15?"warn":"bad";
          const diff=r=>!comparable(r)||state.assetsVisible===false?"—":(r.n>=r.a?"+":"-")+Math.round(Math.abs(r.n-r.a)/r.a*100)+"%";
          const render=r=>`<div class="fo-ca" data-tone="${tone(r)}"><div class="fo-ca-h"><strong>${escapeHtml(r.k)}</strong><span>${fmtValue(r.n)} <small>media ${fmtValue(r.a)} · ${r.observed}/${count}</small></span><em>${diff(r)}</em></div><div class="fo-ca-t" role="img" aria-label="${escapeHtml(r.k)}: mese ${fmtValue(r.n)}, media registrata ${fmtValue(r.a)} (${r.observed}/${count})">${state.assetsVisible===false?"":`${r.a===null?"":`<i class="a" style="width:${(r.a/max*100).toFixed(1)}%;background:#ffffff33!important"></i>`}${r.n===null?"":`<i class="n" style="width:${(r.n/max*100).toFixed(1)}%;background:var(--c)!important"></i>`}`}</div></div>`;
          box.innerHTML='<p class="lo-trend-note">Media degli importi registrati; mesi osservati / selezionati. Nessun confronto percentuale per dati mancanti o mese in corso.</p>'+rows.slice(0,7).map(render).join("")+(rows.length>7?`<details class="lo-trend-values"><summary>Altre categorie (${rows.length-7})</summary>${rows.slice(7).map(render).join("")}</details>`:"");
'''+html[right:]
    return html
