import {createSingleDiaryAdder} from './mutations.js';

// One page-local stack intent, with immutable UUID/payload per item and a
// confirmed set independent from the current daily read. No background replay.
export function createStackLogger() {
  let pending=null, running=false;
  async function run({id,name,day,key,time,items,makeEntry,request}) {
    if (running) throw Error("Registrazione stack in corso.");
    if (pending && key!==pending.key) throw Error("Stack precedente non confermata: ripristina la selezione originale prima di riprovare.");
    if (!pending) pending={id,name,day,key,time,items:items.map(item=>({item:structuredClone(item),add:createSingleDiaryAdder({retainRejected:true}),entry:null,confirmed:false}))};
    running=true;
    try {
      // Freeze every available row before the first network await. A missing
      // catalogue item has not been submitted and can be resolved later.
      for (const record of pending.items) {
        if (record.confirmed||record.entry) continue;
        try {record.entry=makeEntry(record.item,pending.day,pending.time);record.error=false;}
        catch {record.error=true;}
      }
      const missing=[],failed=[];
      for (const record of pending.items) {
        if (record.confirmed) continue;
        if (!record.entry) {(record.error?failed:missing).push(record.item.name);continue;}
        try {
          await record.add(record.entry.id,pending.day,()=>record.entry,request);
          record.confirmed=true;
        } catch {failed.push(record.item.name);}
      }
      const ok=pending.items.filter(record=>record.confirmed).length;
      const complete=ok===pending.items.length;
      if (complete) pending=null;
      return {ok,missing,failed,complete};
    } finally { running=false; }
  }
  return {run,pending:()=>pending?{id:pending.id,name:pending.name,day:pending.day,confirmed:pending.items.filter(r=>r.confirmed).length,total:pending.items.length}:null,
    close:()=>{if(running||!pending)return false;pending=null;return true;}};
}
