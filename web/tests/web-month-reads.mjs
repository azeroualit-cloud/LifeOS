import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const path = process.argv[2];
const original = readFileSync(path,"utf8");
const [python,...args] = process.platform==="win32" ? ["py","-3"] : ["python3"];
const patched = execFileSync(python,[...args,"scripts/web-month-reads.py",path],{encoding:"utf8",maxBuffer:32*1024*1024});
execFileSync(process.execPath,["--input-type=module","--check"],{input:patched});
assert.match(patched,/const scratch110 = \{\s+compareMonths:/);
assert.equal(patched.match(/var APP_HTML = .*/)[0],original.match(/var APP_HTML = .*/)[0]);

// Run both actual query blocks with identical synthetic D1 results.
async function exercise(source, detail, empty, compare=true) {
  const pos = source.indexOf("const [m, e, c, snapshots, events,",source.indexOf("async function loadFinance("));
  assert.ok(pos>0);
  const read = vm.runInNewContext("(async (env,lightweight,scratch)=>{"+
    source.slice(pos,source.indexOf("const config = [",pos))+
    "return [m,e,c,snapshots,events,categoryRows,categoryMappings,utilityConfig]})",{structuredClone});
  let queries=0, value=12;
  const env={DB:{prepare(sql){
    queries++;
    const row={value};
    if(sql.includes("resolved_category")) Object.assign(row,{resolved_category:"A",financial_category_id:2});
    return {all:async()=>({results:empty?[]:[row]}),first:async()=>({value})};
  }}};
  const scratch={compareMonths:compare};
  const first=await read(env,!detail,scratch);
  const saved=JSON.stringify(first);
  for(const item of first) if(item.results?.length) item.results[0].value=999;
  const second=compare?await read(env,true,scratch):null;
  const count=queries;
  value=76;
  for(const next of [{compareMonths:false},undefined]){
    const fresh=await read(env,true,next);
    if(!empty) assert.equal(fresh[0].results[0].value,76);
    assert.equal(next?.monthInputs,undefined);
  }
  return {data:JSON.stringify([saved,second]),count};
}
for(const detail of [true,false]) for(const empty of [true,false]) for(const compare of [true,false]){
  const a=await exercise(original,detail,empty,compare);
  const b=await exercise(patched,detail,empty,compare);
  assert.equal(a.data,b.data);
  assert.equal(a.count-b.count,compare?5:0);
}
console.log("8 cases OK. Same inputs, 5 fewer queries per comparison, fresh next request.");
