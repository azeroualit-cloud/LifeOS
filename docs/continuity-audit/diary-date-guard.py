"""Offline-only transform for an audited instance of the web nutrition reader."""
from hashlib import sha256
from pathlib import Path
import sys

BASE="465536e3b61d5722906bff88e3778cc2f24468cf1d26f3c269ca8f91baaf785a"
OLD='''async function fdLoad() {
  if (!fd.day) fd.day = fdRomeDay();
  fd.loading = true; fd.error = "";
  try { fd.entries = (await workerRequest("listFoodDiaryDays", [fd.day, fd.day])).entries || []; }
  catch (e) { fd.entries = []; fd.error = String(e.message || e); }
  fd.loading = false;
  if (state.view === "nutrition") renderNutrition();
}'''
NEW='''async function fdLoad() {
  if (!fd.day) fd.day = fdRomeDay();
  const day = fd.day, requestId = (fd.requestId || 0) + 1;
  fd.requestId = requestId; fd.loadingDay = day;
  fd.loading = true; fd.error = "";
  let entries, error = "";
  try { entries = (await workerRequest("listFoodDiaryDays", [day, day])).entries || []; }
  catch (e) { entries = []; error = String(e.message || e); }
  // An older request must never populate a different day or clear its loading status.
  if (fd.requestId !== requestId || fd.day !== day) return;
  fd.entries = entries; fd.error = error; fd.loading = false; fd.loadingDay = null;
  if (state.view === "nutrition") renderNutrition();
}'''
RENDER='if (fd.entries === null && !fd.loading) fdLoad();'
AFTER='if (fd.entries === null && (!fd.loading || fd.loadingDay !== fd.day)) fdLoad();'
def transform(src):
    if sha256(src.encode()).hexdigest()!=BASE or src.count(OLD)!=1 or src.count(RENDER)!=2:
        raise ValueError("Unexpected audited diary reader")
    return src.replace(OLD,NEW).replace(RENDER,AFTER)
if __name__=="__main__":
    src,dst=map(Path,sys.argv[1:])
    dst.write_text(transform(src.read_text()))
