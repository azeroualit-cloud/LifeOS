"""Guarded Admin save integration. No change to alerts or historical records."""
from pathlib import Path

def patch(html):
    if 'function catCanonical(value)' in html:return html
    def once(old,new):
        nonlocal html
        if html.count(old)!=1:raise ValueError('Admin category anchor missing or ambiguous: '+old[:60])
        html=html.replace(old,new,1)
    once('const cat = { saved: null, draft: null, modified: 0, loaded: false,','const cat = { saved: null, draft: null, modified: 0, loaded: false, ready: false, revisionAware: false, conflict: false,')
    start=html.index('async function catLoad()');end=html.index('function catDirty()',start)
    once(html[start:end],Path(__file__).with_name('category-admin.js').read_text(encoding='utf-8-sig')+'\n')
    once('const doc = catCurrent(), dirty = catDirty();','''if (!cat.ready) return `<section class="card pad adm-wide" id="cat95"><div class="card-title"><h2>Categorie della Finanza</h2></div><div class="errorbox">${catE(cat.error)}</div><button type="button" data-cat-reload>Riprova</button></section>`;
  const doc = catCurrent(), dirty = catDirty();''')
    once('data-cat-save ${dirty ? "" : "disabled"}>Salva','data-cat-save ${dirty && !cat.busy && !cat.conflict ? "" : "disabled"}>${cat.busy === "save" ? "Salvataggio…" : "Salva"}')
    once('function catMutate(fn) { const doc', 'function catMutate(fn) { if (cat.busy === "save") return; const doc')
    once('if (host) host.outerHTML = catHtml();\n}\nfunction catMutate', '''if (host) host.outerHTML = catHtml();
  if (cat.busy === "save") {
    const panel = document.getElementById("cat95");
    panel?.setAttribute("aria-busy","true");
    panel?.querySelectorAll("button,input,select").forEach(control=>control.disabled=true);
  }
}
function catMutate''')
    once('if (!t.closest || !t.closest("#cat95")) return;', '''if (!t.closest || !t.closest("#cat95")) return;
  if (cat.busy === "save") return;
  if (t.closest("[data-cat-reload]")) { cat.loaded=false; catRender(); return; }''')
    once('if (t.closest("[data-cat-discard]")) { cat.draft = null; cat.proposal = false; cat.edit = null; cat.msg = ""; catRender(); return; }','''if (t.closest("[data-cat-discard]")) { cat.draft = null; cat.proposal = false; cat.edit = null; cat.msg = ""; if (cat.conflict) { cat.loaded=false;cat.ready=false; } catRender(); return; }''')
    start=html.index('  if (t.closest("[data-cat-save]")) {');end=html.index('  if (t.closest("[data-cat-scan]"))',start)
    once(html[start:end],'  if (t.closest("[data-cat-save]")) { await catSave(); return; }\n')
    return html
