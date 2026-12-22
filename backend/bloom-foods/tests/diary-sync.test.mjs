import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {env} from './sqlite-env.mjs';
import {bloomFoodsAction} from '../bloomfoods.mjs';

const fixture = JSON.parse(readFileSync(new URL('../../../native-next/Tests/Fixtures/diary-capsules.json',import.meta.url)));
test('Worker rejects mismatched IDs before touching the diary',async()=>{
  const db=env();
  const row=fixture.entries[0];
  for(const id of ['00000000-0000-4000-8000-000000000022',null,7]){
    await assert.rejects(bloomFoodsAction(db,'saveFoodDiaryEntry',[{...row,app:{...row.app,id}}]),/Identificativo/);
  }
  assert.equal((await bloomFoodsAction(db,'listFoodDiary',[0])).entries.length,0);
});
test('Worker response for native decoder matches legacy and full payloads',async()=>{
  const db=env();
  for(const row of fixture.entries){
    await bloomFoodsAction(db,'saveFoodDiaryEntry',[row]);
  }
  const response=await bloomFoodsAction(db,'listFoodDiary',[0]);
  assert.deepEqual({...response,now:fixture.now},fixture);
});
test('a UUID with phone casing edits the legacy row without cloning it',async()=>{
  const db=env();
  const id='aa000000-0000-4000-8000-000000000022';
  const base={...fixture.entries[0],id};
  await bloomFoodsAction(db,'saveFoodDiaryEntry',[base]);
  const phone={...base,id:id.toUpperCase(),app:{...base.app,id:id.toUpperCase()},modified:base.modified+1};
  await bloomFoodsAction(db,'saveFoodDiaryEntry',[phone]);
  const entries=(await bloomFoodsAction(db,'listFoodDiary',[0])).entries;
  assert.equal(entries.length,1);
  assert.equal(entries[0].id,id);
  assert.equal(entries[0].modified,phone.modified);
  await bloomFoodsAction(db,'deleteFoodDiaryEntry',[phone.id,phone.modified+1]);
  assert.equal((await bloomFoodsAction(db,'listFoodDiary',[0])).entries[0].deleted,true);
});
