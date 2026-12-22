import test from 'node:test';
import assert from 'node:assert/strict';
import {env} from './sqlite-env.mjs';
import {bloomFoodsAction} from '../bloomfoods.mjs';

const id='aa000000-0000-4000-8000-000000000022';
const t=1797840960000, at='2026-12-21T08:15:00Z';
const row=(name,modified,extra={})=>({id,at,name,modified,revision:0,app:{supplementUnit:'capsule',supplementQuantity:2},...extra});
const save=(e,r)=>bloomFoodsAction(e,'saveFoodDiaryEntry',[r]);
const del=(e,modified,...rest)=>bloomFoodsAction(e,'deleteFoodDiaryEntry',[id,modified,...rest]);
const current=e=>e.sqlite.prepare('SELECT * FROM web_food_diary WHERE id=?').get(id);

// SQLite commits the competing edit after the handler reads its original row
// and just before its SQL mutation. No sleeps, remote DB, or mocked read result.
function interleave(e, modified, revision, deleted=0) {
  const prepare=e.DB.prepare;
  e.DB.prepare=sql=>{
    const s=prepare(sql);
    if (/^(INSERT INTO web_food_diary|UPDATE web_food_diary SET deleted)/.test(sql)) {
      const run=s.run;
      s.run=async()=>{
        e.DB.prepare=prepare;
        e.sqlite.prepare('UPDATE web_food_diary SET name=?,modified=?,revision=?,deleted=? WHERE id=?').run('competing',modified,revision,deleted,id);
        return run();
      };
    }
    return s;
  };
}

test('older edit cannot overwrite a concurrent newer edit or tombstone',async()=>{
  for (const deleted of [0,1]) {
    const e=env(); await save(e,row('original',t));
    interleave(e,t+30,8,deleted);
    const stale=await save(e,row('stale',t+20));
    assert.equal(stale.saved,false);
    assert.equal(stale.entry.name,'competing');
    assert.equal(current(e).revision,8);
    assert.equal(current(e).deleted,deleted);
  }
});
test('older deletion cannot remove a concurrent edit',async()=>{
  const e=env(); await save(e,row('original',t));
  interleave(e,t+30,8);
  const stale=await del(e,t+20);
  assert.equal(stale.deleted,false);
  assert.equal(stale.entry.name,'competing');
  assert.equal(current(e).deleted,0);
});
test('revision increments from the row at atomic write and old clients remain compatible',async()=>{
  const e=env(); await save(e,row('original',t));
  interleave(e,t+10,8);
  const fresh=await save(e,row('newer',t+20));
  assert.equal(fresh.saved,true);
  assert.equal(fresh.entry.revision,9);
  assert.equal((await del(e,t+30)).deleted,true);
  assert.equal(current(e).revision,10);
});
test('version-aware stale draft or undo cannot overwrite a newer row regardless of client clock',async()=>{
  const e=env(); await save(e,row('original',t));
  assert.equal((await save(e,row('edit',t+10,{expectRevision:0}))).saved,true);
  assert.equal((await save(e,row('stale',t+50,{expectRevision:0}))).saved,false);
  assert.equal((await del(e,t+60,0)).deleted,false);
  assert.equal(current(e).name,'edit');
  assert.equal((await del(e,t+70,1)).deleted,true);
  assert.equal((await save(e,row('stale revival',t+80,{expectRevision:1}))).saved,false);
  assert.equal(current(e).deleted,1);
});
test('version is checked inside both SQL writes, not just during read',async()=>{
  for (const deletion of [false,true]) {
    const e=env(); await save(e,row('original',t));
    interleave(e,t+10,8);
    const answer=deletion?await del(e,t+20,0):await save(e,row('stale revision',t+20,{expectRevision:0}));
    assert.equal(deletion?answer.deleted:answer.saved,false);
    assert.equal(current(e).revision,8);
  }
});
test('invalid preconditions rejected and absent expected row not created',async()=>{
  const e=env();
  for (const v of [-1,1.5,'1',true,null]) {
    await assert.rejects(save(e,row('bad',t,{expectRevision:v})),/Revisione/);
    await assert.rejects(del(e,t,v),/Revisione/);
  }
  assert.equal((await save(e,row('absent',t,{expectRevision:0}))).saved,false);
  assert.equal(current(e),undefined);
});
test('D1-shaped mutation receipts distinguish no-op and applied writes',async()=>{
  const e=env(), prepare=e.DB.prepare;
  e.DB.prepare=sql=>{
    const s=prepare(sql), run=s.run;
    s.run=async()=>{
      const r=await run();
      return Object.hasOwn(r,'changes')?{meta:{changes:Number(r.changes)}}:r;
    };
    return s;
  };
  assert.equal((await save(e,row('initial',t))).saved,true);
  assert.equal((await save(e,row('new',t+10,{expectRevision:0}))).saved,true);
  assert.equal((await del(e,t+20,0)).deleted,false);
  assert.equal((await del(e,t+20,1)).deleted,true);
});
