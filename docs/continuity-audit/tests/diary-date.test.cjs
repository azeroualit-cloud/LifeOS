const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const test=require("node:test");
const [, , before, after]=process.argv;
function pair(html){
  const hit=fs.readFileSync(html,"utf8").match(/async function fdLoad\(\) \{[\s\S]*?\n\}/);
  const gate=fs.readFileSync(html,"utf8").match(/if \(fd.entries === null && .*fdLoad\(\);/);
  assert(hit&&gate);
  return hit[0]+"\nfunction enter() {"+gate[0]+"}";
}
async function load(path, patched){
  const pending=[];
  const data={fd:{day:"2026-03-11",entries:null},state:{view:"nutrition"},fdRomeDay:()=>"2026-03-11",
    workerRequest:(op,args)=>new Promise((resolve,reject)=>pending.push({day:args[0],resolve,reject})),renderNutrition:()=>{}};
  const ctx=vm.createContext(data);
  vm.runInContext(pair(path),ctx);
  const a=ctx.enter();
  ctx.fd.day="2026-03-10";ctx.fd.entries=null;ctx.enter();
  if(patched){
    assert.deepEqual(pending.map(r=>r.day),["2026-03-11","2026-03-10"]);
    pending[1].resolve({entries:[{id:"correct",day:"2026-03-10",potassium:17}]});
    await new Promise(setImmediate);
    pending[0].reject(new Error("Old request response"));
    await new Promise(setImmediate);
    assert.equal(ctx.fd.entries[0].id,"correct");
    assert.equal(ctx.fd.error,"");
    assert.equal(ctx.fd.loading,false);
  }else{
    assert.deepEqual(pending.map(r=>r.day),["2026-03-11"]);
    pending[0].resolve({entries:[{id:"stale",day:"2026-03-11",potassium:900}]});
    await new Promise(setImmediate);await a;
    assert.equal(ctx.fd.day,"2026-03-10");
    assert.equal(ctx.fd.entries[0].day,"2026-03-11");
  }
}
test("live snapshot can display previous request's entries under newly selected day",()=>load(before,false));
test("offline candidate accepts latest response and ignores even stale failures",()=>load(after,true));
