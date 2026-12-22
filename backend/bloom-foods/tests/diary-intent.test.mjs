import test from 'node:test';
import assert from 'node:assert/strict';
import {env} from './sqlite-env.mjs';
import {bloomFoodsAction} from '../bloomfoods.mjs';

const id='ab000000-0000-4000-8000-000000000022';
const token='10000000-0000-4000-8000-000000000001';
const row={id,at:'2026-12-21T08:15:00Z',modified:1797840960000,revision:0,
  name:'Prima',app:{id,diaryImportEvent:token}};
test('lost reply in second import batch recovers 201 distinct receipts across 80-ID reads',async()=>{
  const db=env();
  const call=(method,...args)=>bloomFoodsAction(db,method,args);
  const entries=Array.from({length:201},(_,i)=>{
    const key=id.slice(0,-12)+String(i).padStart(12,'0');
    return {...row,id:key,app:{id:key,diaryImportEvent:token.slice(0,-12)+String(i).padStart(12,'0')}};
  });
  const options={missingOnly:true};
  assert.equal((await call('importFoodDiary',entries.slice(0,200),options)).saved,200);
  const batch=db.DB.batch.bind(db.DB);
  db.DB.batch=async stmts=>{await batch(stmts);throw Error('interrupted second batch')};
  await assert.rejects(call('importFoodDiary',entries.slice(200),options),/interrupted/);
  db.DB.batch=batch;
  const lookup=ids=>call('listFoodDiary',Number.MAX_VALUE,ids);
  await assert.rejects(lookup(entries.slice(0,81).map(e=>e.id)),/Identificativi/);
  const recovered=new Map();
  for(let i=0;i<entries.length;i+=80){
    const keys=entries.slice(i,i+80).map(e=>e.id.toUpperCase());
    const page=await lookup(keys);
    for(const entry of page.entries)recovered.set(entry.id,entry.app.diaryImportEvent);
  }
  assert.equal(recovered.size,201);
  for(const entry of entries)assert.equal(recovered.get(entry.id),entry.app.diaryImportEvent);
  const last=entries.at(-1);
  assert.deepEqual(await call('deleteFoodDiaryEntry',last.id,last.modified+1,0),{deleted:true});
  const retry=await call('importFoodDiary',[last],options);
  assert.equal(retry.saved,0);
  assert.equal(retry.conflicts[0].deleted,true);
  assert.equal((await call('listFoodDiary',0)).entries.length,201);
});
test('lookup preserves newer web revisions and tombstones and rejects ambiguous requests',async()=>{
  const db=env();
  const call=(method,...args)=>bloomFoodsAction(db,method,args);
  const lookup=ids=>call('listFoodDiary',Number.MAX_VALUE,ids);
  await call('importFoodDiary',[row],{missingOnly:true});
  await call('saveFoodDiaryEntry',{...row,name:'Web',expectRevision:0});
  const [web]=(await lookup([id])).entries;
  assert.equal(web.revision,1);
  assert.equal(web.app.diaryImportEvent,token);
  assert.equal((await call('saveFoodDiaryEntry',{...row,modified:row.modified+1,expectRevision:0})).saved,false);
  await call('deleteFoodDiaryEntry',id,row.modified+2,1);
  assert.equal((await lookup([id])).entries[0].deleted,true);
  for(const ids of [[id,id.toUpperCase()],[],['bad'],Array(81).fill(id)]) {
    await assert.rejects(lookup(ids),/Identificativi/);
  }
});
test('recover an interrupted first insert before applying the next phone intent',async()=>{
  const db=env();
  const call=(method,...args)=>bloomFoodsAction(db,method,args);
  await call('listFoodDiary',0);
  const batch=db.DB.batch.bind(db.DB);
  db.DB.batch=async stmts=>{await batch(stmts);throw Error('lost reply')};
  await assert.rejects(call('importFoodDiary',[row],{missingOnly:true}),/lost reply/);
  db.DB.batch=batch;
  const newer={...row,name:'Dopo',app:{id},modified:row.modified+1};
  const retry=await call('importFoodDiary',[newer],{missingOnly:true});
  assert.equal(retry.conflicts[0].name,'Prima');
  const inspect=()=>call('listFoodDiary',Number.MAX_VALUE,[id.toUpperCase()]);
  const receipt=await inspect();
  assert.equal(receipt.importLookup,true);
  assert.equal(receipt.entries[0].app.diaryImportEvent,token);
  const result=await call('saveFoodDiaryEntry',{...newer,expectRevision:receipt.entries[0].revision});
  assert.equal(result.saved,true);
  assert.equal((await inspect()).entries[0].name,'Dopo');
  assert.equal((await call('listFoodDiary',0)).entries.length,1);
});
