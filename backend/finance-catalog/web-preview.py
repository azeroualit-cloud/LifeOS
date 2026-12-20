"""Generate an offline preview for the audited LifeOS web shell. No network or deploy."""
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent

def once(source, old, new):
    if source.count(old) != 1:
        raise ValueError(f"Web integration anchor not unique: {old[:85]}")
    return source.replace(old,new,1)

def transform(source):
    core = re.sub(r"^export ", "", (HERE/"catalog.mjs").read_text(),flags=re.M)
    adapter = (HERE/"web-admin.js").read_text()+"\n"+(HERE/"web-preview.js").read_text()
    script = '<script id="finance-catalog-preview">\n(() => {\n'+core+'\n'+adapter+'\n})();\n</script>\n'
    if "</script" in core.lower() or "</script" in adapter.lower():
        raise ValueError("Invalid script.")
    head = re.search(r"</head>",source,re.I)
    if not head: raise ValueError("Missing HTML head.")
    source = source[:head.start()]+script+source[head.start():]
    source = once(source, 'function shortCategoryOptionsHtml(value = "") {\n        const cur',
        'function shortCategoryOptionsHtml(value = "") {\n        const staged=window.lifeOSSharedFinancePreview.options(value,escapeHtml); if(staged!==null)return staged;\n        const cur')
    source = once(source, 'if(values.includes("Alimentari")||values.includes("Altro")&&!values.includes("Stipendio")) return shortCategoryOptionsHtml(value);',
        'if(values.financeKind==="expense" || values.includes("Alimentari")||values.includes("Altro")&&!values.includes("Stipendio")) return shortCategoryOptionsHtml(value);')
    source = once(source, 'return [...(type === "Entrata" ? financeIncomeCategories : financeManualCategories)];',
        '''if (type === "Spesa" && window.lifeOSSharedFinancePreview.ready()) {
          const values=window.lifeOSSharedFinancePreview.values(); values.financeKind="expense"; return values;
        }
        return [...(type === "Entrata" ? financeIncomeCategories : financeManualCategories)];''')
    source = once(source, 'const hit = LO_GUESS.find(([re]) => re.test(inp.value)); if (!hit || ![...sel.options].some((o) => o.value === hit[1]) || sel.value === hit[1]) return;',
        '''if (sel.querySelector("option[data-fc-preview]")) {
          const fallback=LO_GUESS.find(([re]) => re.test(inp.value))?.[1];
          const target=window.lifeOSSharedFinancePreview.suggest(inp.value,fallback);
          // Keep the user's choice; drop a stale automatic selection when the new text is ambiguous.
          if (!target && !sel.dataset.loAuto) return;
          const val=target||"";
          if(sel.value!==val && [...sel.options].some(o=>o.value===val)) {
            sel.value=val; sel.dataset.loAuto="1"; sel.dispatchEvent(new Event("change",{bubbles:true}));
          }
          return;
        }
        const hit = LO_GUESS.find(([re]) => re.test(inp.value)); if (!hit || ![...sel.options].some((o) => o.value === hit[1]) || sel.value === hit[1]) return;''')
    source = once(source, 'category.value = choices.includes(label) ? label : "Altro";',
        'category.value = choices.includes(label) ? label : choices.financeKind==="expense" ? "" : "Altro";'
        ' if (choices.financeKind==="expense") { delete category.dataset.loAuto; delete category.dataset.loTouched; }')
    source = once(source, '              category,\n              "Altro",',
        '              category,\n              category.financeKind==="expense" ? "" : "Altro",')
    return source

if __name__=="__main__":
    src,dst=map(Path,sys.argv[1:])
    dst.write_text(transform(src.read_text()),encoding="utf-8")
