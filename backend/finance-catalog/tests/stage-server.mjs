import {createServer} from "node:http";
import {randomUUID,timingSafeEqual} from "node:crypto";
import {Readable} from "node:stream";
import {DatabaseSync} from "node:sqlite";
import {mkdir,readFile} from "node:fs/promises";
import {join} from "node:path";
import {createCatalogRPC} from "../rpc.mjs";
import {dbAdapter} from "./fixtures.mjs";
import {shippedFinanceCatalog} from "../shipped.mjs";

/** Loopback-only test server. Fresh synthetic files only; never accepts a URL or real DB path. */
export async function startStage({directory,html=null,enabled=true,secret=randomUUID(),seed=shippedFinanceCatalog()}){
  await mkdir(directory,{recursive:true});
  // Fixed filename under a temporary harness-owned directory, used for restart verification.
  const path=join(directory,"synthetic-finance-catalog.sqlite");
  const sql=new DatabaseSync(path);
  sql.exec("CREATE TABLE IF NOT EXISTS fixture_movements(category TEXT); INSERT INTO fixture_movements SELECT 'Alimentari' WHERE NOT EXISTS(SELECT 1 FROM fixture_movements); INSERT INTO fixture_movements SELECT 'Persone' WHERE NOT EXISTS(SELECT 1 FROM fixture_movements WHERE category='Persone');");
  const session="lifeos_stage="+secret;
  const auth=req=>{
    const incoming=(req.headers.get("cookie")||"").split(/;\s*/).find(x=>x.startsWith("lifeos_stage="))||"";
    return Buffer.byteLength(incoming)===Buffer.byteLength(session)&&timingSafeEqual(Buffer.from(incoming),Buffer.from(session));
  };
  const rpc=createCatalogRPC({catalogDB:dbAdapter(sql),seed,auth,enabled});
  const boot=await readFile(new URL("../web-http.js",import.meta.url),"utf8");
  const stageHtml=html?.replace(/<\/body>(?![\s\S]*<\/body>)/i,'<script src="/catalog-stage.js"></script></body>');
  let origin;
  const server=createServer(async(incoming,outgoing)=>{
    try{
      // Do not trust Host header for same-origin comparisons.
      const href=new URL(incoming.url,origin);
      if(href.origin!==origin||incoming.headers.host!==new URL(origin).host){
        outgoing.writeHead(400);outgoing.end();return;
      }
      const noBody=["GET","HEAD"].includes(incoming.method);
      const request=new Request(href,{method:incoming.method,headers:incoming.headers,
        ...(noBody?{}:{body:Readable.toWeb(incoming),duplex:"half"})});
      let res;
      if(href.pathname==="/api/finance-catalog-stage")res=await rpc(request);
      else if(!auth(request))res=new Response("Stage access required",{status:403});
      else if(href.pathname==="/"&&stageHtml)res=new Response(stageHtml,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store"}});
      else if(href.pathname==="/catalog-stage.js")res=new Response(boot,{headers:{"content-type":"text/javascript; charset=utf-8","cache-control":"no-store"}});
      else if(href.pathname.endsWith("/getSettings"))res=Response.json({doc:{version:2,weekly:{enabled:false}}});
      else if(href.pathname.endsWith("/getLifeData"))res=Response.json({today:"2026-12-20",shifts:[],events:[],tasks:[],categories:[],routines:[]});
      else if(href.pathname.startsWith("/api/")&&request.method==="POST")res=Response.json({}); // Never executes other writes.
      else res=new Response("",{status:404});
      outgoing.writeHead(res.status,Object.fromEntries(res.headers));
      outgoing.end(Buffer.from(await res.arrayBuffer()));
    } catch { if(!outgoing.headersSent)outgoing.writeHead(500);outgoing.end(); }
  });
  await new Promise((ok,err)=>{server.once("error",err);server.listen(0,"127.0.0.1",ok);});
  origin="http://127.0.0.1:"+server.address().port;
  return {origin,secret,session,rows:()=>sql.prepare("SELECT category FROM fixture_movements ORDER BY rowid").all().map(row=>row.category),
    close:async()=>{await new Promise(ok=>{server.close(ok);server.closeAllConnections();});sql.close();}};
}
