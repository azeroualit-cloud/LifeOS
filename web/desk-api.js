// Called inside the authenticated web API, never from the iPhone Worker.
async function deskApi(method,args,env,request) {
  const db=env.DB;
  const valid=d=>typeof d==="string" && /^\d{4}-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
  const [from,to,after=0]=args;
  const invalid=()=>response({error:"Intervallo o selezione non validi."},400);
  if(method==="setDeskCategories"){
    if(request.method!=="POST" || request.headers.get("X-LifeOS-Plans-Version")!=="2" ||
       request.headers.get("Origin")!==new URL(request.url).origin) return response({error:"Accesso non valido."},403);
    if(!Array.isArray(from)||!from.length||from.length>100) return invalid();
    const seen=new Set(), marker=" [Categoria manuale]";
    const edits=[];
    for(const x of from){
      if(!x||!Number.isSafeInteger(x.source_row)||x.source_row<1||seen.has(x.source_row)||
         !valid(x.actual_date)||!Number.isFinite(x.amount)||typeof x.description!=="string"||
         !(x.notes===null||typeof x.notes==="string")||!(x.category===null||typeof x.category==="string")||
         typeof x.next!=="string"||!x.next.trim()||x.next.length>80||/[\x00-\x1f]/.test(x.next))return invalid();
      seen.add(x.source_row);
      let notes=x.notes;
      if(x.restore==="null"||x.restore==="text"){
        if(!notes?.endsWith(marker))return invalid();
        notes=notes.slice(0,-marker.length);
        if(x.restore==="null"){if(notes)return invalid();notes=null;}
      }else if(!notes?.includes(marker.trim())) notes=(notes||"")+marker;
      edits.push({...x,updated:notes});
    }
    const input=JSON.stringify(edits);
    if(new TextEncoder().encode(input).length>85000)return invalid();
    // Materialize the complete precondition before changing any row.
    const sql=`WITH edits AS MATERIALIZED (
      SELECT value AS v, json_extract(value,'$.source_row') AS id FROM json_each(?1)
    ), matched AS MATERIALIZED (
      SELECT edits.id, json_extract(v,'$.next') AS category, json_extract(v,'$.updated') AS notes
      FROM edits JOIN movements m ON m.source_row=edits.id
      WHERE m.movement_type='Spesa' AND m.actual_date=json_extract(v,'$.actual_date')
      AND m.amount=json_extract(v,'$.amount') AND m.description=json_extract(v,'$.description')
      AND m.notes IS json_extract(v,'$.notes') AND m.category IS json_extract(v,'$.category')
    ) UPDATE movements SET category=matched.category,notes=matched.notes FROM matched
      WHERE source_row=matched.id AND (SELECT COUNT(*) FROM matched)=?2`;
    const r=await db.prepare(sql).bind(input,edits.length).run();
    if(!r.meta.changes)return response({error:"Dati cambiati. Ricarica l’intervallo prima di riprovare."},409);
    let refresh=true;
    try {await ensureFinanceCategories(env)} catch {refresh=false}
    return response({saved:true,refresh,reads:r.meta.rows_read,writes:r.meta.rows_written});
  }
  if(!valid(from)||!valid(to)||from>to||!Number.isSafeInteger(after)||after<0)return invalid();
  const shifts=method==="getDeskShifts";
  const stmt=shifts?db.prepare("SELECT day,kind FROM os_shifts WHERE day BETWEEN ? AND ? ORDER BY day").bind(from,to):
    db.prepare("SELECT source_row,actual_date,budget_date,description,amount,account,category,movement_type,counterparty_account,merchant,competence_months,budget_month,competence_end,monthly_share,status,notes FROM movements WHERE actual_date BETWEEN ? AND ? AND source_row>? ORDER BY source_row LIMIT 1001").bind(from,to,after);
  const r=await stmt.all();
  const more=!shifts&&r.results.length>1000;
  if(more)r.results.pop();
  const result=response({rows:r.results,more});
  result.headers.set("X-Desk-Rows",String(r.meta?.rows_read||0));
  return result;
}

// Compare the authenticated representation, never trust an unchanged browser copy alone.
async function deskConditional(request,result){
  if(result.status!==200||!result.headers.get("content-type")?.includes("application/json")||
     request.headers.get("X-Desk-Read")!=="1"||
     !/^\/api\/(getLifeData|getFinanceData|getFinanceOverview|getFinancePlans|getReportSpending110|listFoods|listHealthDays|getDeskShifts|getDeskRows|getBloom|listFoodDiaryDays)$/.test(new URL(request.url).pathname))return result;
  const data=await result.arrayBuffer();
  const hash=await deskDigest(data);
  const headers=new Headers(result.headers);
  headers.delete("Content-Length");
  headers.set("X-Desk-Hash",hash);
  headers.set("Cache-Control","private, no-store");
  if(request.headers.get("X-Desk-Hash")===hash)return new Response(null,{status:204,headers});
  const parts=request.headers.get("X-Desk-Parts");
  if(parts&&parts.length<2048&&data.byteLength>4096){
    try{
      const cached=JSON.parse(parts),value=JSON.parse(new TextDecoder().decode(data));
      const digests=await deskParts(value);
      const reuse=Object.keys(digests).filter(k=>cached[k]===digests[k]);
      if(reuse.length){
        for(const key of reuse)value[key]=null;
        headers.set("X-Desk-Delta","1");
        return Response.json({reuse,value},{headers});
      }
    }catch{ /* Send the complete authenticated response instead. */ }
  }
  return new Response(data,{headers});
}
