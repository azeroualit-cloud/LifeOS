// Inserted inside the authenticated web transport. Only successful reference reads enter IndexedDB.
function makeCache110(send, database) {
  const groups = {listFoodDiaryDays:"food",getBloom:"bloom"};
  const active = new Map();
  let checking, generation = 0;
  const counts = {checks:0,hits:0,downloads:0};
  function invalidate() { generation++; checking = undefined; }
  async function version() {
    if (!checking) {
      counts.checks++;
      const current = send("getRevisions110",[]).finally(()=>{ if (checking===current) checking=undefined; });
      checking=current;
    }
    return checking;
  }
  async function read(method,args,bypass) {
    const area=groups[method], start=generation;
    if (!bypass && ["getFinanceOverview","getFinanceData","getReportSpending110","getLifeData"].includes(method)) {
      const key=JSON.stringify([start,method,args]);
      const pending=active.get(key);
      if(pending) { counts.hits++; return structuredClone(await pending); }
      const loading=send(method,args);
      active.set(key,loading);
      counts.downloads++;
      try {return await loading;} finally {active.delete(key);}
    }
    if (!area || bypass) {
      if (!area && !/^(get|list)/.test(method)) invalidate();
      return send(method,args);
    }
    const rev = await version().catch(()=>null);
    if (!rev?.scope || !rev.day || !Number.isSafeInteger(rev[area])) return send(method,args);
    const key=JSON.stringify([rev.scope,method,args]);
    const tag=rev.day+":"+rev[area];
    const saved=await database(key).catch(()=>null);
    if(start===generation && saved?.tag===tag && saved.value!=null) {
      counts.hits++; return saved.value;
    }
    counts.downloads++;
    const value=await send(method,args);
    if (value!=null && !value.error && generation===start) {
      await database(key,{tag,value,at:Date.now()}).catch(()=>{});
    }
    return value;
  }
  return {read,invalidate,stats:()=>({...counts})};
}
function database110(key,entry) {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open("lifeos-references-110",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("reads").createIndex("at","at");
    req.onblocked=req.onerror=()=>reject(Error("Memoria locale non disponibile"));
    req.onsuccess=()=>{
      const db=req.result;
      try {
        const tx=db.transaction("reads",entry?"readwrite":"readonly"), store=tx.objectStore("reads");
        const op=entry?store.put(entry,key):store.get(key);
        if (entry) {
          const count=store.count();
          count.onsuccess=()=>{
            let extra=count.result-80;
            if(extra<=0)return;
            const walk=store.index("at").openKeyCursor();
            walk.onsuccess=()=>{
              const cursor=walk.result;
              if(cursor && extra-->0){store.delete(cursor.primaryKey);cursor.continue();}
            };
          };
        }
        tx.oncomplete=()=>resolve(op.result);
        tx.onabort=tx.onerror=()=>reject(Error("Copia locale non disponibile"));
      } catch(error) {reject(error);}
      finally {db.close();}
    };
  });
}
const cache110=makeCache110(transport,database110);
globalThis.lifeOSReadStats110=cache110.stats;
