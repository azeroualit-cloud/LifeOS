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
    once('cat.saved = r.doc || clean; cat.modified', '''if (r.saved === false) throw new Error("Categorie già modificate altrove. Ricarica prima di salvare.");
      cat.saved = r.doc || clean; cat.modified''')
    start='        if (s.recurringOn) for (const r of d.recurring || []) {'
    end='        if (s.weeklyOn) {'
    if html.count(start)!=1 or html.count(end)!=1: raise ValueError('Recurring alert anchor')
    left=html.index(start); right=html.index(end,left)
    html=html[:left]+'        out.push(...LifeCore.recurringAlerts(d,s,todayIso(),exactEuro));\n'+html[right:]
    once('      function faIgnore(key, body) {', '      const faDismissal = a => a.dismissal ?? a.body;\n      const faIsIgnored = (stored,a) => stored===faDismissal(a) || (a.legacyBody!==undefined && stored===a.legacyBody);\n      function faIgnore(key, body) {')
    once('ign[a.key] !== a.body','!faIsIgnored(ign[a.key],a)')
    once('ign[a.key] === a.body','faIsIgnored(ign[a.key],a)')
    once('data-fa-body="${escapeHtml(a.body)}"','data-fa-body="${escapeHtml(faDismissal(a))}"')
    return html
