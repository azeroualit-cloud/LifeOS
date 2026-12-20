/** Stage Admin panel. The caller supplies an isolated RPC, not production credentials. */
function mountCatalogAdmin(host,io,accept){
  const root=document.createElement("section");
  root.className="card pad adm-wide";root.id="finance-catalog-stage";
  root.innerHTML=`<div class="card-title"><h2>Catalogo condiviso · prova</h2></div>
    <p>Le modifiche non riscrivono i movimenti. Il nome storico resta associato alla stessa voce.</p>
    <form><label>Operazione<select name="action"><option value="rename">Rinomina</option><option value="move">Cambia gruppo</option><option value="archive">Archivia</option><option value="restore">Riattiva</option>
      <option value="addGroup">Nuovo gruppo</option><option value="renameGroup">Rinomina gruppo</option><option value="add">Nuova voce</option><option value="setRule">Aggiungi o modifica regola</option><option value="removeRule">Rimuovi regola</option></select></label>
    <label data-field="entry">Voce<select name="entry"></select></label>
    <label data-field="label">Nuovo nome<input name="label" maxlength="60"></label>
    <label data-field="kind" hidden>Tipo<select name="kind"><option value="expense">Uscite</option><option value="income">Entrate</option></select></label>
    <label data-field="group" hidden>Gruppo<select name="group"></select></label>
    <label data-field="target" hidden>Suggerimenti futuri<select name="target"></select></label>
    <label data-field="rule" hidden>Regola<select name="rule"></select></label>
    <label data-field="phrase" hidden>Parola o frase<input name="phrase" maxlength="60"></label>
    <label data-field="ruleCategory" hidden>Suggerisci la voce<select name="ruleCategory"></select></label>
    <button type="submit">Verifica impatto</button>
    <button type="button" data-confirm hidden>Conferma modifica</button>
    <button type="button" data-undo disabled>Annulla ultima modifica</button>
    <button type="button" data-reload>Ricarica catalogo</button>
    </form><p aria-live="polite" role="status" data-status></p>`;
  host.replaceChildren(root);
  const form=root.querySelector("form"),f=form.elements,status=root.querySelector("[data-status]");
  const confirm=root.querySelector("[data-confirm]"),undo=root.querySelector("[data-undo]");
  let snap=null,pending=null,busy=false,edits=0;
  const opt=(value,label)=>Object.assign(document.createElement("option"),{value,textContent:label});
  const clear=()=>{pending=null;confirm.hidden=true;confirm.disabled=true;};
  const options=(select,items,mapping,prefer=select.value)=>{
    select.replaceChildren(...items.map(mapping));
    if([...select.options].some(o=>o.value===prefer))select.value=prefer;
  };
  const actionFields=()=>{
    const a=f.action.value,existing=["rename","move","archive","restore"].includes(a);
    const show={entry:existing,label:["rename","add","addGroup","renameGroup"].includes(a),kind:["add","addGroup","renameGroup"].includes(a),group:["move","add","renameGroup"].includes(a),target:a==="archive",rule:["setRule","removeRule"].includes(a),phrase:a==="setRule",ruleCategory:a==="setRule"};
    for(const [name,on] of Object.entries(show)){
      root.querySelector('[data-field="'+name+'"]').hidden=!on;f[name].disabled=!on;
    }
    const c=snap?.doc.categories.find(x=>x.id===f.entry.value);
    const g=snap?.doc.groups.filter(g=>g.kind===(existing?c?.kind:f.kind.value))??[];
    options(f.group,g,x=>opt(x.id,x.label),a==="move"?c?.groupId:f.group.value);
    if(a==="rename")f.label.value=c?.label??"";
    if(a==="renameGroup")f.label.value=g.find(x=>x.id===f.group.value)?.label??"";
    if(a==="add"||a==="addGroup")f.label.value="";
    if(a==="archive")options(f.target,[{id:"",label:"Da classificare"},...snap.doc.categories.filter(x=>x.kind===c?.kind&&x.active&&x.id!==c?.id)],x=>opt(x.id,x.label),c?.redirectTo??"");
    const rules=snap?.doc.rules??[];
    if(a==="setRule"||a==="removeRule"){
      options(f.rule,a==="setRule"?[{id:"",phrase:"Nuova regola"},...rules]:rules,x=>opt(x.id,x.phrase));
      if(a==="setRule"){
        const r=rules.find(x=>x.id===f.rule.value);
        f.phrase.value=r?.phrase??"";
        options(f.ruleCategory,snap.doc.categories.filter(x=>x.kind==="expense"&&x.active),x=>opt(x.id,x.label),r?.categoryId);
      }
    }
  };
  const show=result=>{
    const checked=validateCatalog(structuredClone(result.doc));
    if(!accept(result))throw Error("Risposta più vecchia della versione locale.");
    snap={...result,doc:checked};clear();
    options(f.entry,checked.categories,x=>opt(x.id,x.label+(x.active?"":" (archiviata)")));
    undo.disabled=!result.canUndo;actionFields();
  };
  const exec=async fault=>{
    if(busy)return;
    busy=true;form.setAttribute("aria-busy","true");
    try{await fault();}catch(e){clear();status.textContent=e.message;}finally{busy=false;form.removeAttribute("aria-busy");}
  };
  const changed=()=>{edits++;clear();status.textContent="";};
  form.addEventListener("input",changed);
  for(const key of ["entry","action","kind","group","rule"])f[key].addEventListener("change",()=>{
    if(key!=="group"||f.action.value==="renameGroup")actionFields();
    changed();
  });
  const newId=prefix=>prefix+"-"+crypto.randomUUID();
  form.addEventListener("submit",e=>{
    e.preventDefault();exec(async()=>{
      if(!snap)return;
      const a=f.action.value;
      const o={op:a,id:f.entry.value};
      if(a==="rename")o.label=f.label.value;
      if(a==="move")o.groupId=f.group.value;
      if(a==="archive"&&f.target.value)o.redirectTo=f.target.value;
      if(a==="addGroup")Object.assign(o,{id:newId("group"),label:f.label.value,kind:f.kind.value});
      if(a==="renameGroup")Object.assign(o,{id:f.group.value,label:f.label.value});
      if(a==="add")Object.assign(o,{id:newId("category"),label:f.label.value,groupId:f.group.value});
      if(a==="setRule")Object.assign(o,{id:f.rule.value||newId("rule"),categoryId:f.ruleCategory.value,phrase:f.phrase.value});
      if(a==="removeRule")o.id=f.rule.value;
      const rev=snap.revision,epoch=edits;
      const preview=await io.preview(rev,[o]);
      if(epoch!==edits)return;
      const changes=[...preview.changes,...preview.groupChanges,...preview.ruleChanges];
      if(!changes.length){status.textContent="Nessuna modifica.";return;}
      pending={op:o,rev};confirm.hidden=false;confirm.disabled=false;
      status.textContent=`Movimenti riscritti: ${preview.rewrittenMovements}. Regole collegate: ${preview.changes[0]?.ruleCount??preview.ruleChanges.length}. Nessuna modifica ancora salvata.`;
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
