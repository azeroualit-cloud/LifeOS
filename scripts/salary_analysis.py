"""Apply the analysis calculation to the existing Worker variants."""
from pathlib import Path


def patch(src, website=False):
    helper = (Path(__file__).resolve().parents[1] / "web/salary-analysis.js").read_text(encoding="utf8")
    def replace(old, new):
        nonlocal src
        if src.count(old) != 1:
            raise ValueError(old)
        src = src.replace(old, new)

    replace("  function salaryByReceipt() {", helper + "\n  function salaryByReceipt() {\n    const reconciledIncome = {};")
    replace("new Map(months.map(m => [m, {bank: [], parts: new Map()}]))",
            "new Map([...months, ...payroll.filter(p => p.status === \"Ricostruito\" && p.month <= today).map(p => p.month)].map(m => [m, {bank: [], parts: new Map()}]))")
    replace("for (const month of months) {\n      const {bank, parts: records}", "for (const month of credits.keys()) {\n      const {bank, parts: records}")
    replace("if (!net) { missing.push(month); continue; }",
            "if (net > paid) reconciledIncome[month] = (net - paid) / 100;\n      if (!months.includes(month)) continue;\n      if (!net) { missing.push(month); continue; }")
    replace("  }\n  salaryByReceipt();", "    return reconciledIncome;\n  }\n  const reconciledIncome = salaryByReceipt();")
    replace("    salaryHistory,", "    reconciledIncome,\n    salaryHistory: salaryCompetence(salaryHistory, movements, todayDay, dateIso_, number_, isSalaryMovement),")
    replace("    yearly,", "    yearly: yearly.map(r => reconciledIncome[r.month] ? {...r, reconciledIncome: reconciledIncome[r.month]} : r),")
    if website:
        replace("const cashIn = new Map(); for", "const cashIn = new Map(Object.entries(d.lifetime?.reconciledIncome || {})); for")
        replace(src[src.index("const salPay ="):src.index("const statsFrom = fcs.from, salAll")],
                r"const salPay = d.lifetime?.salaryHistory || [];\n      ")
        replace("r.month >= statsFrom).sort", "r.month >= statsFrom && r.month <= month).sort")
        replace("Accredito entro il 15 = mese prima.", "Fa fede il cedolino. In sua assenza, stipendio entro il 15 al mese precedente.")
        replace("safe(shortMonth(salRows.at(-1).month))", r'safe(shortMonth(salRows.at(-1).month)) + (salRows.at(-1).partial ? \" - parziale, manca lo stipendio\" : \"\")')
        replace("safe(shortMonth(r.month))}</span><strong>", r'safe(shortMonth(r.month)) + (r.partial ? \" (parziale)\" : \"\")}</span><strong>')
    return src
