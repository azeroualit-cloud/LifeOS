"""Protect an open Bloom editor against known stale server content.

Legacy server's numeric precondition is not atomic; preflight plus expected
stamp covers observed divergence but cannot guarantee same-second race safety.
"""
def patch(page):
    old='  const tags = [...form.querySelectorAll("input[name=tag]:checked")].map((c) => c.value);'
    new='''  const displayed = [...form.querySelectorAll("input[name=tag]")];
  const visibleTagIDs = new Set(displayed.map(c=>c.value));
  const tags = [...new Set([...displayed.filter(c=>c.checked).map(c=>c.value),
    ...(Array.isArray(orig.tags)?orig.tags.filter(id=>!visibleTagIDs.has(id)):[])])];'''
    if page.count(old)!=1: raise ValueError('Bloom tag payload anchor')
    page=page.replace(old,new)
    old='  const saved = await workerRequest("saveBloomItem", [payload]);'
    new='''  if(payload.id){
    const current=await workerRequest("getBloomItem",[payload.id]);
    if(!form.isConnected) return;
    if(!current || JSON.stringify(current)!==JSON.stringify(orig))
      throw Error("Nota modificata altrove. Il testo in questa finestra non è stato salvato: copialo prima di riaprire la nota.");
    if(!Number.isFinite(orig.modifiedAt))
      throw Error("Versione della nota non disponibile. Copia il testo e riapri la nota.");
    payload.expectModifiedAt=orig.modifiedAt;
    if(typeof orig.version==="string" && orig.bloomWriteVersion===1) payload.expectVersion=orig.version;
  }
  const saved = await workerRequest("saveBloomItem", [payload]);
  if(saved?.conflict)
    throw Error("Nota modificata altrove. Il testo in questa finestra non è stato salvato: copialo prima di riaprire la nota.");
  if(!saved?.id || (payload.id && saved.id!==payload.id))
    throw Error("Salvataggio non confermato. Copia il testo e verifica la nota prima di riprovare.");
  if(!form.isConnected){nb.bloom=null;return;}'''
    if page.count(old)!=1: raise ValueError('Bloom save anchor')
    page=page.replace(old,new)
    start='async function nbOpenItem(id) {'
    end='function nbCollectionsDialog() {'
    if page.count(start)!=1 or page.count(end)!=1: raise ValueError('Bloom open anchor')
    left=page.index(start)
    right=page.index(end,left)
    return page[:left]+"""async function nbOpenItem(id) {
  nbOpen("Elemento", '<p class="hint">Caricamento...</p>', true);
  const loading=document.querySelector("#nb-dialog .modal");
  try {
    const full=await workerRequest("getBloomItem",[id]);
    if(!loading?.isConnected) return;
    nb.dialog={item:full};
    nbOpen(full.title||"Elemento",nbItemForm(full,full),true);
  } catch(e) {
    if(loading?.isConnected) nbOpen("Elemento",`<div class="errorbox">${nbE(e.message||e)}</div>`);
  }
}
"""+page[right:]

