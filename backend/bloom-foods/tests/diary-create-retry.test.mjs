import {test} from 'node:test';
import assert from 'node:assert/strict';
import {env} from './sqlite-env.mjs';
import {bloomFoodsAction} from '../bloomfoods.mjs';
const id='ABCDEF00-0000-4000-8000-000000000022';
const entry={id,at:'2026-12-21T08:15:00Z',name:'Capsule',grams:null,ml:null,kcal:null,protein:null,carbs:null,fat:null,fibre:null,revision:0,modified:1777777777777,app:{id,supplementQuantity:2,supplementUnit:'capsule'}};
const setup=()=>{const db=env();return {db,action:(method,args)=>bloomFoodsAction(db,method,args)}};
test('safe retry inserts once, exact receipt repeated without changing revision',async()=>{
 const {action}=setup();
 const first=await action('retryFoodDiaryCreate',[entry]);assert.equal(first.saved,true);assert.equal(first.retryOnly,1);
 assert.deepEqual(await action('retryFoodDiaryCreate',[entry]),first);
 const alias={...entry,id:id.toLowerCase(),app:{...entry.app,id:id.toLowerCase()}};
 assert.deepEqual(await action('retryFoodDiaryCreate',[alias]),first);
 const rows=(await action('listFoodDiary',[0])).entries;assert.equal(rows.length,1);assert.equal(rows[0].revision,0);
 const mismatch=await action('retryFoodDiaryCreate',[{...entry,app:{...entry.app,supplementQuantity:'2'}}]);
 assert.equal(mismatch.saved,false);assert.deepEqual(mismatch.entry,first.entry);
});
test('retry never overwrites newer or tombstoned row even after date moved',async()=>{
 const {action}=setup();
 await action('saveFoodDiaryEntry',[entry]);
 const edited=await action('saveFoodDiaryEntry',[{...entry,at:'2026-12-22T09:00:00Z',name:'edited',modified:entry.modified+1}]);
 const conflict=await action('retryFoodDiaryCreate',[entry]);assert.equal(conflict.saved,false);assert.deepEqual(conflict.entry,edited.entry);
 await action('deleteFoodDiaryEntry',[id,entry.modified+2,1]);
 const tomb=(await action('listFoodDiary',[0])).entries[0];assert.equal(tomb.deleted,true);
 assert.deepEqual((await action('retryFoodDiaryCreate',[entry])).entry,tomb);
 assert.deepEqual((await action('listFoodDiary',[0])).entries,[tomb]);
});
test('retry legacy mixed-case ambiguous IDs returns no confirmation and never writes',async()=>{
 const {db,action}=setup();await action('saveFoodDiaryEntry',[entry]);
 const columns='id,day,at,name,grams,ml,kcal,protein,carbs,fat,fibre,revision,modified,deleted,app';
 db.sqlite.prepare(`INSERT INTO web_food_diary(${columns}) SELECT ?,day,at,name,grams,ml,kcal,protein,carbs,fat,fibre,revision,modified,deleted,app FROM web_food_diary WHERE id=?`).run('aBcDEF00-0000-4000-8000-000000000022',id);
 const before=(await action('listFoodDiary',[0])).entries;
 assert.deepEqual(await action('retryFoodDiaryCreate',[entry]),{saved:false,retryOnly:1});
 assert.deepEqual((await action('listFoodDiary',[0])).entries,before);
});
