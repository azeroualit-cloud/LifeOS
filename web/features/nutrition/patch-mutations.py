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
    change('let ok = 0; const missing = [];','let ok = 0; const missing = [], failed = [];')
    change('ok++; } catch (e) { missing.push(it.name); }','ok++; } catch (e) { failed.push(it.name); }')
    change('missing.join(", ")}` : "") + ".";','missing.join(", ")}` : "") + (failed.length ? ` · non confermati: ${failed.join(", ")}` : "") + ".";')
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
    change('async function n98SaveEntry(f, qty, unit, time) {','const n98SingleCreate = LifeCore.createSingleDiaryAdder();\nasync function n98SaveEntry(f, qty, unit, time, single=false) {')
    change('  const entry = LifeCore.createDiaryRow(f, qty, unit, at, amount, fdAppEntry(f, amount.base, amount, {}));','''  const makeEntry = () => LifeCore.createDiaryRow(f, qty, unit, at, amount, fdAppEntry(f, amount.base, amount, {}));
  if (single) return n98SingleCreate(JSON.stringify([fd.day,f.id,qty,unit]),fd.day,makeEntry,workerRequest);
  const entry = makeEntry();''')
    change('n98SaveEntry(f, qty, n98.unit, n98DefaultTime())','n98SaveEntry(f, qty, n98.unit, n98DefaultTime(),true)')
    change('n98SaveEntry(f, qty, unit, fd.day === fdRomeDay() ? n98Now() : "13:00")','n98SaveEntry(f, qty, unit, fd.day === fdRomeDay() ? n98Now() : "13:00",true)')
    return page
