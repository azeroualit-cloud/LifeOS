export function expectedDiaryRevision(row) {
  if (!Number.isSafeInteger(row?.revision) || row.revision < 0) {
    throw Error("Versione della voce non disponibile. Riaprila dal diario.");
  }
  return row.revision;
}

export function requireDiaryAcknowledgement(result, field) {
  if (result?.[field] === true && !result?.queued) return result;
  if (result?.entry) throw Error("La voce è cambiata su un altro dispositivo. Riaprila dal diario.");
  throw Error("Operazione non confermata dal server. Controlla il diario prima di riprovare.");
}

// Undo is scoped to the exact new row. A malformed receipt or a subsequent
// competing update must not authorize deletion of another server revision.
export function diaryUndoToken(attempt, result) {
  const row = result?.entry;
  if (result?.saved !== true || typeof row?.id !== "string" ||
      row.id.toLowerCase() !== attempt.id.toLowerCase() ||
      row.revision !== 0 || row.modified !== attempt.modified || row.deleted !== false) return null;
  return {id:row.id, revision:row.revision};
}

// Only exact typed payload identity (apart from UUID spelling) establishes recovery.
function sameValue(a,b) {
  if (a===b) return true;
  if (!a || !b || typeof a!=="object" || typeof b!=="object" || Array.isArray(a)!==Array.isArray(b)) return false;
  const keys=Object.keys(a);
  return keys.length===Object.keys(b).length && keys.every(k=>Object.hasOwn(b,k)&&sameValue(a[k],b[k]));
}
function exactCreation(attempt,row) {
  if (!diaryUndoToken(attempt,{saved:true,entry:row})) return false;
  if (Date.parse(attempt.at)!==Date.parse(row.at)) return false;
  for (const k of ["name","grams","ml","kcal","protein","carbs","fat","fibre"]) if ((attempt[k]??null)!==row[k]) return false;
  const app=JSON.parse(JSON.stringify(attempt.app)), actual=row.app;
  if (!actual || typeof actual!=="object" || typeof actual.id!=="string" || actual.id.toLowerCase()!==app.id.toLowerCase()) return false;
  return sameValue({...app,id:actual.id},actual);
}

// Retry within the current page/session only. Do not infer absence from a stale
// cache, or resend an old payload via the legacy UPSERT endpoint.
export function createSingleDiaryAdder({retainRejected=false}={}) {
  let pending = null, inFlight = false;
  async function submit(key, day, makeEntry, request) {
    if (pending && pending.key !== key) throw Error("Creazione precedente non confermata: seleziona di nuovo la stessa voce per verificarla.");
    const retry = !!pending;
    if (!pending) pending = {key, day, entry:JSON.parse(JSON.stringify(makeEntry()))};
    const attempt=pending.entry;
    let result;
    if (retry) {
      const current=await request("listFoodDiaryDays",[pending.day,pending.day],{fresh:true});
      if (!Array.isArray(current?.entries)) throw Error("Diario non disponibile: creazione ancora incerta.");
      const found=current.entries.filter(row=>String(row.id).toLowerCase()===attempt.id.toLowerCase());
      if (found.length>1) throw Error("Identificativo ambiguo nel diario. Creazione ancora incerta.");
      if (found.length===1) result={saved:true,entry:found[0]};
      else {
        result=await request("retryFoodDiaryCreate",[attempt]);
        if (result?.retryOnly!==1) throw Error("Creazione ancora incerta: verifica il diario; ripetizione sicura non disponibile.");
      }
    } else result=await request("saveFoodDiaryEntry",[attempt]);
    if (result?.saved===false && !result?.queued && (!retry || result?.entry)) {
      if (!retainRejected) pending=null;
      throw Error("Creazione rifiutata dal server. Controlla il diario; nessuna ripetizione automatica.");
    }
    requireDiaryAcknowledgement(result,"saved");
    const undo=exactCreation(attempt,result?.entry)?diaryUndoToken(attempt,result):null;
    if (!undo) {
      // A genuine matching UUID with another revision is not our unchanged creation.
      if (!retainRejected && typeof result?.entry?.id==="string" && result.entry.id.toLowerCase()===attempt.id.toLowerCase() && result.entry.revision>0) pending=null;
      throw Error("La voce precedente è cambiata o la conferma è incompleta. Controlla il diario.");
    }
    pending=null;
    return {...result,id:undo.id,undo};
  }
  const add = async function (...args) {
    if (inFlight) throw Error("Creazione in corso.");
    inFlight=true;
    try { return await submit(...args); }
    finally { inFlight=false; }
  };
  add.hasPending=()=>!!pending;
  return add;
}
