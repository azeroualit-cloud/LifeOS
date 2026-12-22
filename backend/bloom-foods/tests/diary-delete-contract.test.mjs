import {test} from 'node:test';
import assert from 'node:assert/strict';
import {env} from './sqlite-env.mjs';
import {bloomFoodsAction} from '../bloomfoods.mjs';

test('phone edit and delete use server revision despite newer phone time and independent Health revision',async()=>{
  const db=env();
  const call=(name,...args)=>bloomFoodsAction(db,name,args);
  const id='aa000000-0000-4000-8000-000000000022';
  const at='2026-12-21T08:15:00Z', modified=1797840960000;
  const base={id,at,name:'Capsule',modified,revision:73,app:{id,supplementUnit:'capsule',supplementQuantity:2}};
  const save=row=>call('saveFoodDiaryEntry',row);
  assert.equal((await save(base)).entry.revision,73);
  const web=await save({...base,expectRevision:73,name:'Sito'});
  assert.equal(web.entry.revision,74);
  const phone={...base,revision:0,expectRevision:73,modified:modified+5000,
    app:{...base.app,revision:2,supplementQuantity:3}};
  assert.deepEqual(await save(phone),{saved:false,entry:web.entry});
  assert.deepEqual(await call('deleteFoodDiaryEntry',id,phone.modified,73),{deleted:false,entry:web.entry});
  const retry=await save({...phone,expectRevision:74});
  assert.equal(retry.saved,true);
  assert.equal(retry.entry.revision,75);
  assert.equal(retry.entry.app.revision,2);
  assert.equal(retry.entry.app.supplementQuantity,3);
  assert.deepEqual(await call('deleteFoodDiaryEntry',id,phone.modified+1,75),{deleted:true});
});

test('native deletion responses distinguish rejected live row, tombstone, success and absence',async()=>{
  const db=env();
  const id='aa000000-0000-4000-8000-000000000022';
  const at='2026-12-21T08:15:00Z', t=1797840960000;
  const act=(method,args)=>bloomFoodsAction(db,method,args);
  const row={id,at,name:'Newer',modified:t+50,revision:0,app:{supplementQuantity:2,supplementUnit:'capsule'}};
  assert.equal((await act('saveFoodDiaryEntry',[row])).saved,true);
  const conflict=await act('deleteFoodDiaryEntry',[id,t]);
  assert.equal(conflict.deleted,false);assert.equal(conflict.entry.id,id);
  assert.equal(conflict.entry.deleted,false);assert.equal(conflict.entry.modified,t+50);
  assert.deepEqual(await act('deleteFoodDiaryEntry',[id,t+60]),{deleted:true});
  const tombstone=await act('deleteFoodDiaryEntry',[id,t+55]);
  assert.equal(tombstone.deleted,false);assert.equal(tombstone.entry.deleted,true);
  assert.deepEqual(await act('deleteFoodDiaryEntry',['aa000000-0000-4000-8000-000000000023',t+60]),{deleted:false});
});
