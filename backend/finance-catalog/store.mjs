import {previewCatalogOps,restoreCatalog,validateCatalog} from "./catalog.mjs";
const KEY="finance-catalog-v1";
const conflict=()=>Object.assign(new Error("Catalogo aggiornato altrove. Ricarica prima di salvare."),{code:"stale_revision"});
const state=(row,seed)=>{
  if(!row)return {revision:0,doc:structuredClone(validateCatalog(seed)),previous:null};
  const data=JSON.parse(row.doc);
  if(!Number.isSafeInteger(row.modified)||row.modified<1)throw Error("Versione catalogo non valida.");
  return {revision:row.modified,doc:validateCatalog(data.current),previous:data.previous?validateCatalog(data.previous):null};
};
/** Requires the app's existing authenticated DB and web_settings table. This key is separate from old clients. */
export function createCatalogStore(db,seed) {
  validateCatalog(seed);
  const read=async()=>state(await db.prepare("SELECT doc,modified FROM web_settings WHERE key=?").bind(KEY).first(),seed);
  const checked=async expected=>{const s=await read();if(s.revision!==expected)throw conflict();return s;};
  const write=async(s,doc)=>{
    const revision=s.revision+1;
    const payload=JSON.stringify({current:doc,previous:s.doc});
    if(new TextEncoder().encode(payload).length>92000)throw Error("Catalogo troppo grande.");
    const stmt=s.revision===0
      ? db.prepare("INSERT OR IGNORE INTO web_settings (key,doc,modified) VALUES (?,?,?)").bind(KEY,payload,revision)
      : db.prepare("UPDATE web_settings SET doc=?,modified=? WHERE key=? AND modified=?").bind(payload,revision,KEY,s.revision);
    const r=await stmt.run();
    if(Number(r.meta?.changes??r.changes)!==1)throw conflict();
    return {revision,doc,canUndo:true};
  };
  return {
    async read(){const {revision,doc,previous}=await read();return {revision,doc,canUndo:!!previous};},
    async preview(expected,ops){const s=await checked(expected);const {next,...impact}=previewCatalogOps(s.doc,ops);return {revision:s.revision,...impact};},
    async commit(expected,ops){const s=await checked(expected);return write(s,previewCatalogOps(s.doc,ops).next);},
    async undo(expected){const s=await checked(expected);if(!s.previous)throw Object.assign(new Error("Nessuna versione precedente."),{code:"undo_unavailable"});return write(s,restoreCatalog(s.previous,s.doc));}
  };
}
