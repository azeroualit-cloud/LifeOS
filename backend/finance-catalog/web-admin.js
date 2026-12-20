/** Offline Admin panel. The caller supplies an isolated RPC, not production credentials. */
function mountCatalogAdmin(host,io,accept){
  const root=document.createElement("section");
  root.className="card pad adm-wide";root.id="finance-catalog-stage";
  root.innerHTML=`<div class="card-title"><h2>Catalogo condiviso · prova</h2></div>
    <p>Le modifiche non riscrivono i movimenti. Il nome storico resta associato alla stessa voce.</p>
    <form><label>Voce<select name="entry" required></select></label>
    <label>Operazione<select name="action"><option value="rename">Rinomina</option><option value="move">Cambia gruppo</option><option value="archive">Archivia</option><option value="restore">Riattiva</option></select></label>
    <label data-field="label">Nuovo nome<input name="label" maxlength="60"></label>
    <label data-field="group" hidden>Nuovo gruppo<select name="group"></select></label>
    <label data-field="target" hidden>Suggerimenti futuri<select name="target"></select></label>
    <button type="submit">Verifica impatto</button>
    <button type="button" data-confirm hidden>Conferma modifica</button>
    <button type="button" data-undo disabled>Annulla ultima modifica</button>
    <button type="button" data-reload>Ricarica catalogo</button>
    </form><p aria-live="polite" role="status" data-status></p>`;
  host.replaceChildren(root);
  const form=root.querySelector("form"),f=form.elements,status=root.querySelector("[data-status]");
  const confirm=root.querySelector("[data-confirm]"),undo=root.querySelector("[data-undo]");
  let snap=null,pending=null,busy=false;
  const opt=(value,label)=>Object.assign(document.createElement("option"),{value,textContent:label});
  const clear=()=>{pending=null;confirm.hidden=true;confirm.disabled=true;};
  const actionFields=()=>{
    const a=f.action.value,c=snap?.doc.categories.find(x=>x.id===f.entry.value);
    for(const [name,on] of [["label",a==="rename"],["group",a==="move"],["target",a==="archive"]])
      root.querySelector('[data-field="'+name+'"]').hidden=!on;
    if(!c)return;
    const g=snap.doc.groups.filter(g=>g.kind===c.kind);
    f.group.replaceChildren(...g.map(x=>opt(x.id,x.label)));f.group.value=c.groupId;
    f.target.replaceChildren(opt("","Da classificare"),...snap.doc.categories.filter(x=>x.kind===c.kind&&x.active&&x.id!==c.id).map(x=>opt(x.id,x.label)));
    f.label.value=c.label;
  };
  const show=result=>{
    const checked=validateCatalog(structuredClone(result.doc));
    if(!accept(result))throw Error("Risposta più vecchia della versione locale.");
    const id=f.entry.value;
    snap={...result,doc:checked};clear();
    f.entry.replaceChildren(...checked.categories.map(x=>opt(x.id,x.label+(x.active?"":" (archiviata)"))));
    if(checked.categories.some(x=>x.id===id))f.entry.value=id;
    undo.disabled=!result.canUndo;actionFields();
  };
  const exec=async fault=>{
    if(busy)return;
    busy=true;form.setAttribute("aria-busy","true");
    try{await fault();}catch(e){clear();status.textContent=e.message;}finally{busy=false;form.removeAttribute("aria-busy");}
  };
  f.entry.addEventListener("change",()=>{clear();actionFields();status.textContent="";});
  f.action.addEventListener("change",()=>{clear();actionFields();status.textContent="";});
  form.addEventListener("input",()=>{clear();status.textContent="";});
  form.addEventListener("submit",e=>{
    e.preventDefault();exec(async()=>{
      if(!snap||!f.entry.value)return;
      const o={op:f.action.value,id:f.entry.value};
      if(o.op==="rename")o.label=f.label.value;
      if(o.op==="move")o.groupId=f.group.value;
      if(o.op==="archive"&&f.target.value)o.redirectTo=f.target.value;
      const signature=JSON.stringify(o),rev=snap.revision;
      const preview=await io.preview(rev,[o]);
      if(JSON.stringify({...o,id:f.entry.value,op:f.action.value})!==signature||
        (o.op==="rename"&&o.label!==f.label.value)||(o.op==="move"&&o.groupId!==f.group.value)||
        (o.op==="archive"&&(o.redirectTo||"")!==f.target.value))return;
      if(!preview.changes.length){status.textContent="Nessuna modifica.";return;}
      pending={op:o,rev};confirm.hidden=false;confirm.disabled=false;
      status.textContent=`Movimenti riscritti: ${preview.rewrittenMovements}. Regole collegate: ${preview.changes[0].ruleCount}. Nessuna modifica ancora salvata.`;
    });
  });
  confirm.onclick=()=>exec(async()=>{
    if(!pending)return;
    const {rev,op}=pending;
    show(await io.commit(rev,[op]));
    status.textContent="Catalogo aggiornato. Nessun movimento riscritto.";
  });
  undo.onclick=()=>exec(async()=>{
    show(await io.undo(snap.revision));status.textContent="Versione precedente ripristinata.";
  });
  const reload=()=>exec(async()=>{show(await io.read());status.textContent="Catalogo caricato.";});
  root.querySelector("[data-reload]").onclick=reload;
  reload();
}
