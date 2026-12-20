import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {startStage} from "./stage-server.mjs";
import {createCatalogRPC} from "../rpc.mjs";
import {shippedFinanceCatalog} from "../shipped.mjs";

const rename=[{op:"rename",id:"grocery",label:"Spesa"}];
const archive=[{op:"archive",id:"people"}];
async function base(t){
  const dir=await mkdtemp(join(tmpdir(),"lifeos-fc-http-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
}
function request(stage,body,options={}){
  return fetch(stage.origin+"/api/finance-catalog-stage",{
    method:"POST",headers:{origin:stage.origin,cookie:stage.session,"content-type":"application/json",...options.headers},
    body:options.raw??JSON.stringify(body),...(options.extra??{})
  });
}
test("HTTP staging: authenticated read, impact, concurrent first commit, restart, undo; movement fixture unchanged",async t=>{
  const dir=await base(t);let stage=await startStage({directory:dir});
  t.after(()=>stage.close());
  const read=await request(stage,["read"]);assert.equal(read.status,200);
  assert.match(read.headers.get("cache-control"),/no-store/);
  assert.deepEqual((await read.json()).data,{revision:0,doc:shippedFinanceCatalog(),canUndo:false});
  const p=await request(stage,["preview",0,rename]);assert.equal((await p.json()).data.rewrittenMovements,0);
  const both=await Promise.all([request(stage,["commit",0,rename]),request(stage,["commit",0,archive])]);
  assert.deepEqual(both.map(x=>x.status).sort(),[200,409]);
  const result=(await both.find(x=>x.status===200).json()).data;
  assert.equal(result.revision,1);
  assert.deepEqual(stage.rows(),["Alimentari","Persone"]);
  await stage.close();stage=await startStage({directory:dir});
  assert.deepEqual((await (await request(stage,["read"])).json()).data,result);
  const undo=await request(stage,["undo",1]);assert.equal(undo.status,200);
  assert.equal((await undo.json()).data.revision,2);
  assert.deepEqual(stage.rows(),["Alimentari","Persone"]);
});
test("HTTP staging fails closed on missing identity, cross-origin, wrong method and oversized request",async t=>{
  const stage=await startStage({directory:await base(t)});t.after(()=>stage.close());
  const cases=[
    [403,["read"],{headers:{cookie:""}}],
    [403,["commit",0,rename],{headers:{origin:"http://example.test"}}],
    [415,["read"],{headers:{"content-type":"text/plain"}}],
    [400,null,{raw:"{"}],
    [400,["commit",-1,archive],{}],
    [400,["__proto__"],{}],
    [413,["read"],{raw:" ".repeat(25000)}],
    [413,["read"],{extra:{body:new ReadableStream({start(c){c.enqueue(new Uint8Array(25000));c.close();}}),duplex:"half"}}],
    [422,["commit",0,[{op:"archive",id:"salary"}]],{}],
    [409,["undo",0],{}]
  ];
  for(const [status,body,opts] of cases){
    const res=await request(stage,body,opts);
    assert.equal(res.status,status,JSON.stringify(body));assert.ok((await res.json()).error);
  }
  assert.equal((await fetch(stage.origin+"/api/finance-catalog-stage")).status,405);
  const read=await request(stage,["read"]);assert.equal((await read.json()).data.revision,0);
});
test("no stage binding and disabled mode fail closed without contacting storage",async()=>{
  let n=0;
  const db={prepare(){n++;throw Error("must not access");}};
  const req=()=>new Request("http://stage.test/api/finance-catalog-stage",{method:"POST",headers:{origin:"http://stage.test","content-type":"application/json"},body:'["read"]'});
  assert.equal((await createCatalogRPC({catalogDB:db,auth:()=>true})(req())).status,404);
  assert.equal((await createCatalogRPC({enabled:true,auth:()=>true})(req())).status,404);
  assert.equal(n,0);
});
