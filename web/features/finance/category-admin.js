async function catLoad() {
  if (cat.loaded || cat.busy) return;
  cat.busy = "load"; cat.error = ""; cat.ready = false;
  try {
    const r = await workerRequest("getSettings", ["finance-categories"]);
    if (!r?.doc || typeof r.doc !== "object" || Array.isArray(r.doc) || !Number.isSafeInteger(r.modified) || r.modified < 0) throw Error("Categorie non disponibili. Riprova.");
    const groups = r.doc.groups;
    if (Object.keys(r.doc).length && (!Array.isArray(groups) || !groups.length || !groups.every(g => typeof g?.name === "string" && Array.isArray(g.items) && g.items.every(i=>typeof i === "string")) || (r.doc.income != null && (!Array.isArray(r.doc.income) || !r.doc.income.every(i=>typeof i === "string"))))) throw Error("Le categorie salvate non sono leggibili. Nessuna modifica applicata.");
    cat.modified = r.modified;
    cat.revisionAware = r.financeCategoryRevision === 1;
    cat.saved = groups?.length ? r.doc : null;
    cat.ready = true; cat.conflict = false;
  } catch (e) { cat.error = String(e.message || e); }
  cat.loaded = true; cat.busy = ""; catRender();
}
function catCanonical(value) {
  if (Array.isArray(value)) return value.map(catCanonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(k=>[k,catCanonical(value[k])]));
  return value;
}
async function catSave() {
  if (!cat.ready || cat.busy || cat.conflict || !cat.draft) return;
  const doc = catCurrent();
  const clean = {...doc, groups: doc.groups.map(g=>({...g,name:g.name.trim(),items:g.items})).filter(g=>g.name&&g.items.length), income:doc.income||[]};
  if (!clean.groups.length) {cat.error="Serve almeno un gruppo con una voce.";catRender();return;}
  const expected=cat.modified, conditional=cat.revisionAware;
  const when=Math.max(Date.now(),expected+1), args=["finance-categories",clean,when];
  if (conditional) args.push(expected);
  cat.busy="save";cat.error="";cat.msg="";catRender();
  try {
    const r=await workerRequest("saveSettings",args);
    if (r?.queued===true || r?.pending===true) {
      cat.msg="In attesa di conferma. La bozza resta qui.";return;
    }
    if (r?.saved===false) {
      cat.conflict=true;
      throw Error("Categorie modificate altrove. La bozza resta qui; annulla le modifiche per ricaricare il server.");
    }
    if (r?.saved!==true || !Number.isSafeInteger(r.modified) || r.modified<=0 || JSON.stringify(catCanonical(r.doc))!==JSON.stringify(catCanonical(clean)) || (conditional && (r.financeCategoryRevision!==1 || r.checkedModified!==expected))) {
      throw Error("Salvataggio non confermato. La bozza resta qui.");
    }
    cat.saved=r.doc;cat.modified=r.modified;cat.draft=null;cat.proposal=false;cat.error="";
    cat.msg=globalThis.lifeOSLocalMode?.mode==="demo" ? "Salvato nella demo." : conditional ? "Salvato sul server." : "Salvato. Il server non espone il controllo versione.";
    window.lifeosApplyFinanceCategories && window.lifeosApplyFinanceCategories(cat.saved);
  } catch (err) {cat.error=String(err.message||err);}
  finally {cat.busy="";catRender();}
}
