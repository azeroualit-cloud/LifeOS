import {createSingleDiaryAdder} from './mutations.js';
import {digest,receipt,currentScope} from './reload-diary.js';

// A fresh page can inspect the exact receipt for each item but cannot replay
// writes without a server-bound scope and durable operation protocol.
const KEY='lifeos-diary-stack-intent-v1';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const hex=/^[0-9a-f]{64}$/;
function read(storage){
  const raw=storage?.getItem(KEY);if(raw==null)return null;
  try {const p=JSON.parse(raw);if(/^\d{4}-\d{2}-\d{2}$/.test(p.day)&&hex.test(p.key)&&(p.scope===null||hex.test(p.scope))&&Array.isArray(p.records)&&p.records.length>0&&p.records.every(r=>r===null||(typeof r.id==='string'&&uuid.test(r.id)&&typeof r.receipt==='string'&&hex.test(r.receipt)))&&new Set(p.records.filter(Boolean).map(r=>r.id.toLowerCase())).size===p.records.filter(Boolean).length)return p;}catch{}
  throw Error('Tentativo stack non leggibile. Controlla il diario.');
}
async function recover(p,key,items,request){
  if(items.length!==p.records.length||await digest(key)!==p.key)throw Error('Stack precedente non confermata: ripristina la selezione originale prima di riprovare.');
  const scope=await currentScope(request);
  if(!scope||scope!==p.scope)throw Error('Sessione precedente non verificabile. Controlla il diario prima di chiudere il tentativo.');
  const rows=await request('listFoodDiaryDays',[p.day,p.day],{fresh:true});
  if(await currentScope(request)!==scope||!Array.isArray(rows?.entries))throw Error('Sessione o diario non verificabili. Stack ancora incerta.');
  let ok=0;const verified=[],unverified=[];
  for(const [index,record] of p.records.entries()){
    if(!record){unverified.push(items[index]?.name||`Voce ${index+1}`);continue;}
    const found=rows.entries.filter(row=>String(row.id).toLowerCase()===record.id.toLowerCase());
    if(found.length!==1||found[0].revision!==0||found[0].deleted!==false){unverified.push(items[index]?.name||`Voce ${index+1}`);continue;}
    try{if(await digest(receipt(found[0]))===record.receipt){ok++;verified.push(found[0].name);continue;}}catch{/* malformed receipt remains unconfirmed */}
    unverified.push(items[index]?.name||`Voce ${index+1}`);
  }
  return {ok,total:p.records.length,verified,unverified,recovered:true,complete:ok===p.records.length,missing:[],failed:[]};
}

// One page-local stack intent, with immutable UUID/payload per item and a
// confirmed set independent from the current daily read. No background replay.
export function createStackLogger(storage){
  let pending=null,running=false,recoveredCount=0;
  async function run({id,name,day,key,time,items,makeEntry,request}){
    if(running)throw Error('Registrazione stack in corso.');
    if(pending&&key!==pending.key)throw Error('Stack precedente non confermata: ripristina la selezione originale prima di riprovare.');
    running=true;
    try{
      const marker=read(storage);
      if(marker&&!pending){
        recoveredCount=0;const result=await recover(marker,key,items,request);recoveredCount=result.ok;
        if(result.complete){storage.removeItem(KEY);recoveredCount=0;}
        return result;
      }
      if(!pending)pending={id,name,day,key,time,items:items.map(item=>({item:structuredClone(item),add:createSingleDiaryAdder({retainRejected:true}),entry:null,confirmed:false}))};
      // Freeze every available row before persisting opaque identities and before the first write.
      for(const record of pending.items){
        if(record.confirmed||record.entry)continue;
        try{record.entry=makeEntry(record.item,pending.day,pending.time);record.error=false;}
        catch{record.error=true;}
      }
      if(storage){
        const scope=await currentScope(request);
        if(marker?.scope&&scope!==marker.scope)throw Error('Sessione cambiata. Stack non confermata.');
        const records=await Promise.all(pending.items.map(async r=>r.entry?{id:r.entry.id,receipt:await digest(receipt(r.entry))}:null));
        storage.setItem(KEY,JSON.stringify({day,key:await digest(key),scope:marker?marker.scope:scope,records}));
      }
      const missing=[],failed=[];
      for(const record of pending.items){
        if(record.confirmed)continue;
        if(!record.entry){(record.error?failed:missing).push(record.item.name);continue;}
        try{await record.add(record.entry.id,pending.day,()=>record.entry,request);record.confirmed=true;}
        catch{failed.push(record.item.name);}
      }
      const ok=pending.items.filter(record=>record.confirmed).length;
      const complete=ok===pending.items.length;
      if(complete){storage?.removeItem(KEY);pending=null;}
      return {ok,missing,failed,complete};
    }finally{running=false;}
  }
  function status(){
    if(pending)return {id:pending.id,name:pending.name,day:pending.day,confirmed:pending.items.filter(r=>r.confirmed).length,total:pending.items.length};
    try{const p=read(storage);if(p)return {id:null,name:'Stack precedente',day:p.day,confirmed:recoveredCount,total:p.records.length,reloaded:true};}
    catch{return {id:null,name:'Stack precedente',day:'Da verificare',confirmed:0,total:'?',reloaded:true};}
    return null;
  }
  return {run,pending:status,close:()=>{if(running||!status())return false;storage?.removeItem(KEY);pending=null;recoveredCount=0;return true;}};
}
