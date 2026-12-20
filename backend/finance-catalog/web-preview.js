let snapshot=null;
const mounted=new WeakSet();
window.lifeOSSharedFinancePreview=Object.freeze({
  // Only for the offline/test runner. No production boot, persistence or network calls.
  use(result){
    if(!Number.isSafeInteger(result?.revision)||result.revision<0)throw Error("Versione catalogo non valida.");
    const doc=validateCatalog(structuredClone(result.doc));
    if(snapshot&&result.revision<snapshot.revision)return false;
    snapshot={revision:result.revision,doc};return true;
  },
  mount(io){
    const attach=()=>{
      const card=document.querySelector("#admin #cat95");
      if(!card||mounted.has(card)||document.getElementById("finance-catalog-stage"))return;
      mounted.add(card);
      const host=document.createElement("div"); host.className="adm-wide";
      card.insertAdjacentElement("afterend",host);
      mountCatalogAdmin(host,io,result=>window.lifeOSSharedFinancePreview.use(result));
    };
    new MutationObserver(attach).observe(document.body,{subtree:true,childList:true});
    attach();
  },
  ready:()=>!!snapshot,
  values:()=>catalogChoices(snapshot.doc,"expense").flatMap(g=>g.items.map(c=>c.legacy)),
  suggest(text,legacySuggestion){
    const c=suggestCategory(snapshot.doc,text,{legacySuggestion});
    return c.status==="suggest"?destination(snapshot.doc,c.categoryId)?.legacy:null;
  },
  options(value,esc){
    if(!snapshot)return null;
    const groups=catalogChoices(snapshot.doc,"expense");
    const render=(key,label,area,selected)=>'<option data-fc-preview data-area="'+esc(area)+'" data-lbl="'+esc(label)+'" value="'+esc(key)+'"'+(selected?' selected':'')+'>'+esc(label)+'</option>';
    const active=groups.some(g=>g.items.some(c=>c.legacy===value));
    const old=value&&!active?historicalCategory(snapshot.doc,value,"expense"):null;
    const placeholder='<option data-fc-preview value=""'+(!value?' selected':'')+'>Da classificare</option>';
    return placeholder+(value&&!active?render(value,old?.label??value,"Storico",true):"")+
      groups.map(g=>'<optgroup label="'+esc(g.label)+'">'+g.items.map(c=>render(c.legacy,c.label,g.label,value===c.legacy)).join("")+'</optgroup>').join("");
  }
});
