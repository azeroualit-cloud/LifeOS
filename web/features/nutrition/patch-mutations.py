"""Guard exact mutation seams after diary modules are composed; no network."""
def patch(page):
    def change(old,new,count=1):
        nonlocal page
        if page.count(old)!=count:
            raise ValueError('Unexpected diary mutation seam: '+old)
        page=page.replace(old,new)
    change('''    const r = await workerRequest("saveFoodDiaryEntry", [entry]);
    if (!r.saved) err.textContent = "Il pasto è stato cambiato su un altro dispositivo: ricarico la versione più recente.";
    fd.entries = null; closeDialog(); fdLoad();''','''    if (old) entry.expectRevision = LifeCore.expectedDiaryRevision(old);
    const r = await workerRequest("saveFoodDiaryEntry", [entry]);
    LifeCore.requireDiaryAcknowledgement(r, "saved");
    fd.entries = null; closeDialog(); fdLoad();''')
    change('''    try { await workerRequest("deleteFoodDiaryEntry", [meal.id, Date.now()]); fd.entries = null; closeDialog(); fdLoad(); }''','''    try {
      const result = await workerRequest("deleteFoodDiaryEntry", [meal.id, Date.now(), LifeCore.expectedDiaryRevision(meal)]);
      LifeCore.requireDiaryAcknowledgement(result, "deleted");
      fd.entries = null; closeDialog(); fdLoad();
    }''')
    change('''  return { ...result, id: entry.id };''','''  LifeCore.requireDiaryAcknowledgement(result, "saved");
  const undo = LifeCore.diaryUndoToken(entry, result);
  return { ...result, id: undo?.id || entry.id, undo };''')
    change('n98.undo = r.id;', 'n98.undo = r.undo;',2)
    change('''    const res = await workerRequest("saveFoodDiaryEntry", [entry]);
    if (!res.saved) n98.msg = "La voce è cambiata su un altro dispositivo: ricarico.";''','''    entry.expectRevision = LifeCore.expectedDiaryRevision(e);
    const res = await workerRequest("saveFoodDiaryEntry", [entry]);
    LifeCore.requireDiaryAcknowledgement(res, "saved");''')
    change('''  const id = n98.undo; if (!id) return;
  n98.undo = null; n98.msg = "Annullato.";
  try { await workerRequest("deleteFoodDiaryEntry", [id, Date.now()]); } catch (e) { n98.msg = String(e.message || e); }''','''  const token = n98.undo; if (!token) return;
  n98.undo = null; n98.msg = "Annullamento in corso.";
  try {
    const result = await workerRequest("deleteFoodDiaryEntry", [token.id, Date.now(), LifeCore.expectedDiaryRevision(token)]);
    LifeCore.requireDiaryAcknowledgement(result, "deleted");
    n98.msg = "Annullato.";
  } catch (e) { n98.msg = String(e.message || e); }''')
    change('n98.busy = true; n98.msg = ""; renderNutrition();\n  try {\n    const r = await n98SaveEntry','n98.busy = true; n98.msg = ""; n98.undo = null; renderNutrition();\n  try {\n    const r = await n98SaveEntry')
    # Refresh the diary on mutation failure; the open dialog/draft stays intact.
    change('''  } catch (e) { err.textContent = String(e.message || e); }
}
document.addEventListener("click", async (e) => {''','''  } catch (e) { err.textContent = String(e.message || e); fd.entries = null; fdLoad(); }
}
document.addEventListener("click", async (e) => {''')
    change('''    catch (x) { err.textContent = String(x.message || x); }
  }
});
document.addEventListener("change", (e) => {''','''    catch (x) { err.textContent = String(x.message || x); fd.entries = null; fdLoad(); }
  }
});
document.addEventListener("change", (e) => {''')
    change('''async function n98SaveEntry(f, qty, unit, time) {
  const amount = n98Amount(f, qty, unit);
  const at = fdRomeIso(fd.day || fdRomeDay(), time);
  const entry = LifeCore.createDiaryRow(f, qty, unit, at, amount, fdAppEntry(f, amount.base, amount, {}));''','''const n98DiaryStorage={getItem:k=>sessionStorage.getItem(k),setItem:(k,v)=>sessionStorage.setItem(k,v),removeItem:k=>sessionStorage.removeItem(k)};
const n98SingleCreate = LifeCore.createReloadDiaryAdder(n98DiaryStorage);
function n98CreateDiaryAttempt(f,qty,unit,day,time) {
  const amount=n98Amount(f,qty,unit), at=fdRomeIso(day,time);
  return LifeCore.createDiaryRow(f,qty,unit,at,amount,fdAppEntry(f,amount.base,amount,{}));
}
async function n98SaveEntry(f, qty, unit, time, single=false) {
  const makeEntry = () => n98CreateDiaryAttempt(f,qty,unit,fd.day||fdRomeDay(),time);
  if (single) return n98SingleCreate(JSON.stringify([fd.day,f.id,qty,unit]),fd.day,makeEntry,workerRequest);
  const entry = makeEntry();''')
    change('n98SaveEntry(f, qty, n98.unit, n98DefaultTime())','n98SaveEntry(f, qty, n98.unit, n98DefaultTime(),true)')
    change('n98SaveEntry(f, qty, unit, fd.day === fdRomeDay() ? n98Now() : "13:00")','n98SaveEntry(f, qty, unit, fd.day === fdRomeDay() ? n98Now() : "13:00",true)')
    # Keep one page-local stack intent with per-item exact acknowledgement.
    start=page.index('async function n98LogStack(id, time) {')
    end=page.index('/** Inline quantity change of a diary row:',start)
    page=page[:start]+'''const n98StackLogger=LifeCore.createStackLogger(n98DiaryStorage);
function n98SinglePendingNotice(){return n98SingleCreate.hasPending()?`<p class="n98-msg" role="status">Tentativo alimentare non confermato. Controlla il diario. <button type="button" class="n98-link" data-n98-single-close ${n98.busy?"disabled":""}>Chiudi tentativo</button></p>`:"";}
async function n98CloseSingle(trigger){if(n98.busy||!await loConfirmAction(trigger,{title:"Chiudere il tentativo?",detail:"Le voci eventualmente ricevute restano nel diario. Nessun invio o annullamento. Controlla prima il diario per evitare doppioni.",action:"Chiudi tentativo",danger:false}))return;if(n98SingleCreate.close())renderNutrition();}
function n98StackPendingNotice() {
  const p=n98StackLogger.pending();
  return p?`<p class="n98-msg" role="status">${nbE(p.name)} · ${p.confirmed}/${p.total} ${p.reloaded?"ricevute verificate":"confermati"} · ${nbE(p.day)}. <button type="button" class="n98-link" data-n98-stack-close ${n98.busy?"disabled":""}>Chiudi tentativo</button></p>`:"";
}
async function n98CloseStack(trigger) {
  if(n98.busy||!n98StackLogger.pending())return;
  if(!await loConfirmAction(trigger,{title:"Chiudere il tentativo?",detail:"Le voci confermate e quelle eventualmente ricevute restano nel diario. Non verrà inviato né eliminato nulla. Controlla il diario prima di iniziare una nuova stack.",action:"Chiudi tentativo",danger:false}))return;
  if(n98StackLogger.close()){n98.msg="Tentativo chiuso. Nessuna voce eliminata. Controlla il diario prima di registrare di nuovo.";n98.skip={};renderNutrition();}
}
function n98StackMakeEntry(it,day,time) {
  const f=(nb.foods||[]).find(x=>x.id===it.foodID); if(!f)return null;
  return n98CreateDiaryAttempt(f,Number(it.quantity)||1,n98SupUnit(f),day,time);
}
async function n98LogStack(id, time, all=false) {
  if(n98.busy)return;
  const s=(n98.stacks||[]).find(x=>x.id===id); if(!s)return;
  if(all&&!n98StackLogger.pending())n98.skip={};
  const items=s.items.filter(it=>!n98.skip[s.id+":"+it.foodID]);
  if(!items.length)return;
  const key=JSON.stringify([id,fd.day,n98.time||null,n98.meal||null,items.map(it=>[it.foodID,it.quantity])]);
  n98.busy=true; n98.msg=""; n98.undo=null; renderNutrition();
  try {
    const r=await n98StackLogger.run({id,name:s.name,day:fd.day,key,time:time||n98DefaultTime(),items,makeEntry:n98StackMakeEntry,request:workerRequest});
    n98.msg=r.recovered?`${s.name}: ${r.ok}/${r.total} ricevute esatte verificate. Nessun nuovo invio.`+(r.verified.length?` Verificate: ${r.verified.join(", ")}.`:"")+(r.complete?"":` Da controllare nel diario: ${r.unverified.join(", ")}.`):`${s.name}: registrati ${r.ok} integratori`+(r.missing.length?` · non trovati: ${r.missing.join(", ")}`:"")+(r.failed.length?` · non confermati: ${r.failed.join(", ")}`:"")+(r.complete?".":". Riprova solo i non confermati.");
    if(r.complete)n98.skip={};
  } catch(e) {n98.msg=String(e.message||e);}
  finally {n98.busy=false;fd.entries=null;fd.week = null;n98.usageStale=true;fdLoad();n98LoadUsage();renderNutrition();}
}
''' + page[end:]
    change('if ((x = d("[data-n98-stackgo]"))) { n98.skip = {}; return n98LogStack(x.dataset.n98Stackgo, fd.day === fdRomeDay() ? n98Now() : "08:00"); }','if ((x = d("[data-n98-stackgo]"))) return n98LogStack(x.dataset.n98Stackgo, fd.day === fdRomeDay() ? n98Now() : "08:00",true);')
    change('${done ? "Registra di nuovo" : "Registra la stack"}','${n98StackLogger.pending()?.id===s.id&&n98StackLogger.pending()?.day===fd.day?"Riprova non confermati":done ? "Registra di nuovo" : "Registra la stack"}')
    change('Registra ${on} ${on === 1 ? "integratore" : "integratori"}</button></div>','${n98StackLogger.pending()?.id===s.id&&n98StackLogger.pending()?.day===fd.day?"Riprova non confermati":`Registra ${on} ${on === 1 ? "integratore" : "integratori"}`}</button></div>')
    change('if (d("[data-n98-undo]")) return n98Undo();','if ((x=d("[data-n98-single-close]"))) return n98CloseSingle(x);\n  if ((x=d("[data-n98-stack-close]"))) return n98CloseStack(x);\n  if (d("[data-n98-undo]")) return n98Undo();')
    change('${n98Top()}${nb.error','${n98Top()}${n98SinglePendingNotice()}${n98StackPendingNotice()}${nb.error')
    change('${msg}${n98Aggiungi(list)}</div>','${msg}${n98SinglePendingNotice()}${n98StackPendingNotice()}${n98Aggiungi(list)}</div>')
    return page
