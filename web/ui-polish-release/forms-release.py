"""Presentation-only form and destructive-confirmation changes for verified live HTML."""
from pathlib import Path
import sys

STYLE = r"""
<style id="lifeos-release-forms">
:root{--lo-release-overlay:var(--surface-2,var(--os-panel-2,#242426))}
html[data-theme="light"]{--lo-release-overlay:var(--surface,#fff)}
html:not([data-theme="light"]) body .modal-wrap>.modal{background:var(--lo-release-overlay);box-shadow:none}
.lo-action-confirm{
  --lo-confirm-radius:var(--r-lg,22px);
  position:fixed;inset:0;margin:auto;padding:20px;box-sizing:border-box;
  width:min(440px,calc(100% - 24px));max-height:calc(100dvh - 24px);overflow:auto;
  color:var(--ink);background:var(--lo-release-overlay);
  border:1px solid var(--line);border-radius:var(--lo-confirm-radius);overscroll-behavior:contain
}
.lo-action-confirm::backdrop{background:#0009}
.lo-confirm-head,.lo-confirm-actions{display:flex;align-items:center;gap:8px}
.lo-confirm-head{justify-content:space-between}
.lo-confirm-actions{justify-content:flex-end;flex-wrap:wrap}
.lo-confirm-head h2{margin:0;font-size:1.15rem}
.lo-confirm-head button{flex:none}
.lo-action-confirm p{margin:8px 0 16px;overflow-wrap:anywhere;color:var(--ink-2,var(--ink))}
.lo-action-confirm button{min-height:44px;min-width:44px}
.lo-form-float{display:grid;position:relative}
:is(#entry-form,#life-form,#fd-form) .lo-form-float>input{min-height:50px!important;padding-block:21px 5px!important}
.lo-form-float>span{position:absolute;inset:5px 12px auto;color:var(--ink-2,var(--ink));font-size:11px;line-height:1.2;pointer-events:none}
.lo-form-float>input:placeholder-shown:not(:focus):not([aria-invalid])+span{top:50%;transform:translateY(-50%);font-size:inherit}
.lo-field-error{display:block;color:var(--neg-t,var(--ink));font-size:12px;line-height:1.4;margin-top:2px}
:is(#entry-form,#life-form,#fd-form,#os-routine-form) [aria-invalid=true]{border-color:var(--neg-t,var(--ink))}
@media(max-width:760px),(pointer:coarse){
  :is(#entry-form,#life-form,#fd-form,#os-routine-form) :is(input:not([type=hidden],[type=checkbox],[type=radio]),select,textarea){font-size:16px!important;min-height:44px}
  .modal :is(#entry-form,#life-form,#fd-form,#os-routine-form) :is(.form-actions,.os-form-actions){
    position:sticky;bottom:0;background:var(--lo-release-overlay);z-index:2;padding:8px 0 4px;flex-wrap:wrap
  }
  :is(#entry-form,#life-form,#fd-form,#os-routine-form) :is(.form-actions,.os-form-actions)>button{min-height:44px}
}
</style>
"""

SCRIPT = r"""
<script id="lifeos-release-confirm-forms">
function loConfirmAction(trigger, {title, detail, action, danger=true}) {
  if (typeof HTMLDialogElement === "undefined" || typeof HTMLDialogElement.prototype.showModal !== "function") {
    return Promise.resolve(window.confirm(title + "\n\n" + detail));
  }
  if (document.querySelector(".lo-action-confirm[open]")) return Promise.resolve(false);
  const el = document.createElement("dialog");
  el.className = "lo-action-confirm";
  el.setAttribute("aria-labelledby","lo-confirm-title");
  el.setAttribute("aria-describedby","lo-confirm-detail");
  el.innerHTML = '<header class="lo-confirm-head"><h2 id="lo-confirm-title"></h2><button class="ghost" type="button" aria-label="Chiudi conferma">×</button></header><p id="lo-confirm-detail"></p><form method="dialog" class="lo-confirm-actions"><button type="submit" class="ghost" value="cancel" autofocus>Annulla</button><button type="submit" value="accept"></button></form>';
  el.querySelector("h2").textContent=title;
  el.querySelector("p").textContent=detail;
  const accept=el.querySelector('[value="accept"]');
  accept.textContent=action;
  accept.className=danger?"danger":"save";
  el.querySelector('button[type="button"]').onclick=()=>el.close("cancel");
  return new Promise(resolve=>{
    el.addEventListener("close",()=>{
      const allowed=el.returnValue==="accept";
      el.remove();
      if(trigger?.isConnected) trigger.focus({preventScroll:true});
      resolve(allowed && (!trigger || trigger.isConnected));
    },{once:true});
    document.body.append(el);
    el.showModal();
  });
}
// Native dialog owns Escape and Tab while open; do not close/trap the editor behind it.
document.addEventListener("keydown",event=>{
  if ((event.key==="Escape"||event.key==="Tab") && document.querySelector(".lo-action-confirm[open]")) event.stopImmediatePropagation();
},true);
(() => {
  const selector="#entry-form,#life-form,#fd-form,#os-routine-form";
  const issueIds=new WeakMap(), pending=new WeakSet();
  let nextId=0;
  document.addEventListener("invalid",event=>{
    const field=event.target, form=field.closest(selector), label=field.closest("label");
    if(!form||!label) return;
    event.preventDefault();
    let id=issueIds.get(field), error=id&&document.getElementById(id);
    if(!error) {
      id="lo-field-error-"+(++nextId);
      error=document.createElement("span");
      error.id=id;
      error.className="lo-field-error";
      error.setAttribute("aria-hidden","true");
      label.append(error);
      issueIds.set(field,id);
      field.setAttribute("aria-invalid","true");
      field.setAttribute("aria-describedby",[field.getAttribute("aria-describedby"),id].filter(Boolean).join(" "));
    }
    const validity=field.validity;
    error.textContent=validity.badInput?"Inserisci un valore valido."
      :validity.valueMissing?({title:"Inserisci un titolo.",amount:"Inserisci l’importo.",name:"Inserisci il nome.",day:"Scegli una data.",time:"Scegli un orario.",label:"Inserisci un nome."}[field.name]||(field.tagName==="SELECT"?"Scegli un’opzione.":"Compila questo campo."))
      :field.validationMessage;
    if(!pending.has(form)) {
      pending.add(form);
      queueMicrotask(()=>{
        pending.delete(form);
        if(!field.isConnected)return;
        field.focus({preventScroll:true});
        field.scrollIntoView({block:"center"});
      });
    }
  },true);
  for(const name of ["input","change"]) document.addEventListener(name,event=>{
    const field=event.target,id=issueIds.get(field);
    if(!id||!field.validity.valid)return;
    document.getElementById(id)?.remove();
    issueIds.delete(field);
    field.removeAttribute("aria-invalid");
    const remaining=(field.getAttribute("aria-describedby")||"").split(/\s+/).filter(item=>item&&item!==id);
    if(remaining.length)field.setAttribute("aria-describedby",remaining.join(" "));
    else field.removeAttribute("aria-describedby");
  });
})();
</script>
"""


def transform(html):
    def edit(old, new):
        nonlocal html
        if html.count(old) != 1:
            raise ValueError(f"Expected exactly one live form anchor: {old[:125]!r}")
        html = html.replace(old, new, 1)

    edit("      document.addEventListener(\"click\", (e) => {\n        const el = e.target.closest(\n          \"[data-life-reorder]", "      document.addEventListener(\"click\", async (e) => {\n        const el = e.target.closest(\n          \"[data-life-reorder]")
    edit('if (!confirm("Eliminare questa voce e le sue spunte?")) return;',
         'const habit=life.data.routines.find(r=>Number(r.id)===Number(el.dataset.lifeRoutineDelete));\n          if (!await loConfirmAction(el,{title:"Eliminare la routine?",detail:`«${habit?.title||"Questa routine"}» e le sue spunte verranno eliminate.`,action:"Elimina routine"})) return;')
    edit('if (confirm("Eliminare tutte le completate di questa categoria?"))',
         'if (await loConfirmAction(el,{title:"Eliminare le attività completate?",detail:`Verranno eliminate tutte le attività completate in «${life.data.categories.find(c=>c.key===el.dataset.lifeDeleteCompleted)?.label||"questa categoria"}».`,action:"Elimina completate"}))')
    edit('if (confirm("Eliminare questa attività?")) {',
         'const task=life.data.tasks.find(t=>Number(t.id)===Number(el.dataset.lifeDeleteTask));\n          if (await loConfirmAction(el,{title:"Eliminare l’attività?",detail:`«${task?.title||"Questa attività"}» verrà rimossa dall’elenco e dal calendario se pianificata.`,action:"Elimina attività"})) {')
    edit('!confirm("Eliminare solo questa occorrenza?")',
         '!await loConfirmAction(el,{title:"Eliminare questa occorrenza?",detail:`Verrà eliminata solo l’occorrenza del ${osDate(day)}. Le altre ricorrenze resteranno nel calendario.`,action:"Elimina occorrenza"})')
    edit('if (confirm("Eliminare questo evento e tutte le sue ricorrenze?")) {',
         'const event=[...life.data.events,...(life.data.upcomingEvents||[])].find(item=>Number(item.id)===Number(el.dataset.lifeDeleteEvent));\n          if (await loConfirmAction(el,{title:"Eliminare l’evento?",detail:`«${event?.title||"Questo evento"}» e tutte le sue eventuali ricorrenze verranno eliminate.`,action:"Elimina evento"})) {')

    edit('const form = t.closest("form"), err = form.querySelector("[data-fd-err]");\n    if (!confirm("Eliminare questo pasto? Verrà tolto anche da Apple Salute sull\'iPhone.")) return;\n    try { await workerRequest("deleteFoodDiaryEntry", [fd.editing.id, Date.now()]);',
         'const form = t.closest("form"), err = form.querySelector("[data-fd-err]"), meal=fd.editing;\n    if (!await loConfirmAction(t.closest("[data-fd-delete]"),{title:"Eliminare il pasto?",detail:`«${meal.name||"Questo pasto"}» verrà rimosso dal diario e anche da Apple Salute sull’iPhone.`,action:"Elimina pasto"})) return;\n    try { await workerRequest("deleteFoodDiaryEntry", [meal.id, Date.now()]);')

    pos=html.index('const del = e.target.closest("[data-delete-movement]");')
    begin=html.rfind('document.addEventListener("click", ',0,pos)
    mark='document.addEventListener("click", (e) => {'
    if html.startswith(mark,begin):
        html=html[:begin]+html[begin:].replace(mark,'document.addEventListener("click", async (e) => {',1)
    elif not html.startswith('document.addEventListener("click", async (e) => {',begin):
        raise ValueError("Unexpected finance click listener")
    edit('''            confirm(
              "Eliminare definitivamente «" +
                item.name +
                "» (" +
                exactEuro(item.amount) +
                ")? Se è un trasferimento creato nell’app, verrà eliminata anche la riga speculare.",
            )''','''            await loConfirmAction(del,{
              title:"Eliminare il movimento?",
              detail:`«${item.name}» (${exactEuro(item.amount)}) verrà eliminato definitivamente. Se è un trasferimento creato nell’app, verrà eliminata anche la riga speculare.`,
              action:"Elimina movimento",
            })''')
    edit('''            confirm(
              remove
                ? "Eliminare definitivamente la voce?"
                : "Annullare questa pianificazione? Eventuali pagamenti restano nei Movimenti.",
            )''','''            await loConfirmAction(cancel,remove
              ? {title:"Eliminare la voce?",detail:"La voce verrà eliminata definitivamente.",action:"Elimina voce"}
              : {title:"Annullare la pianificazione?",detail:"Eventuali pagamenti restano nei Movimenti.",action:"Annulla pianificazione",danger:false})''')
    edit('if (!items.length || !confirm(`Eliminare per sempre ${items.length} elementi di Cestino e Archivio? Non si può annullare.`)) return;',
         'if (!items.length || !await loConfirmAction(p,{title:"Svuotare Cestino e Archivio?",detail:`${items.length} elementi verranno eliminati definitivamente. L’operazione non si può annullare.`,action:"Elimina definitivamente"})) return;')
    edit('if (!confirm("Eliminare il promemoria di «" + h.title + "»?")) return;',
         'if (!await loConfirmAction(t.closest("[data-ah-del]"),{title:"Eliminare il promemoria?",detail:`Non riceverai più il promemoria di «${h.title}».`,action:"Elimina promemoria"})) return;')

    for token, maxlength in [("ev",140),("t",160)]:
        before=f'<label class="wide">Titolo *<input name="title" maxlength="{maxlength}" required value="${{osSafe({token}?.title || "")}}"></label>'
        after=f'<label class="wide"><span class="lo-form-float"><input name="title" maxlength="{maxlength}" required placeholder=" " value="${{osSafe({token}?.title || "")}}"><span>Titolo *</span></span></label>'
        edit(before,after)
    edit('<label class="wide">Nome<input name="name" value="${nbE(x.name)}" maxlength="160" placeholder="Facoltativo"></label>',
         '<label class="wide"><span class="lo-form-float"><input name="name" value="${nbE(x.name)}" maxlength="160" placeholder=" "><span>Nome (facoltativo)</span></span></label>')
    edit('        const mandatory = !["note", "paidDate"].includes(name);\n        return (',
         '        const mandatory = !["note", "paidDate"].includes(name);\n        if (type === "text" && name === "name") return `<label class="${cls}"><span class="lo-form-float"><input name="name" type="text" placeholder=" " value="${escapeHtml(value)}" ${extra} required><span>${title} *</span></span></label>`;\n        return (')
    edit('''        const formMessage = form.querySelector(".os-form-error");
        if (!form.reportValidity()) {
          if (formMessage) {
            formMessage.textContent = "Completa i campi indicati con *.";
            formMessage.classList.remove("hidden");
          }
          return;
        }''','''        if (!form.reportValidity()) return;''')
    edit('''      document.addEventListener("invalid", (e) => {
        if (!e.target.closest("#entry-form")) return;
        const box = document.getElementById("finance-form-error");
        if (!box) return;
        const label = e.target.closest("label")?.childNodes[0]?.textContent?.trim() || "Campo";
        box.textContent = label + ": " + e.target.validationMessage;
        box.classList.remove("hidden");
        e.target.scrollIntoView({block:"center"});
      }, true);
''','')
    edit('if (!e.target.closest(".modal-wrap")) lastOutsideFocus = e.target;',
         'if (!e.target.closest(".modal-wrap,dialog")) lastOutsideFocus = e.target;')
    edit("</body>",STYLE+SCRIPT+"\n</body>")
    return html


if __name__ == "__main__":
    src,dest=map(Path,sys.argv[1:])
    dest.write_text(transform(src.read_text()))
