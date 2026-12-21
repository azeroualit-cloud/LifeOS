import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { bloomFoodsAction } from "../bloomfoods.mjs";

const db = new DatabaseSync(":memory:");
const reads = [];
function prepare(sql, params = []) {
  return {
    bind: (...args) => prepare(sql, args),
    async first() { return db.prepare(sql).get(...params) ?? null; },
    async all() {
      const results = db.prepare(sql).all(...params);
      reads.push({count:results.length, bytes:Buffer.byteLength(JSON.stringify(results))});
      return {results};
    },
    async run() { return {meta:db.prepare(sql).run(...params)}; }
  };
}
const env = { DB:{prepare, batch:statements => Promise.all(statements.map(s => s.run()))}};
const read = (action, ...args) => bloomFoodsAction(env, action, args);
await read("getBloom");
db.exec("BEGIN");
const food=db.prepare("INSERT INTO web_foods (id,name,updated_at) VALUES (?,?,?)");
const bloom=db.prepare("INSERT INTO web_bloom_items (id,title,body,notes,modified_at) VALUES (?,?,?,?,?)");
const byName = ["Alfa", "Beta", "Delta"];
const long = "🍎".repeat(220) + " end";
for(let n=0;n<3;n++) {
  food.run("p"+n, byName[n], "2026-01-01T00:00:00.000Z");
  bloom.run("p"+n, byName[n], long, long, n+1);
}
for (const table of ["web_foods_app","web_bloom_app"]) {
  const values = db.prepare("INSERT INTO "+table+"(id,app) VALUES(?,?)");
  values.run("p0", JSON.stringify({unit:"capsule", size:2}));
  values.run("p1", "{invalid");
  const extra = JSON.stringify({data:"t".repeat(2048)});
  for(let n=0;n<4000;n++) values.run("unused-"+n, extra);
}
db.exec("COMMIT");
reads.length=0;
const [foods, notes] = await Promise.all([read("listFoods"), read("getBloom")]);
assert.deepEqual(foods.foods.map(row=>[row.name,row.app]), [
  ["Alfa",{unit:"capsule",size:2}],["Beta",{}],["Delta",{}]
]);
assert.deepEqual(notes.items.map(row=>[row.title,row.app]), [
  ["Delta",{}],["Beta",{}],["Alfa",{unit:"capsule",size:2}]
]);
assert(notes.items.every(row=>row.bodyLength===long.length && row.body===long.slice(0,300) && row.notes===long.slice(0,300)));
const summary=reads.reduce((a,r)=>({queries:a.queries+1,rows:a.rows+r.count,bytes:a.bytes+r.bytes}),{queries:0,rows:0,bytes:0});
if(process.env.BASELINE) {
  assert.equal(summary.queries,5);
  assert.equal(summary.rows,8010);
} else {
  assert.equal(summary.queries,3);
  assert.equal(summary.rows,6);
  assert(summary.bytes<12000);
}
console.log(JSON.stringify(summary));

// Precisely check the existing 5,000-record caps and that metadata from both edges survives.
db.exec("BEGIN");
const extra = db.prepare("INSERT INTO web_foods_app (id,app) VALUES (?,?)");
for(let n=0;n<5100;n++){
  const id="new-"+String(n).padStart(4,"0");
  food.run(id,id,"2026-01-01T00:00:00.000Z");
  bloom.run(id,id,"body","notes",n+10);
  extra.run(id, JSON.stringify({index:n}));
}
db.exec("COMMIT");
const limitedFood=await read("listFoods");
const limitedBloom=await read("getBloom");
assert.equal(limitedFood.foods.length,5000);
assert.deepEqual(limitedFood.foods[4999].app,{index:4996});
assert.equal(limitedBloom.items.length,5000);
assert.equal(limitedBloom.items[0].id,"new-5099");
