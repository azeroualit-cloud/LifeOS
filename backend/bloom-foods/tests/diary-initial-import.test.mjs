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

test('missing-only import prevalidates all stable IDs and payloads before any write',async()=>{
 const db=env(),call=(method,...args)=>bloomFoodsAction(db,method,args);
 for(const invalid of [{...phone,id:undefined,app:{}},{...phone,id:'bad-date',app:{},at:'invalid'},{...phone,id:'bad-revision',app:{},revision:Infinity}]){
  await assert.rejects(call('importFoodDiary',[{...phone,id:'fresh',app:{}},invalid],{missingOnly:true}));
  assert.deepEqual((await call('listFoodDiary',0)).entries,[]);
 }
 await assert.rejects(call('importFoodDiary',[phone,web],{missingOnly:true}),/Identificativo.*duplicato/i);
 assert.deepEqual((await call('listFoodDiary',0)).entries,[]);
 // Non-UUID keys retain exact case-sensitive identity.
 const lower={...phone,id:'legacy-key',app:{}},upper={...phone,id:'Legacy-key',app:{}};
 const result=await call('importFoodDiary',[lower,upper],{missingOnly:true});assert.equal(result.saved,2);
});
test('mixed-case historical UUID is preserved and indexed, never inserted again',async()=>{
 const db=env(),call=(method,...args)=>bloomFoodsAction(db,method,args);
 const mixed='aB000000-0000-4000-8000-000000000022';
 await call('saveFoodDiaryEntry',{...web,id:mixed,app:{id:mixed}});
 const result=await call('importFoodDiary',[phone],{missingOnly:true});
 assert.equal(result.saved,0);assert.equal(result.conflicts[0].id,mixed);
 assert.equal((await call('listFoodDiary',0)).entries.length,1);
 const plan=db.sqlite.prepare('EXPLAIN QUERY PLAN SELECT * FROM web_food_diary WHERE id COLLATE NOCASE=?').all(phone.id);
 assert.match(plan.map(p=>p.detail).join(' '),/USING INDEX web_food_diary_id_nocase/);
});
test('ambiguous historic UUID case aliases do not select a winner or insert any later/earlier rows',async()=>{
 const db=env(),call=(method,...args)=>bloomFoodsAction(db,method,args);
 await call('saveFoodDiaryEntry',{...web,id:'aB000000-0000-4000-8000-000000000022',app:{}});
 await call('saveFoodDiaryEntry',{...web,id:'Ab000000-0000-4000-8000-000000000022',app:{}});
 const before=(await call('listFoodDiary',0)).entries;assert.equal(before.length,2);
 await assert.rejects(call('importFoodDiary',[{...phone,id:'new-key',app:{}},phone],{missingOnly:true}),/ambiguo/i);
 assert.deepEqual((await call('listFoodDiary',0)).entries,before);
});
test('missingOnly capability has exact per-row receipts; retry after lost receipt never changes stored data',async()=>{
 const db=env(),call=(method,...args)=>bloomFoodsAction(db,method,args);
 const probe=await call('listFoodDiary',Number.MAX_VALUE);assert.equal(probe.missingOnlyReceipts,1);
 const batch=db.DB.batch.bind(db.DB);let corrupt=true;
 db.DB.batch=async stmts=>{const results=await batch(stmts);if(corrupt){corrupt=false;return [{},...results.slice(1)]}return results};
 await assert.rejects(call('importFoodDiary',[phone],{missingOnly:true}),/Importazione.*verificare/i);
 const before=(await call('listFoodDiary',0)).entries;assert.equal(before.length,1);
 const replay=await call('importFoodDiary',[phone],{missingOnly:true});assert.deepEqual(replay.inserted,[]);assert.deepEqual(replay.conflicts,before);
 const fresh={...phone,id:'later',app:{},revision:3};const inserted=await call('importFoodDiary',[fresh],{missingOnly:true});
 assert.deepEqual(inserted.inserted,[{id:'later',modified:fresh.modified,revision:3}]);
 assert.deepEqual(inserted.conflicts,[]);
 assert.equal((await call('listFoodDiary',0)).entries.length,2);
 const legacy=await call('importFoodDiary',[{...fresh,id:'legacy',app:{}}]);assert.deepEqual(legacy,{saved:1,skipped:0});
});

test('insert receipt remains the committed version even if web edits before response arrives',async()=>{
 const db=env(),call=(method,...args)=>bloomFoodsAction(db,method,args);
 await call('listFoodDiary',0);
 const batch=db.DB.batch.bind(db.DB);let intercepted=false;
 db.DB.batch=async stmts=>{const results=await batch(stmts);if(!intercepted){intercepted=true;await call('saveFoodDiaryEntry',{...phone,name:'Web later',modified:phone.modified+1,revision:0})}return results};
 const result=await call('importFoodDiary',[phone],{missingOnly:true});
 assert.deepEqual(result.inserted,[{id:phone.id,modified:phone.modified,revision:phone.revision}]);
 assert.equal((await call('listFoodDiary',0)).entries[0].name,'Web later');
 assert.equal((await call('listFoodDiary',0)).entries[0].revision,phone.revision+1);
});
