import test from 'node:test';
import assert from 'node:assert/strict';
import {env} from './sqlite-env.mjs';
import {bloomFoodsAction} from '../bloomfoods.mjs';

const at='2026-07-14T00:00:00.001Z';
function catalog(e) {
  return cursor => bloomFoodsAction(e,'listFoodChanges',[cursor]);
}
test('same millisecond delete, reinsert and edit arrive once per state',async()=>{
  const e=env(), read=catalog(e);
  await read(null);
  e.sqlite.prepare('INSERT INTO web_foods(id,name,updated_at) VALUES (?,?,?)').run('a','Pane',at);
  const initial=await read(null);
  assert.deepEqual((await read(initial.stamp)).foods,[]);
  e.sqlite.exec("DELETE FROM web_foods WHERE id='a'");
  e.sqlite.prepare('UPDATE web_food_tombstones SET at=?').run(at);
  const gone=await read(initial.stamp);
  assert.deepEqual(gone.deleted,['a']);
  assert.deepEqual((await read(gone.stamp)).deleted,[]);
  assert.deepEqual((await read(at)).deleted,['a'],'old ISO cursor');
  e.sqlite.prepare('INSERT INTO web_foods(id,name,updated_at) VALUES (?,?,?)').run('a','Pane',at);
  const back=await read(gone.stamp);
  assert.deepEqual(back.foods.map(f=>f.id),['a']);
  e.sqlite.exec("UPDATE web_foods SET name='Pane nuovo' WHERE id='a'");
  const updated=await read(back.stamp);
  assert.deepEqual(updated.foods.map(f=>f.name),['Pane nuovo']);
  assert.deepEqual((await read(updated.stamp)).foods,[]);
});

test('large import does not lose a tie or skip later deletions',async()=>{
  const e=env(), read=catalog(e);
  const empty=await read(null);
  e.sqlite.prepare(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<2001)
    INSERT INTO web_foods(id,name,updated_at) SELECT i,'Pane',? FROM n`).run(at);
  e.sqlite.exec("INSERT INTO web_food_tombstones VALUES('old','2026-07-14T00:00:00.002Z')");
  const page=await read(empty.stamp);
  const next=await read(page.stamp);
  assert.equal(page.full,false);
  assert.equal(new Set([...page.foods,...next.foods].map(f=>f.id)).size,2001);
  assert.deepEqual([...page.deleted,...next.deleted],['old']);
  assert.deepEqual((await read(next.stamp)).foods,[]);
});
