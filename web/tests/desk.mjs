import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {webcrypto} from "node:crypto";

const page=readFileSync(process.argv[2],"utf8");
for(const [,js] of page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))new vm.Script(js);
const {deskApi,deskConditional,deskParts}=vm.runInNewContext(readFileSync("web/desk-parts.js","utf8")+readFileSync("web/desk-api.js","utf8")+"\n({deskApi,deskConditional,deskParts})",
 {crypto:webcrypto,TextDecoder,TextEncoder,Headers,Response,URL,response:(v,status=200)=>Response.json(v,{status}),ensureFinanceCategories:async()=>{}});
const origin="https://example.test";
const request=(hash="")=>new Request(origin+"/api/getLifeData",{method:"POST",headers:{Origin:origin,"X-LifeOS-Plans-Version":"2","X-Desk-Read":"1","X-Desk-Hash":hash}});
const first=await deskConditional(request(),Response.json({a:5}));
const hash=first.headers.get("X-Desk-Hash");
assert.equal(hash.length,64);
assert.equal((await deskConditional(request(hash),Response.json({a:5}))).status,204);
assert.equal((await deskConditional(request(hash),Response.json({a:6}))).status,200);
assert.equal((await deskConditional(request(hash),Response.json({a:5},{status:401}))).status,401);

const doc={days:Array(550).fill("12 hours"),changed:1};
const partial=request(hash);
partial.headers.set("X-Desk-Parts",JSON.stringify(await deskParts(doc)));
const delta=await deskConditional(partial,Response.json({...doc,changed:2}));
assert.deepEqual(await delta.json(),{reuse:["days"],value:{days:null,changed:2}});
let sql,params;
const env={DB:{prepare(q){sql=q;return {bind(...args){params=args;return {run:async()=>({meta:{changes:2}}),all:async()=>({results:[]})}}}}}};
const rows=[1,2].map(source_row=>({source_row,actual_date:"2026-02-01",amount:-1,description:"Test",category:"A",notes:source_row===1?null:"Test",next:"B"}));
const send=x=>deskApi("setDeskCategories",[x],env,request());
assert.equal((await send([...rows,rows[0]])).status,400);
assert.equal((await deskApi("getDeskRows",["2026-02-29","2026-03-01"],env,request())).status,400);
assert.equal((await send(rows)).status,200);
const update=sql,change=params;
await send(JSON.parse(change[0]).map(x=>({...x,notes:x.updated,category:"B",next:"A",restore:x.notes===null?"null":"text"})));
const undo=params;
await deskApi("getDeskRows",["2026-02-01","2026-02-01"],env,request());
const py=process.platform==="win32"?["py","-3"]:["python3"];
execFileSync(py[0],[...py.slice(1),"-c",`
import json,sqlite3,sys
sql,change,undo,query,args=json.load(sys.stdin)
db=sqlite3.connect(':memory:')
db.execute("create table movements(source_row integer primary key,actual_date,budget_date,description,amount,account,category,movement_type,counterparty_account,merchant,competence_months,budget_month,competence_end,monthly_share,status,notes)")
for i in [1,2,3]:
 db.execute("insert into movements(source_row,actual_date,description,amount,category,movement_type,notes) values(?,?, 'Test',-1,'A','Spesa',?)",(i,'2026-02-01' if i<3 else '2026-02-02',None if i==1 else 'Test'))
read=lambda: db.execute(query,args).fetchall()
before=read()
assert len(before)==2
db.execute(sql,change)
assert [r[6] for r in read()]==['B','B']
db.execute(sql,undo)
assert read()==before
db.execute("update movements set amount=-2 where source_row=2")
db.execute(sql,change)
assert [r[6] for r in read()]==['A','A']
`],{input:JSON.stringify([update,change,undo,sql,params])});
console.log("Scripts, validation, conditional sync, session expiry, SQL date range, group update, undo and conflict OK");
