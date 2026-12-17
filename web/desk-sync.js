// Installed inside the device transport, before the first server read.
const deskState = {
  checked:0, local:0, downloads:0, avoided:0, reads:0, writes:0, errors:[], history:[],
  pending:()=>device.pending.length, offline:()=>offline, at:0, scope:null, active:0,
  log(type){this.errors.unshift([Date.now(),type]);this.errors.length=Math.min(20,this.errors.length);},
  notify(){globalThis.dispatchEvent(new Event("desk-sync"))}
};
globalThis.lifeDesk=deskState;
let scopeJob;
function deskScope(){
  if(!scopeJob)scopeJob=transport("getRevisions110",[]).then(r=>deskState.scope=r.scope||null)
    .catch(()=>null).finally(()=>{if(!deskState.scope)scopeJob=null;});
  return scopeJob;
}
async function deskRead(method,args,send){
  const ds=deskState;
  const scope=await deskScope();
  if(!scope)return send(null);
  const key=JSON.stringify(["desk1",scope,method,args]);
  const saved=await database110(key).catch(()=>{ds.log("Archivio locale non disponibile")});
  if(!navigator.onLine&&saved?.value!=null&&!device.pending.length){
    offline=true;draw();ds.local++;ds.notify();return saved.value;
  }
  ds.active++;ds.notify();
  try{
    let reply=await send(saved?.tag||"",saved?.parts||{});
    if(reply?.delta){
      const {reuse,value}=reply.value;
      for(const field of reuse)value[field]=saved?.value?.[field];
      const bytes=new TextEncoder().encode(JSON.stringify(value));
      if(await deskDigest(bytes)!==reply.deskHash){
        reply=await send("",{});
      }else{
        ds.avoided+=Math.max(0,bytes.length-reply.bytes);
        reply.value=value;reply.bytes=bytes.length;
      }
    }
    if(!reply?.deskHash)return reply;
    ds.checked++;ds.at=Date.now();offline=false;draw();
    if(reply.same){
      if(!saved||saved.tag!==reply.deskHash)throw Error("Copia locale non disponibile. Ricarica.");
      ds.local++;ds.avoided+=saved.bytes||0;
      return saved.value;
    }
    const value=reply.value;
    ds.downloads++;
    if(value!=null&&!value.error)await database110(key,{tag:reply.deskHash,parts:reply.bytes>4096?await deskParts(value).catch(()=>({})):{},value,at:ds.at,bytes:reply.bytes}).catch(()=>ds.log("Copia locale non salvata"));
    return value;
  }catch(e){
    if(/sessione|accedi/i.test(e.message)){ds.scope=null;scopeJob=null;ds.history=[];}
    throw e;
  }finally{ds.active--;ds.notify();}
}
