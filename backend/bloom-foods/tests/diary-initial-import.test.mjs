import test from 'node:test';
import assert from 'node:assert/strict';
import {env} from './sqlite-env.mjs';
import {bloomFoodsAction} from '../bloomfoods.mjs';

const id='ab000000-0000-4000-8000-000000000022';
const at='2026-12-21T08:15:00Z', modified=1797840960000;
const web={id,at,name:'Web',modified,revision:7,app:{id}};
const phone={...web,id:id.toUpperCase(),name:'Telefono',modified:modified+5000};
test('a concurrent web insert wins even after the initial phone statement was prepared',async()=>{
  const db=env();
  const call=(method,...args)=>bloomFoodsAction(db,method,args);
  assert.equal((await call('listFoodDiary',Number.MAX_VALUE)).missingOnly,true);
  const prepare=db.DB.prepare;
  db.DB.prepare=sql=>{
    const statement=prepare(sql);
    if(sql.startsWith('INSERT INTO web_food_diary')){
      const run=statement.run;
      statement.run=async()=>{
        db.DB.prepare=prepare;
        await call('saveFoodDiaryEntry',web);
        return run();
      };
    }
    return statement;
  };
  const result=await call('importFoodDiary',[phone],{missingOnly:true});
  assert.equal(result.saved,0);
  assert.equal(result.conflicts[0].name,'Web');
  assert.deepEqual((await call('listFoodDiary',0)).entries,result.conflicts);
});
for (const deleted of [false,true]) test('initial import preserves '+(deleted?'tombstone':'web edit')+' despite phone clock skew',async()=>{
  const db=env();
  const call=(method,...args)=>bloomFoodsAction(db,method,args);
  await call('saveFoodDiaryEntry',web);
  if(deleted)await call('deleteFoodDiaryEntry',id,modified+1);
  const before=(await call('listFoodDiary',0)).entries;
  const fresh={...phone,id:'unseen',app:{}};
  const result=await call('importFoodDiary',[phone,fresh],{missingOnly:true});
  const rows=(await call('listFoodDiary',0)).entries;
  assert.deepEqual(rows.filter(r=>r.id!=='unseen'),before);
  assert.equal(result.saved,1);
  assert.equal(result.skipped,1);
  assert.deepEqual(result.conflicts,before);
  const replay=await call('importFoodDiary',[phone,fresh],{missingOnly:true});
  assert.equal(replay.saved,0);
  assert.deepEqual((await call('listFoodDiary',0)).entries,rows);
});
