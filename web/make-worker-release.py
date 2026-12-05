#!/usr/bin/env python3
"""Genera il Worker del sito dal Worker "lifeos" ESPORTATO DA CLOUDFLARE (bundle esbuild, con getAdminStatus).
Uso: python3 make-worker-release.py <worker-esportato.js> <app.html> <link-preview-api.js> <uscita.mjs>
Cosa fa: (1) sostituisce APP_HTML; (2) stipendio solo da accrediti passati, modo scelto in Admin (salaryWindow.mode/extras/missing); (3) item.budgetSpent per il Ritmo;
(4) aggiunge getLinkPreview (funzione + route); (5) entrate: stipendi senza cedolino contati nel mese di competenza. Non deploya niente. Il file di uscita contiene dati privati: non committarlo."""
import re, json, sys
src, html_p, lp_p, out = sys.argv[1:5]
s = open(src, encoding='utf-8').read()
if s.startswith('questo è il'): s = s.split(' ', 3)[3]  # eventuale intestazione del file incollato
def once(old, new):
    global s
    assert s.count(old) == 1, 'ancora non trovata: ' + old[:60]
    s = s.replace(old, new)
COND = "  if (salaryMonths.every((m) => creditedSalary.has(m))) {\n"
OLD = """    salary = Math.round(
      salaryMonths.reduce((sum, m) => sum + creditedSalary.get(m), 0) / 12 * 100
    ) / 100;
    salaryWindow = {
      from: salaryMonths[11],
      to: salaryMonths[0],
      months: 12,
      source: "accrediti e cedolini ricostruiti"
    };"""
# SALARY-MODE-2026-12-05: stipendio solo da accrediti passati (anche con meno di 12 mesi), modo scelto in Admin.
NEW = '  // SALARY-MODE-2026-12-05: lo stipendio di riferimento viene SOLO da accrediti passati (mai dal foglio Budget né da stime).\n  // Si usano i mesi che hanno un accredito tra i 12 precedenti; se ne mancano, la media è sui mesi presenti e salaryWindow.missing li elenca.\n  // Modo "ordinary" (predefinito): tredicesima (dicembre) e quattordicesima (giugno/luglio), se oltre 1,5 volte la mediana, valgono come un mese normale.\n  // Modo "all": tutto l\'incassato dei mesi presenti, mensilità extra comprese, diviso per il numero di mesi.\n  {\n    const mode = extraPlan?.salaryMode === "all" ? "all" : "ordinary";\n    // Finestra: i 12 mesi interi che precedono il mese del budget (o il mese corrente, se il budget è futuro).\n    const upTo = today < key ? today : key;\n    const windowMonths = Array.from({ length: 12 }, (_, i) =>\n      new Date(Date.UTC(Number(upTo.slice(0, 4)), Number(upTo.slice(5, 7)) - i - 2, 1)).toISOString().slice(0, 7),\n    );\n    const present = windowMonths.filter((m) => creditedSalary.has(m)).sort();\n    const missing = windowMonths.filter((m) => !creditedSalary.has(m)).sort();\n    const values = present.map((m) => creditedSalary.get(m)).sort((a, b) => a - b);\n    const median = values.length ? (values.length % 2 ? values[(values.length - 1) / 2] : (values[values.length / 2 - 1] + values[values.length / 2]) / 2) : 0;\n    const extras = [];\n    const monthly = present.map((m) => {\n      const v = creditedSalary.get(m);\n      if (present.length >= 4 && ["12", "06", "07"].includes(m.slice(5)) && median > 0 && v > median * 1.5) {\n        extras.push({ month: m, amount: Math.round((v - median) * 100) / 100 });\n        return mode === "ordinary" ? median : v;\n      }\n      return v;\n    });\n    salary = present.length ? Math.round((monthly.reduce((sum, v) => sum + v, 0) / present.length) * 100) / 100 : 0;\n    salaryWindow = {\n      from: present[0] || null,\n      to: present[present.length - 1] || null,\n      months: present.length,\n      requested: 12,\n      missing,\n      mode,\n      source: "accrediti e cedolini ricostruiti",\n      extrasExcluded: mode === "ordinary",\n      extras,\n    };\n'
# Lo script parte sia dall'export originale sia da un export che contiene gia' le modifiche precedenti:
# ogni passo gia' presente viene saltato, ogni stato sconosciuto ferma lo script.
if NEW not in s:
    # blocco "solo stipendio mensile" pubblicato il 2026-12-05 (da 4223d51)
    prev = re.findall(re.escape(COND) + r"    // SALARY-MONTHLY-ONLY-2026-12-04.*?\n      extras\n    \};", s, re.S)
    if prev:
        assert len(prev) == 1 and len(prev[0]) < 2000, 'blocco stipendio precedente non riconosciuto'
        once(prev[0], NEW)
    else:
        once(COND + OLD, NEW)
# lettura del modo (web_settings "budget-salary") accanto alle impostazioni del condominio
if "plan.salaryMode =" not in s:
    m = re.search(r"^([ \t]*)plan\.condominiumSettings\s*=", s, re.M)
    assert m, "ancora non trovata: plan.condominiumSettings"
    s = s[:m.start()] + m.group(1) + 'try { plan.salaryMode = JSON.parse((await env.DB.prepare("SELECT doc FROM web_settings WHERE key=\'budget-salary\'").first())?.doc || "{}").mode || "ordinary"; } catch { plan.salaryMode = "ordinary"; }\n' + s[m.start():]
# chiave ammessa da getSettings/saveSettings
if not re.search(r'HUB_KEYS\s*=\s*\[[^\]]*"budget-salary"', s):
    s, c = re.subn(r'(HUB_KEYS\s*=\s*\[[^\]]*?)"event-types"', lambda mm: mm.group(1) + '"event-types", "budget-salary"', s, count=1)
    assert c == 1, "ancora non trovata: HUB_KEYS"
if "item.budgetSpent = policy.monthlySpent;" not in s:
    a = "    item.budgetCommitments = policy.monthlyCommitted;\n"
    once(a, a + "    /* RHYTHM-NORMAL-MONTH-2026-12-04 */\n    item.budgetSpent = policy.monthlySpent;\n")
lp = open(lp_p, encoding='utf-8').read().strip('\n')
if "async function getLinkPreview(" in s:
    assert lp in s, 'getLinkPreview nel Worker diversa da link-preview-api.js: aggiornare lo script'
else:
    once("async function getFinanceMeta(env) {", lp + "\nasync function getFinanceMeta(env) {")
if 'method === "getLinkPreview"' not in s:
    r = '      if (method === "getBloom") return response(await getBloom(env));\n'
    once(r, r + '      if (method === "getLinkPreview") return response(await getLinkPreview(env, args[0], args[1]));\n')
# SALARY-INCOME-2026-12-05: nei mesi senza cedolino lo stipendio ricavato dagli accrediti conta davvero nelle entrate (per competenza),
# invece di far scartare l'accredito del mese e sommare 0.
if "SALARY-INCOME-2026-12-05" not in s:
    # gli accrediti arrivano il 9, 10 o 11: fino al giorno 15 valgono per il mese precedente
    once('if (Number(day.slice(8, 10)) <= 10) month =', 'if (Number(day.slice(8, 10)) <= 15) month =')
    once('if (String(m[5] || "").trim().toLowerCase() !== "stipendio" || !(Number(m[3]) > 0)) continue;',
         'if (String(m[5] || "").trim().toLowerCase() !== "stipendio" || !(Number(m[3]) > 0) || String(m[7]) !== "Eseguito" || !(String(dateIso_(m[1]) || "") <= todayDay)) continue;')
    once('base: Math.round(amount * 100) / 100, additional: 0, gross: 0, source: "movement"',
         'base: Math.round(amount * 100) / 100, additional: 0, gross: Math.round(amount * 100) / 100, source: "movement"')
    once('if (source !== "Stipendio" || !salaryHistory.some((p) => p.month === m)) {',
         '/* SALARY-INCOME-2026-12-05: gli accrediti di categoria Stipendio sono già in salaryHistory nel mese di competenza. */ '
         'if (source !== "Stipendio" || !(String(r[5] || "").trim().toLowerCase() === "stipendio" || salaryHistory.some((p) => p.month === m && p.source !== "movement"))) {')
# SERVER-ALERTS-100: regole di avviso valutate dal Worker (Cron Trigger orario) -> doc.inbox dell'iPhone.
if "runServerAlerts" not in s:
    import os
    sa = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'server-alerts-api.js'), encoding='utf-8').read().strip('\n')
    handler = "async scheduled(event, env, ctx) {\n    ctx.waitUntil(runServerAlerts(env).catch((error) => console.error(\"server-alerts\", error && error.message)));\n  },\n  "
    # l'export di Cloudflare è un bundle esbuild (var entry_default = {...}); il sorgente usa export default
    head = next((h for h in ("var entry_default = { ", "export default {\n  ") if s.count(h + "async fetch(request, env, ctx) {") == 1), None)
    assert head, "ancora non trovata: handler fetch del Worker"
    once(head + "async fetch(request, env, ctx) {", sa + "\n" + head + handler + "async fetch(request, env, ctx) {")
html = open(html_p, encoding='utf-8').read()
s, c = re.subn(r'var APP_HTML = ".*";', lambda _: 'var APP_HTML = ' + json.dumps(html, ensure_ascii=True) + ';', s, count=1)
assert c == 1
open(out, 'w', encoding='utf-8').write(s)
print('scritto', out, len(s), 'byte; controlla con: node --check', out)
