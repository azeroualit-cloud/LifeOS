import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
const script = process.platform === "win32" ? ["py","-3"] : ["python3"];
const source = execFileSync(script[0], [...script.slice(1),"scripts/d1-reads110.py",process.argv[2]], {encoding:"utf8", maxBuffer:16*1024*1024});
execFileSync(process.execPath, ["--input-type=module","--check"], {input:source});
const extract = (start,end) => source.slice(source.indexOf(start), source.indexOf(end,source.indexOf(start)));
const {legacyRows110, readLegacyContext} = vm.runInNewContext(extract("function legacyRows110","async function loadFinance") + extract("async function readLegacyContext","__name(readLegacyContext") + "({legacyRows110,readLegacyContext})");
const row = {movement_type:"Spesa",amount:-30,actual_date:"2026-09-10"};
const rows=[{...row,source_row:12},{...row,source_row:3},{...row,source_row:5,amount:0},{...row,source_row:6,movement_type:"Trasferimento"},{...row,source_row:7,actual_date:"2026-03-10"}];
const projected=legacyRows110(rows,[{movement_source_row:12,treatment:"recovery"}]);
assert.deepEqual(Array.from(projected,r=>[r.source_row,r.treatment]),[[7,null],[3,null],[12,"recovery"]]);
assert.equal(rows[0].treatment,undefined);
let queries=0;
const db={prepare(sql){ if(sql.includes("FROM movements m")) queries++; return {all:async()=>({results:[]})}; }};
for(const data of [projected,[]]) assert.equal((await readLegacyContext(db,{},data)).movements,data);
assert.equal(queries,0);
await readLegacyContext(db,{});
assert.equal(queries,1);
console.log("Worker syntax, ordering, policies, empty history and SQL fallback OK");

const page = JSON.parse(source.match(/var APP_HTML = ("(?:[^"\\]|\\.)*");/)[1]);
for (const [,code] of page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) new vm.Script(code);
const calls=[];
const client = vm.runInNewContext(page.slice(page.indexOf("async function reportMonths110"),page.indexOf("async function stLoad()")) + "reportMonths110",{
  lifeOSLocalMode:{mode:"server"},navigator:{onLine:true},
  workerRequest:async (method,args)=>{calls.push([method,...args]);return {transactions:[{date:"2026-01-03"},{date:"2026-12-01"}]};}
});
const months=Array.from({length:12},(_,i)=>"2026-"+String(i+1).padStart(2,"0"));
const grouped=await client(months);
assert.equal(grouped["2026-01"].transactions.length,1);
assert.equal(grouped["2026-02"].transactions.length,0);
assert.deepEqual(calls,[["getReportSpending110","2026-01","2026-12"]]);
const report=vm.runInNewContext(extract("async function reportSpending110","const financeReads110")+"reportSpending110",{ensureFinanceCategories:async()=>{}});
let bounds;
const env={DB:{prepare:()=>({bind:(...args)=>{bounds=args;return {all:async()=>({results:[]})};}})}};
await report(env,"2026-01","2026-12");
assert.deepEqual(bounds,["2026-01-01","2027-01-01"]);
await assert.rejects(report(env,"2026-00","2026-12"));
await assert.rejects(report(env,"2020-12","2026-12"));
console.log("Inline scripts, single yearly read, date bounds OK");
