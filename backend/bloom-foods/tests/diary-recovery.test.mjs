import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { bloomFoodsAction } from "../bloomfoods.mjs";

const source = readFileSync(new URL("../../../web/worker.mjs", import.meta.url), "utf8");
const mod = readFileSync(new URL("../bloomfoods.mjs", import.meta.url), "utf8");
const hook = "      const result = await writeAction(env, method, args);";
assert.equal(source.split(hook).length,2,"same authenticated hook as deploy-bloom-foods-93.py");
const bundle = mod + "\n" + source.replace(hook, "      const bloomFoods = await bloomFoodsAction(env, method, args);\n      if (bloomFoods !== undefined) return response(bloomFoods);\n" + hook);
const load = async code => (await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"))).default;
const [worker,oldWorker] = await Promise.all([load(bundle),load(source)]);
const table = new DatabaseSync(":memory:");
const statements = [];
const prepare = sql => {
  statements.push(sql);
  let args = [];
  return { bind(...x){args=x;return this;},
    async first(){return table.prepare(sql).get(...args)??null;},
    async all(){return {results:table.prepare(sql).all(...args)};},
    async run(){const r=table.prepare(sql).run(...args);return {...r,meta:{changes:Number(r.changes)}};}
  };
};
const DB={prepare,async batch(list){
  table.exec("BEGIN");try{const result=[];for(const stmt of list)result.push(await stmt.run());table.exec("COMMIT");return result;}
  catch(e){table.exec("ROLLBACK");throw e;}
}};
const origin="https://synthetic.invalid";
const password="fixture-only-not-a-real-password-recovery";
const auth=await worker.fetch(new Request(origin+"/auth/login",{
  method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({user:"nas",password})
}),{DB,APP_PASSWORD:password}, {waitUntil(){}});
assert.equal(auth.status,200);
const cookie=auth.headers.get("set-cookie").split(";")[0];
const request=(args, signed=true, selected=worker)=>selected.fetch(new Request(origin+"/api/getFoodDiaryRecoveryRows",{
  method:"POST",headers:{origin,"content-type":"application/json",...(signed?{cookie}:{})},body:JSON.stringify(args)
}),{DB,APP_PASSWORD:password},{waitUntil(){}});
const e={DB};
const a="41cd003f-be89-4d28-89a8-5aae00f99012";
const tomb="53cd003f-be89-4d28-89a8-5aae00f99012";
const missing="64cd003f-be89-4d28-89a8-5aae00f99012";
const modified=1795800000000;
const save=(id,name)=>bloomFoodsAction(e,"saveFoodDiaryEntry",[{id,at:"2026-11-27T18:00:00Z",modified,name,revision:0,app:{supplementUnit:"capsule",supplementQuantity:2}}]);
await save(a,"Synthetic lowercase");
await save(a.toUpperCase(),"Synthetic duplicate casing");
await save(tomb,"Synthetic tombstone");
await bloomFoodsAction(e,"deleteFoodDiaryEntry",[tomb,modified+1]);
assert.equal((await bloomFoodsAction(e,"listFoodDiary",[modified+1])).entries.length,0);
assert.equal((await request([[a]],false)).status,401);
const noHook=await request([[a]],true,oldWorker);
assert.equal(noHook.status,400);
assert.match(await noHook.text(),/Operazione non disponibile/);
for(const ids of [[...Array.from({length:33},()=>a)],["no"],a,[null]]) assert.equal((await request([ids])).status,400);
// Worker and fixture use separate module instances: initialize endpoint schema first.
assert.equal((await request([[a]])).status,200);
const start=statements.length;
const answer=await request([[a.toUpperCase(),a,tomb.toUpperCase(),missing]]);
assert.equal(answer.status,200);
const data=await answer.json();
assert.equal(data.version,1);
assert.deepEqual(new Set(data.entries.map(row=>row.id)),new Set([a,a.toUpperCase(),tomb]));
assert.equal(data.entries.find(row=>row.id===tomb).deleted,true);
assert.equal(data.entries.find(row=>row.id===a).app.supplementQuantity,2);
assert.equal(data.entries.find(row=>row.id===a).modified,modified);
assert.deepEqual(statements.slice(start).map(x=>x.startsWith("SELECT * FROM web_food_diary WHERE id IN (")),[true],"bounded lookup is the only SQLite statement after setup");
const plan=table.prepare("EXPLAIN QUERY PLAN "+statements.at(-1)).all(...Array(6).fill(a));
assert(plan.some(r=>/SEARCH.*INDEX/.test(r.detail)));
assert.deepEqual(await (await request([[]])).json(),{version:1,entries:[]});
console.log("Diary recovery Worker: authenticated HTTP only, old Worker compatibility, UUID cap/validation, indexed reads, case ambiguity, tombstone, and old row beyond cursor.");
