// Reproduces an existing catalog delta bug. The assertions describe the audited Worker, not desired behavior.
// A repair should assert that both pages together deliver all 2001 food rows without skipping the tombstone.
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {bloomFoodsAction} from "../../../backend/bloom-foods/bloomfoods.mjs";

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
assert.deepEqual(first.deleted,["deleted"]);
assert.equal(ids.has("food-2001"),false);
console.log("Reproduced: a newer deletion advances the cursor beyond catalog inserts omitted by the 2000-row page limit; 1 of 2001 synthetic foods never arrives.");
