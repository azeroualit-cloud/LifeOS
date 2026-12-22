import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {env} from './sqlite-env.mjs';
import {bloomFoodsAction} from '../bloomfoods.mjs';

const key='finance-categories', t=1797840960000;
const original={groups:[{name:'Auto',items:['Benzina','Taxis – città','Spesa, A=B']},{name:'Casa',items:['Oggetti']}],income:['Rimborsi']};
const moved={groups:[{name:'Trasporti',items:['Benzina','Taxis – città','Spesa, A=B','Oggetti']}],income:['Rimborsi']};
const call=(e,method,args)=>bloomFoodsAction(e,method,args);
const save=(e,doc,when,...rest)=>call(e,'saveSettings',[key,doc,when,...rest]);
const get=e=>call(e,'getSettings',[key]);

function interleave(e, doc, modified) {
  const prepare=e.DB.prepare;
  e.DB.prepare=sql=>{
    const statement=prepare(sql);
    if(sql.startsWith('INSERT INTO web_settings')){
      const run=statement.run;
      statement.run=async()=>{
        e.DB.prepare=prepare;
        e.sqlite.prepare('UPDATE web_settings SET doc=?,modified=? WHERE key=?').run(JSON.stringify(doc),modified,key);
        return run();
      };
    }
    return statement;
  };
}

test('older concurrent category document cannot overwrite newer catalogue',async()=>{
  const e=env();assert.equal((await save(e,original,t)).saved,true);
  interleave(e,moved,t+20);
  const stale=await save(e,{...original,income:['Old draft']},t+10);
  assert.equal(stale.saved,false);
  assert.deepEqual(stale.doc,moved);
  assert.deepEqual((await get(e)).doc,moved);
});
test('optional compare version rejects stale admin draft even with newer client clock',async()=>{
  const e=env();
  const first=await save(e,original,t,0);assert.equal(first.saved,true);
  const changed=await save(e,moved,t+1,first.modified);assert.equal(changed.saved,true);
  const stale=await save(e,original,t+100,first.modified);
  assert.equal(stale.saved,false);assert.deepEqual(stale.doc,moved);
  interleave(e,original,t+101);
  const race=await save(e,moved,t+200,changed.modified);
  assert.equal(race.saved,false);assert.deepEqual(race.doc,original);
});
test('same-clock category writes issue distinct modified tokens',async()=>{
  const e=env();const a=await save(e,original,t);
  const b=await save(e,moved,t,a.modified);
  assert.equal(b.saved,true);assert.ok(b.modified>a.modified);
  const stale=await save(e,original,t+100,a.modified);
  assert.equal(stale.saved,false);assert.deepEqual(stale.doc,moved);
});
test('shared catalogue accepts earlier valid shapes, custom names, duplicate leaves and preserves extras',async()=>{
  const e=env();
  const doc={schema:2,groups:[{name:'Tecnologia 🔌',items:['Spesa, A=B','<Nome>','Benzina','Benzina'],stableID:'local-1'},{name:'Nuovo gruppo',items:[],metadata:{custom:true}}],future:{keep:'yes'}};
  assert.deepEqual((await save(e,doc,t)).doc,doc);
  assert.deepEqual((await get(e)).doc,doc);
  const empty=await save(e,{},t+1);assert.equal(empty.saved,true);assert.deepEqual(empty.doc,{});
});
test('invalid new category shapes do not replace stored valid or legacy docs',async()=>{
  const e=env();await save(e,original,t);
  for(const doc of [
    {groups:'Auto'}, {groups:[{name:'Auto',items:[7]}]}, {groups:[{name:'',items:['Benzina']}]},
    {groups:[{name:'Auto',items:[{}]}]}, {groups:[{name:'Auto',items:['  ']}]},
    {groups:[]}, {groups:[{name:'Auto',items:['Benzina']}],income:[null]}
  ]) {
    await assert.rejects(save(e,doc,t+1),/Categor|categorie/i);
    assert.deepEqual((await get(e)).doc,original);
  }
  for(const expected of [-1,'0',true,null]) await assert.rejects(save(e,moved,t+2,expected),/Versione/);
  const legacy={groups:[{name:'Auto',items:[8]}]};
  e.sqlite.prepare('UPDATE web_settings SET doc=? WHERE key=?').run(JSON.stringify(legacy),key);
  assert.deepEqual((await get(e)).doc,legacy,'do not silently rewrite old stored documents');
});
test('other settings keep old same-timestamp protocol and no category validation',async()=>{
  const e=env(), k='nutrition-goals';
  await call(e,'saveSettings',[k,{micro:{magnesium:350}},t]);
  const b=await call(e,'saveSettings',[k,{micro:{magnesium:400}},t]);
  assert.equal(b.modified,t);assert.equal(b.doc.micro.magnesium,400);
});

test('moving/renaming the Admin catalogue never rewrites movement keys or historical query',async()=>{
  const e=env();
  await save(e,original,t);
  // Historical checked-in Worker query, not a claim about a newer deployed Worker.
  // Seed the relevant ledger and its already classified projection, then execute
  // its exact period function unchanged. Settings edits may not mutate either.
  e.sqlite.exec("CREATE TABLE movements(source_row INTEGER PRIMARY KEY,actual_date TEXT,account TEXT,status TEXT,movement_type TEXT,amount REAL,category TEXT); CREATE TABLE movement_financial_categories(movement_source_row INTEGER PRIMARY KEY,detail_category TEXT); CREATE TABLE financial_category_rules(detail_category TEXT);");
  e.sqlite.exec("INSERT INTO movements VALUES(1,'2026-10-15','Trade Republic','Eseguito','Spesa',-35,'Benzina'),(2,'2026-10-16','Trade Republic','Eseguito','Spesa',-8,'Oggetti'); INSERT INTO movement_financial_categories VALUES(1,'Benzina'),(2,'Oggetti'); INSERT INTO financial_category_rules VALUES('Benzina');");
  const source=readFileSync(new URL('../../../manual/build-67/worker.js',import.meta.url),'utf8');
  const start=source.indexOf('async function getFinanceCategoryPeriod(');
  const end=source.indexOf('async function writeAction(',start);
  assert.ok(start>=0&&end>start);
  const period=runInNewContext(source.slice(start,end)+';getFinanceCategoryPeriod',{ensureFinanceCategories:async()=>{}});
  const read=async()=>JSON.parse(JSON.stringify(await period(e,'2026-10',3)));
  const before=await read();
  await save(e,moved,t+1);
  assert.deepEqual(await read(),before);
  await save(e,{groups:[{name:'Trasporti',items:['Carburante','Oggetti']}],income:['Rimborsi']},t+2);
  assert.deepEqual(await read(),before);
  assert.deepEqual(before.months[2].categories,[{name:'Benzina',amount:35},{name:'Oggetti',amount:8}]);
  assert.equal(e.sqlite.prepare('SELECT detail_category FROM financial_category_rules').get().detail_category,'Benzina');
  assert.equal(e.sqlite.prepare('SELECT category FROM movements WHERE source_row=1').get().category,'Benzina');
});

test('D1-shaped acknowledgement and absent expected version do not create stale catalogue',async()=>{
  const e=env(), prepare=e.DB.prepare;
  e.DB.prepare=sql=>{
    const statement=prepare(sql), run=statement.run;
    statement.run=async()=>{
      const r=await run();
      return Object.hasOwn(r,'changes')?{meta:{changes:Number(r.changes)}}:r;
    };
    return statement;
  };
  assert.equal((await save(e,original,t,123)).saved,false);
  assert.deepEqual((await get(e)).doc,{});
  assert.equal((await save(e,original,t,0)).saved,true);
  assert.equal((await save(e,moved,t+1,0)).saved,false);
  assert.deepEqual((await get(e)).doc,original);
});

test('category version capability and echoed condition are scoped to this route',async()=>{
 const e=env();
 assert.equal((await get(e)).financeCategoryRevision,1);
 assert.equal((await get(e)).modified,0);
 const saved=await save(e,original,t,0);assert.equal(saved.financeCategoryRevision,1);assert.equal(saved.checkedModified,0);
 const legacy=await save(e,moved,t+1);assert.equal(legacy.financeCategoryRevision,1);assert.equal(legacy.checkedModified,undefined);
 const rejected=await save(e,original,t+2,saved.modified);assert.equal(rejected.saved,false);assert.equal(rejected.checkedModified,saved.modified);
 assert.equal((await call(e,'getSettings',['nutrition-goals'])).financeCategoryRevision,undefined);
});
