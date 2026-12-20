/** Finance taxonomy: identity, immutable legacy interchange value, and visual label are separate.
 * Built-in roles remain compatibility anchors; no catalog operation writes a movement.
 */
const ID = /^[a-z][a-z0-9._-]{0,63}$/;
const isId = v => typeof v === "string" && ID.test(v);
const KINDS = new Set(["expense", "income"]);
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const valid = (yes, message) => { if (!yes) fail("invalid_catalog", message); };
const norm = v => String(v ?? "").normalize("NFC").trim().replace(/\s+/gu," ").toLocaleLowerCase("it-IT");
const phraseKey = v => norm(v).replace(/[^\p{L}\p{N}]+/gu," ").trim();
const cleanLabel = s => {
  valid(typeof s === "string" && s.length <= 60 && !/[\p{Cc}\p{Cf}]/u.test(s) && norm(s), "Nome non valido.");
  return s.normalize("NFC").trim().replace(/\s+/gu," ");
};
const visible = x => x.active === true;
const at = (xs,id) => xs.find(x=>x.id===id);
export function validateCatalog(doc) {
  valid(doc?.schema === 1 && Array.isArray(doc.groups) && Array.isArray(doc.categories) && Array.isArray(doc.rules), "Catalogo non valido.");
  valid(doc.groups.length<=100 && doc.categories.length<=400 && doc.rules.length<=400, "Catalogo troppo grande.");
  const ids=new Set(), stored=new Set(), labels=new Set(), groups=new Set(), roles=new Set(), keywords=new Set();
  for(const g of doc.groups){
    valid(isId(g.id) && !ids.has(g.id) && KINDS.has(g.kind), "Gruppo non valido.");
    const key=g.kind+"\0"+norm(cleanLabel(g.label));valid(!groups.has(key),"Nome gruppo già usato.");
    groups.add(key);ids.add(g.id);
  }
  for(const c of doc.categories){
    const g=at(doc.groups,c.groupId);
    valid(isId(c.id) && !ids.has(c.id) && g && c.kind===g.kind && typeof c.active==="boolean", "Voce o gruppo non valido.");
    ids.add(c.id);
    const key=c.kind+"\0"+norm(cleanLabel(c.legacy));
    valid(!stored.has(key),"Valore storico già collegato a un'altra voce.");stored.add(key);
    const label=c.groupId+"\0"+norm(cleanLabel(c.label));
    if(c.active){valid(!labels.has(label),"Nome già usato nel gruppo.");labels.add(label);}
    if(c.role){valid(isId(c.role)&&!roles.has(c.role)&&c.active,"Ruolo di sistema non valido.");roles.add(c.role);}
    valid(!c.redirectTo || (!c.active && c.redirectTo!==c.id), "Sostituzione non valida.");
  }
  for(const c of doc.categories) if(c.redirectTo) {
    const target=at(doc.categories,c.redirectTo);
    valid(target?.active && target.kind===c.kind,"La sostituta deve essere attiva e dello stesso tipo.");
  }
  for(const r of doc.rules){
    const keyword=phraseKey(cleanLabel(r.phrase)), target=at(doc.categories,r.categoryId);
    valid(isId(r.id)&&!ids.has(r.id)&&target?.kind==="expense"&&keyword&&!keywords.has(keyword),"Regola duplicata o non valida.");
    ids.add(r.id);keywords.add(keyword);
  }
  return doc;
}
/** Historical lookup never follows a redirect: old reports do not silently relabel archived records. */
export function historicalCategory(doc,legacy,kind) {
  const clean=typeof legacy==="string"?legacy:"";
  return doc.categories.find(c=>c.kind===kind&&norm(c.legacy)===norm(clean)) ?? null;
}
export function catalogChoices(doc,kind){
  return doc.groups.filter(g=>g.kind===kind).map(group=>({...group,items:doc.categories.filter(c=>c.groupId===group.id&&visible(c))})).filter(g=>g.items.length);
}
export function destination(doc,id){
  const c=at(doc.categories,id);return c?.active?c:c?.redirectTo?at(doc.categories,c.redirectTo):null;
}
export function suggestCategory(doc,text,{manual=false,legacySuggestion=null}={}){
  if(manual)return {status:"manual"};
  const words=" "+phraseKey(text)+" ";
  const hits=doc.rules.filter(r=>words.includes(" "+phraseKey(r.phrase)+" "));
  if(!hits.length){
    const legacy=legacySuggestion?historicalCategory(doc,legacySuggestion,"expense"):null;
    const target=legacy?destination(doc,legacy.id):null;
    return target?{status:"suggest",categoryId:target.id}:{status:"review"};
  }
  // Most specific phrase first by word count (e.g. «amazon prime» ahead of «amazon»). Equal matches only resolve if they agree.
  const length=Math.max(...hits.map(r=>phraseKey(r.phrase).split(" ").length));
  const targets=hits.filter(r=>phraseKey(r.phrase).split(" ").length===length).map(r=>destination(doc,r.categoryId)?.id??null);
  return targets[0]&&targets.every(id=>id===targets[0])?{status:"suggest",categoryId:targets[0]}:{status:"review"};
}
export function applyCatalogOps(base,ops){
  valid(Array.isArray(ops)&&ops.length>0&&ops.length<=50,"Nessuna modifica o troppe modifiche.");
  const out=structuredClone(validateCatalog(base));
  for(const o of ops){
    valid(o&&isId(o.id),"Identificativo non valido.");
    const c=at(out.categories,o.id), group=at(out.groups,o.id), rule=at(out.rules,o.id);
    switch(o.op){
      case "renameGroup": valid(group,"Gruppo non trovato.");group.label=cleanLabel(o.label);break;
      case "addGroup": valid(!group&&!c&&!rule&&KINDS.has(o.kind),"Impossibile creare il gruppo.");out.groups.push({id:o.id,label:cleanLabel(o.label),kind:o.kind});break;
      case "rename": valid(c,"Voce non trovata.");c.label=cleanLabel(o.label);break;
      case "move": valid(c&&at(out.groups,o.groupId)?.kind===c.kind,"Il gruppo non è compatibile.");c.groupId=o.groupId;break;
      case "add": {
        const g=at(out.groups,o.groupId);valid(g&&!c&&!group&&!rule,"Impossibile creare la voce.");
        const label=cleanLabel(o.label);
        out.categories.push({id:o.id,label,groupId:g.id,kind:g.kind,legacy:label,active:true});break;
      }
      case "archive":
        valid(c&&!c.role,"Questa voce ha un ruolo di sistema e non può essere archiviata.");
        c.active=false;
        if(o.redirectTo) c.redirectTo=o.redirectTo;else delete c.redirectTo;
        break;
      case "restore":
        valid(c,"Voce non trovata.");c.active=true;delete c.redirectTo;break;
      case "setRule":
        valid(!group&&!c,"Identificativo già usato.");
        if(rule) {rule.phrase=cleanLabel(o.phrase);rule.categoryId=o.categoryId;}
        else out.rules.push({id:o.id,phrase:cleanLabel(o.phrase),categoryId:o.categoryId});
        break;
      case "removeRule": valid(rule,"Regola non trovata.");out.rules=out.rules.filter(r=>r!==rule);break;
      default: fail("invalid_catalog","Operazione non supportata.");
    }
  }
  return validateCatalog(out);
}
export function previewCatalogOps(base,ops){
  const next=applyCatalogOps(base,ops);
  const changes = next.categories.flatMap(c=>{
    const old=at(base.categories,c.id);
    return !old || c.label!==old.label || c.groupId!==old.groupId || c.active!==old.active || c.redirectTo!==old.redirectTo
      ? [{id:c.id,before:old??null,after:c,ruleCount:next.rules.filter(r=>r.categoryId===c.id).length}]:[];
  });
  const delta=(before,after)=>[...new Set([...before,...after].map(x=>x.id))].flatMap(id=>{
    const a=at(before,id)??null,b=at(after,id)??null;
    return JSON.stringify(a)===JSON.stringify(b)?[]:[{id,before:a,after:b}];
  });
  return {next,changes,groupChanges:delta(base.groups,next.groups),ruleChanges:delta(base.rules,next.rules),rewrittenMovements:0};
}

/** Undo the configuration, keeping new identities resolvable for any movements written since. */
export function restoreCatalog(previous,current){
  const next=structuredClone(validateCatalog(previous));
  for(const g of current.groups)if(!at(next.groups,g.id))
    next.groups.push({...g,label: uniqueRetiredGroupName(next.groups,g)});
  for(const c of current.categories)if(!at(next.categories,c.id)){
    const entry={...c,active:false};delete entry.redirectTo;next.categories.push(entry);
  }
  return validateCatalog(next);
}
function uniqueRetiredGroupName(groups,g){
  let name=g.label, n=0;
  while(groups.some(x=>x.kind===g.kind&&norm(x.label)===norm(name))){
    const suffix=" (storico "+ ++n +")";name=g.label.slice(0,60-suffix.length)+suffix;
  }
  return name;
}
