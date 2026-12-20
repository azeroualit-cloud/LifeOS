import {createCatalogStore} from "./store.mjs";

const PATH="/api/finance-catalog-stage";
const MAX_BODY_BYTES=24*1024;
const HEADERS={"cache-control":"private, no-store","x-content-type-options":"nosniff"};
const reply=(status,json)=>Response.json(json,{status,headers:HEADERS});
const error=(status,code,message)=>reply(status,{error:{code,message}});
const schema="CREATE TABLE IF NOT EXISTS web_settings (key TEXT PRIMARY KEY,doc TEXT NOT NULL,modified INTEGER NOT NULL)";
const config=Object.freeze({read:1,preview:3,commit:3,undo:2});
const validRev=rev=>Number.isSafeInteger(rev)&&rev>=0;
class BodyError extends Error{constructor(status){super("Request body");this.status=status;}}
async function boundedJSON(request){
  if(Number(request.headers.get("content-length"))>MAX_BODY_BYTES)throw new BodyError(413);
  const bytes=request.body?.getReader();
  if(!bytes)throw new BodyError(400);
  const out=[];let total=0;
  try {
    for(;;){
      const {done,value}=await bytes.read();if(done)break;
      total+=value.byteLength;
      if(total>MAX_BODY_BYTES){await bytes.cancel();throw new BodyError(413);}
      out.push(value);
    }
    const all=new Uint8Array(total);let at=0;
    for(const c of out){all.set(c,at);at+=c.length;}
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(all));
  } catch(e) { if(e instanceof BodyError)throw e;throw new BodyError(400); }
  finally { bytes.releaseLock(); }
}
/**
 * Mount only under an authenticated staging host. auth returns true only for the existing verified owner context.
 * Pass the dedicated synthetic database as catalogDB. There is deliberately no fallback to env.DB.
 * SQL accesses only this catalog settings table, never movements or account settings from a shared source.
 */
export function createCatalogRPC({catalogDB,seed,auth,enabled=false}){
  let ready;
  return async function handle(request){
    const url=new URL(request.url);
    if(url.pathname!==PATH || !enabled || !catalogDB)
      return error(404,"not_available","Catalogo di prova non disponibile.");
    if(request.method!=="POST")return error(405,"bad_method","Usa POST.");
    if(request.headers.get("origin")!==url.origin)
      return error(403,"bad_origin","Origine non valida.");
    let authorized=false;
    try{authorized=(await auth?.(request))===true;}catch{}
    if(!authorized) return error(403,"forbidden","Accesso non autorizzato.");
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type")||""))
      return error(415,"bad_content_type","Serve JSON.");
    let body;
    try{body=await boundedJSON(request);}catch(e){
      return e.status===413?error(413,"too_large","Richiesta troppo grande."):error(400,"bad_json","JSON non valido.");
    }
    if(!Array.isArray(body) || !Object.hasOwn(config,body[0]) ||
      body.length!==config[body[0]] ||
      (body[0]!=="read"&&!validRev(body[1])) ||
      (["preview","commit"].includes(body[0])&&!Array.isArray(body[2])))return error(400,"bad_args","Operazione o argomenti non validi.");
    try{
      ready??=Promise.resolve().then(()=>catalogDB.prepare(schema).run()).catch(e=>{ready=undefined;throw e;});
      await ready;
      const store=createCatalogStore(catalogDB,seed);
      return reply(200,{data:await store[body[0]](...body.slice(1))});
    }catch(e){
      if(e.code==="stale_revision")return error(409,e.code,e.message);
      if(e.code==="invalid_catalog")return error(422,e.code,e.message);
      if(e.code==="undo_unavailable")return error(409,e.code,e.message);
      return error(503,"catalog_unavailable","Catalogo temporaneamente non disponibile.");
    }
  };
}
