import {test} from 'node:test';
import {createPeriodReader} from '../core/index.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createDiaryReader,readTargets,request,createState,navigate,percentage,rescaleRow,createDiaryRow} from '../core/index.js';

const {entries:[legacy,modern]}=JSON.parse(readFileSync(new URL('../../native-next/Tests/Fixtures/diary-capsules.json',import.meta.url)));

for (const period of [false,true]) test((period?'period':'day')+' rejects mismatched IDs before totals',async()=>{
  const day=legacy.day;
  const read=period?createPeriodReader():createDiaryReader();
  const run=async row=>{
    const state={day};
    const args=period?[{from:day,to:day}]:[];
    await read(state,...args,async()=>({entries:[row]}),()=>{});
    return state;
  };
  for(const id of [modern.id,null,42]){
    const bad=await run({...legacy,app:{...legacy.app,id}});
    assert.match(bad.error,/discordante/);
    assert.ok(!(bad.days||bad.entries)?.length);
  }
  const uuid='abcdef12-0000-4000-8000-000000000001';
  const old=structuredClone(legacy);
  delete old.app.id;
  for(const row of [old,modern,{...legacy,id:uuid,app:{...legacy.app,id:uuid.toUpperCase()}}]){
    const ok=await run(row);
    assert.equal(ok.error,'');
    assert.deepEqual(ok.days||ok.entries,[row]);
  }
});
test('entry identity, unit, totals, metadata and rounding share the native fixture',()=>{
  const before=structuredClone(legacy);
  const updated=rescaleRow(legacy,3);
  assert.deepEqual(legacy,before);
  assert.equal(updated.id,legacy.id);
  assert.equal(updated.app.id,legacy.id);
  assert.deepEqual(updated.app.nutrientValues,modern.app.nutrientValues);
  assert.equal(updated.app.supplementQuantity,3);
  assert.equal(updated.app.supplementUnit,'capsule');
  assert.equal(updated.grams,null);
  assert.equal(updated.ml,null);
  assert.equal(percentage(105,350),30);
  assert.equal(percentage(315,1400),23);
  assert.equal(percentage(315,3500),9);
  assert.equal(percentage(29,200),15);
  assert.equal(percentage(29,20),145);
  assert.equal(percentage(1,0),null);
  assert.equal(rescaleRow(updated,3),null);
  assert.equal(rescaleRow(updated,Infinity),null);
  assert.throws(()=>rescaleRow({...legacy,app:{...legacy.app,id:modern.id}},3),/discordante/);
});
test('mass and volume retain physical units, capsules never acquire grams',()=>{
  for(const [family,unit,g,ml] of [['meal','g',2,null],['drink','ml',null,2],['supplement','gram',2,null],['supplement','millilitre',null,2],['supplement','capsule',null,null]]){
    const food={name:'prova',family,basis:unit==='ml'?'ml':'g'};
    const row=createDiaryRow(food,2,unit,legacy.at,{base:2},{foodID:'test'});
    assert.deepEqual([row.grams,row.ml],[g,ml]);
    assert.equal(row.app.supplementQuantity,family==='supplement'?2:undefined);
    assert.deepEqual([rescaleRow(row,3).grams,rescaleRow(row,3).ml],[g?3:null,ml?3:null]);
  }
});
test('state factory and invalid navigation are isolated',()=>{
  const a=createState(new Date(2026,11,21)), b=createState(new Date(2026,11,21));
  a.loadRevision++;
  assert.equal(b.loadRevision,0);
  assert.equal(b.month,12);
  navigate('__proto__',b,{},{});
  assert.equal(b.view,'today');
});
test('HTTP transport preserves desk headers, JSON and conditional responses',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(url,'/api/getFinanceData');
    assert.equal(init.method,'POST');
    assert.equal(init.headers['X-Desk-Hash'],'prior');
    assert.equal(init.headers['X-LifeOS-Plans-Version'],'2');
    assert.equal(init.body,'[2026,12]');
    return new Response(null,{status:204,headers:{'X-Desk-Hash':'prior'}});
  });
  assert.deepEqual(await request('getFinanceData',[2026,12],'prior',{},{}),{same:true,deskHash:'prior'});
  assert.equal(fetch.mock.callCount(),1);
});
test('failed writes are never retried, HTML error pages do not become UI text',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response('<html>fixture</html>',{status:503}));
  await assert.rejects(request('saveFoodDiaryEntry',[],null,{},{}),/occupato/);
  assert.equal(fetch.mock.callCount(),1);
});

test('late error cannot clear a newer request for the same day',async()=>{
  const read=createDiaryReader();
  const diary={day:'2026-07-02'};
  let fail,finish,renders=0;
  const old=read(diary,()=>new Promise((_,reject)=>{fail=reject}),()=>renders++);
  const current=read(diary,()=>new Promise(resolve=>{finish=resolve}),()=>renders++);
  fail(Error('offline'));
  await old;
  assert.equal(diary.loading,true);
  assert.equal(renders,0);
  finish({entries:[modern]});
  await current;
  assert.deepEqual(diary.entries,[modern]);
  assert.equal(diary.error,'');
  assert.equal(renders,1);
});

test('retry only after cooldown, preserve successful goals and accept an explicit reset',async()=>{
  const diary={microGoals:{potassium:1400},fibreGoal:34};
  let calls=0, targets;
  const retry=()=>readTargets(diary,async (_, [key])=>{
    calls++;
    if (key==='nutrition-goals') {
      if(calls===2) throw Error('timeout');
      return {doc:{}};
    }
    return {doc:{calories:2300}};
  },targets!==undefined,t=>{targets=t},()=>{});
  await retry();
  assert.equal(diary.microGoals.potassium,1400);
  assert.equal(diary.fibreGoal,34);
  assert.equal(targets.kcal,2300);
  await retry();
  assert.equal(calls,2);
  diary.targetsRetryAt=Date.now()-1;
  await retry();
  assert.equal(calls,4);
  assert.deepEqual(diary.microGoals,{});
  assert.equal(diary.fibreGoal,30);
  assert.equal(diary.targetsRetryAt,0);
  await retry();
  assert.equal(calls,4);
});
test('only UUID identity tolerates changes in letter case',()=>{
  const edited=(id,embedded)=>rescaleRow({...legacy,id,app:{...legacy.app,id:embedded}},3);
  assert.throws(()=>edited('Personal-A','personal-a'),/discordante/);
  assert.equal(edited('Personal-A','Personal-A').app.id,'Personal-A');
  const uuid='a0000000-0000-4000-8000-00000000000b';
  assert.equal(edited(uuid,uuid.toUpperCase()).app.id,uuid);
});

test('missing settings response keeps cached goals, valid empty document resets them', async()=>{
  const diary={microGoals:{potassium:1400}};
  const refresh=(response)=>readTargets(diary, async (_, [key])=>
    key==='nutrition-goals' ? response : {doc:{}},false,()=>{},()=>{});
  await refresh(null);
  assert.deepEqual(diary.microGoals,{potassium:1400});
  assert.ok(diary.targetsRetryAt>Date.now());
  diary.targetsRetryAt=0;
  await refresh({doc:{micro:[]}});
  assert.deepEqual(diary.microGoals,{potassium:1400});
  diary.targetsRetryAt=0;
  await refresh({doc:{fibre:35}});
  assert.deepEqual(diary.microGoals,{});
  assert.equal(diary.fibreGoal,35);
});

test('invalid phone targets do not overwrite known goals or bypass cooldown',async()=>{
  const diary={microGoals:{potassium:1400},fibreGoal:35};
  let targets={kcal:2300,protein:150,carbs:250,fat:60,fromPhone:true};
  for(const doc of [{calories:true},{calories:'2500'},{calories:2200,protein:-5},{calories:2200,fat:Infinity}]){
    diary.targetsRetryAt=0;
    await readTargets(diary,async (_, [key])=>key==='nutrition-targets'?{doc}:{doc:{micro:{potassium:1400},fibre:35}},false,t=>targets=t,()=>{});
    assert.equal(targets.kcal,2300);
    assert.ok(diary.targetsRetryAt>Date.now());
  }
  diary.targetsRetryAt=0;
  await readTargets(diary,async (_, [key])=>key==='nutrition-targets'?{doc:{calories:2400,protein:160,carbohydrate:250,fat:65}}:{doc:{fibre:true}},false,t=>targets=t,()=>{});
  assert.equal(targets.kcal,2400);
  assert.equal(diary.fibreGoal,30);
  assert.equal(diary.targetsRetryAt,0);
});
test('diary response lacking entries is an error, explicit empty array is not',async()=>{
  const diary={day:'2026-07-14'};
  const read=createDiaryReader();
  await read(diary,async()=>({}),()=>{});
  assert.match(diary.error,/non valida/);
  await read(diary,async()=>({entries:[]}),()=>{});
  assert.equal(diary.error,'');
  assert.deepEqual(diary.entries,[]);
});
