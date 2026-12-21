import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {bloomFoodsAction} from "../bloomfoods.mjs";

const db = new DatabaseSync(":memory:");
const statement = (sql, args = []) => ({
  bind: (...next) => statement(sql, next),
  async run() { return {meta: db.prepare(sql).run(...args)}; },
  async first() { return db.prepare(sql).get(...args); },
  async all() { return {results: db.prepare(sql).all(...args)}; }
});
const env = {DB: {prepare: statement, async batch(items) {
  db.exec("BEGIN");
  try { const result = await Promise.all(items.map(item => item.run())); db.exec("COMMIT"); return result; }
  catch (error) { db.exec("ROLLBACK"); throw error; }
}}};
const since = new Date(Date.UTC(2026,0,1)).toISOString();
await bloomFoodsAction(env,"listFoodChanges",[since]);
const add = db.prepare("INSERT INTO web_foods SELECT ?,name,brand,family,basis,kcal,protein,carbs,fat,fibre,not_declared,micro,aliases,note,? FROM web_foods WHERE id = ?");
await bloomFoodsAction(env, "saveFood", [{id:"seed",name:"Cibo sintetico",family:"grain",basis:"g",kcal:100,protein:1,carbs:24,fat:0}]);
db.prepare("UPDATE web_foods SET updated_at = ? WHERE id = ?").run(since,"seed");
for(let i=1;i<=2001;i++) add.run("food-"+i,new Date(Date.parse(since)+i).toISOString(),"seed");
db.prepare("INSERT INTO web_food_tombstones (id,at) VALUES (?,?)").run("deleted",new Date(Date.parse(since)+3000).toISOString());
const first = await bloomFoodsAction(env,"listFoodChanges",[since]);
const second = await bloomFoodsAction(env,"listFoodChanges",[first.stamp]);
const ids=new Set([...first.foods,...second.foods].map(food=>food.id));
assert.equal(first.foods.length,2000);
assert.deepEqual(first.deleted,[]);
assert.deepEqual(second.deleted,["deleted"]);
assert.equal(ids.size,2001);
const transferDone = await bloomFoodsAction(env,"listFoodChanges",[second.stamp]);
assert.deepEqual(transferDone.foods,[]);
assert.deepEqual(transferDone.deleted,[]);
assert.equal(transferDone.stamp,second.stamp);

const tie = new Date(Date.parse(since)+1999).toISOString();
db.prepare("UPDATE web_foods SET updated_at = ? WHERE id IN ('food-2000','food-2001')").run(tie);
db.prepare("UPDATE web_food_tombstones SET at = ? WHERE id = 'deleted'").run(tie);
const joint = await bloomFoodsAction(env,"listFoodChanges",[since]);
assert.equal(joint.foods.length,2001);
assert.deepEqual(joint.deleted,["deleted"]);
assert.equal(joint.stamp,tie);

db.exec("DELETE FROM web_foods; DELETE FROM web_food_tombstones");
const remove = db.prepare("INSERT INTO web_food_tombstones (id,at) VALUES (?,?)");
for(let i=1;i<=2001;i++) remove.run("gone-"+i,new Date(Date.parse(since)+i).toISOString());
await bloomFoodsAction(env, "saveFood", [{id:"last",name:"Cibo prova",family:"grain",basis:"g",kcal:100,protein:1,carbs:24,fat:0}]);
const deletes = await bloomFoodsAction(env,"listFoodChanges",[since]);
const last = await bloomFoodsAction(env,"listFoodChanges",[deletes.stamp]);
assert.equal(deletes.deleted.length,2000);
assert.deepEqual(deletes.foods,[]);
assert.deepEqual(last.deleted,["gone-2001"]);
assert.deepEqual(last.foods.map(row=>row.id),["last"]);
console.log("Catalog delta: retained omitted insert and delete rows, no duplicates, whole mixed cohort at shared page boundary, and empty tail.");
