import {createSingleDiaryAdder} from './mutations.js';

// Reload recovery is deliberately read-only. The Worker does not bind a write
// to the identity returned by getRevisions110, and an absent row proves neither
// that an earlier request failed nor that a session did not change.
const KEY='lifeos-diary-single-intent-v1';
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const hex=/^[0-9a-f]{64}$/;
function canonical(value){
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  return value;
}
export async function digest(value){
  const bytes=new TextEncoder().encode(JSON.stringify(canonical(value)));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
export function receipt(row){
  const app=JSON.parse(JSON.stringify(row.app));app.id=app.id.toLowerCase();
  return [row.id.toLowerCase(),Date.parse(row.at),row.modified,...['name','grams','ml','kcal','protein','carbs','fat','fibre'].map(k=>row[k]??null),app];
}
export async function currentScope(request){
  try {const result=await request('getRevisions110',[],{fresh:true});return hex.test(result?.scope)?result.scope:null;}catch{return null;}
}
function read(storage){
  const raw=storage.getItem(KEY);if(raw===null)return null;
  try {const p=JSON.parse(raw);if(uuid.test(p.id)&&/^\d{4}-\d{2}-\d{2}$/.test(p.day)&&hex.test(p.key)&&hex.test(p.receipt)&&(p.scope===null||hex.test(p.scope)))return p;}catch{}
  throw Error('Tentativo precedente non leggibile. Controlla il diario.');
}
export function createReloadDiaryAdder(storage){
  let add=createSingleDiaryAdder(), owned=false, running=false;
  async function submit(key,day,makeEntry,request){
    if(running)throw Error('Creazione in corso.');running=true;
    try {
      const p=read(storage), keyHash=await digest(key);
      if(p&&!owned){
        if(p.key!==keyHash)throw Error('Creazione precedente non confermata: seleziona di nuovo la stessa voce per verificarla.');
        const scope=await currentScope(request);
        if(!scope||scope!==p.scope)throw Error('Sessione precedente non verificabile. Controlla il diario prima di chiudere il tentativo.');
        const rows=await request('listFoodDiaryDays',[p.day,p.day],{fresh:true});
        if(await currentScope(request)!==scope)throw Error('Sessione cambiata. Tentativo non confermato.');
        const found=Array.isArray(rows?.entries)?rows.entries.filter(row=>String(row.id).toLowerCase()===p.id.toLowerCase()):[];
        if(found.length!==1||found[0].revision!==0||found[0].deleted!==false||await digest(receipt(found[0]))!==p.receipt)
          throw Error('Tentativo non confermato o voce cambiata. Nessun nuovo invio: controlla il diario.');
        storage.removeItem(KEY);const row=found[0];return {saved:true,entry:row,id:row.id,undo:{id:row.id,revision:0}};
      }
      let entry;
      if(!p){
        entry=makeEntry();const scope=await currentScope(request);
        storage.setItem(KEY,JSON.stringify({id:entry.id,day,key:keyHash,receipt:await digest(receipt(entry)),scope}));owned=true;
      } else if(p.scope&&await currentScope(request)!==p.scope)throw Error('Sessione cambiata. Tentativo non confermato.');
      let result;try {result=await add(key,day,()=>entry??makeEntry(),request);}catch(e){if(!add.hasPending()){storage.removeItem(KEY);owned=false;}throw e;}
      storage.removeItem(KEY);owned=false;return result;
    }finally{running=false;}
  }
  submit.hasPending=()=>{try{return storage.getItem(KEY)!==null;}catch{return false;}};
  submit.close=()=>{if(running)return false;storage.removeItem(KEY);add=createSingleDiaryAdder();owned=false;return true;};
  return submit;
}

