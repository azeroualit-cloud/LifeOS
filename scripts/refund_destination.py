"""Patch the two deployed LifeOS formats offline, without replacing unrelated modules."""
import json
import re
from pathlib import Path


def once(source, old, new):
    if source.count(old) != 1:
        raise ValueError(f"Unexpected source for {old[:70]}")
    return source.replace(old, new)


def service(source):
    start = source.index("function validatedBudgetPolicy(")
    end = source.index("function budgetPolicyStatement", start)
    old = source[start:end]
    rule = next(line for line in old.splitlines() if "disponibile solo per le spese" in line)
    source = once(source, rule, '''  if (type !== "Spesa" && treatment !== "auto") {
    const refund = type === "Rimborso" || (type === "Entrata" && /^rimbors[oi]$/i.test(String(input.category || "").trim()));
    if (!refund || !["ordinary", "savings"].includes(treatment)) throw Error("Destinazione non valida per questo movimento.");
  }''')
    # Old clients send auto even when changing only a description.
    line = next(line for line in source.splitlines() if re.search(r'const policyInput\s*=', line))
    return once(source, line, '''  const keepRefund = (type === "Rimborso" && String(old.notes || "").startsWith("Rimborso / restituzione:") ||
    type === "Entrata" && old.movement_type === "Entrata" && /^rimbors[oi]$/i.test(category) && /^rimbors[oi]$/i.test(old.category)) &&
    ["ordinary", "savings"].includes(old.budgetTreatment) && (!input.budgetTreatment || input.budgetTreatment === "auto");
  const policyInput = keepRefund ? {...input, budgetTreatment: old.budgetTreatment} :
    input.budgetTreatment === undefined ? {...input, budgetTreatment: type === "Spesa" ? old.budgetTreatment : "auto",
      recoveryMonths: old.recoveryMonths, recoveryAmount: Math.min(old.recoveryAmount || amount, amount)} : input;''')


def page(html):
    js = Path(__file__).resolve().parents[1].joinpath("web/refund.js").read_text(encoding="utf8")
    mark = "      function updateTransactionAccount() {"
    html = once(html, mark, js + "\n" + mark)
    html = once(html, '        updateTransactionAccount();\n        updateSnapshotChoice();',
                '        mountRefund();\n        updateTransactionAccount();\n        updateSnapshotChoice();')
    edit = '              "movement-edit",\n            );'
    html = once(html, edit, edit + '\n            mountRefund(r.budgetTreatment);')
    pos = '        applyRouting(d, f);' if '        applyRouting(d, f);' in html else '        if (kind === "extra-payment")'
    return once(html, pos, '        submitRefund(f, d);\n' + pos)


def site(source):
    line = next(line for line in source.splitlines() if line.startswith("var APP_HTML = "))
    html = json.loads(re.sub(r'(?<!\\)\\x([0-9a-fA-F]{2})',r'\\u00\1',line[15:-1]))
    return service(once(source, line, "var APP_HTML = " + json.dumps(page(html), ensure_ascii=False) + ";"))
