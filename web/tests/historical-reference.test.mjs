import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';
import {historicalReference,coverageContract,executedScope} from '../features/finance/historical-reference.js';
const query={categoryId:'stable-fuel-001',currentMonth:'2026-07',scope:executedScope};
const row=(month,spentCents,coverage='complete')=>({month,coverage,categories:[{id:query.categoryId,spentCents}]});
const snapshot=(months,scope=executedScope)=>({contract:coverageContract,scope,months});

test('audited v1 category report executes correct SQL scope but provides no completeness or stable category ID',async()=>{
  const text=readFileSync(new URL('../../manual/build-67/worker.js',import.meta.url),'utf8');
  const start='async function getFinanceCategoryPeriod(env, last, count) {';
  const end='\nasync function writeAction(';
  assert.equal(text.split(start).length,2);
  const fn=text.slice(text.indexOf(start),text.indexOf(end,text.indexOf(start)));
  const report=new Function('ensureFinanceCategories',fn+'\nreturn getFinanceCategoryPeriod;')(async()=>{});
  const db=env();
  db.sqlite.exec('CREATE TABLE movements(source_row INTEGER, actual_date TEXT, category TEXT, amount REAL, account TEXT, status TEXT, movement_type TEXT); CREATE TABLE movement_financial_categories(movement_source_row INTEGER,detail_category TEXT);');
  const insert=db.sqlite.prepare('INSERT INTO movements VALUES (?,?,?,?,?,?,?)');
  insert.run(1,'2026-05-01','Benzina',-210,'Trade Republic','Eseguito','Spesa');
  insert.run(2,'2026-06-02','Benzina',-225,'Revolut','Eseguito','Spesa');
  insert.run(3,'2026-06-03','Benzina',-100,'Other','Eseguito','Spesa');
  insert.run(4,'2026-06-04','Benzina',-100,'Revolut','In attesa','Spesa');
  insert.run(5,'2026-06-05','Benzina',-100,'Revolut','Eseguito','Entrata');
  const actual=await report(db,'2026-07',3);
  assert.deepEqual(actual,{version:1,months:[
    {month:'2026-05',categories:[{name:'Benzina',amount:210}]},
    {month:'2026-06',categories:[{name:'Benzina',amount:225}]},
    {month:'2026-07',categories:[]}]});
  assert.deepEqual(historicalReference(actual,query),{available:false,reason:'coverage-contract-missing'});
});

test('proven same scope, explicit closed consecutive observations give median reference; partial current month excluded',()=>{
  const r=historicalReference(snapshot([row('2026-07',99999,'partial'),row('2026-06',22500),row('2026-05',21000)]),query);
  assert.equal(r.available,true);assert.equal(r.referenceCents,21750);
  assert.deepEqual(r.observations.map(x=>x.month),['2026-06','2026-05']);
  const median=historicalReference(snapshot([row('2026-06',22500),row('2026-05',21000),row('2026-04',90000)]),query);
  assert.equal(median.referenceCents,22500);
});

test('never invent zero or skip gap, wrong scope, missing stable ID, duplicate month',()=>{
  const valid=[row('2026-06',22500),row('2026-05',21000)];
  assert.equal(historicalReference(snapshot(valid,'all-accounts'),query).reason,'scope-mismatch');
  assert.equal(historicalReference(snapshot([row('2026-06',22500),row('2026-04',21000)]),query).available,false);
  assert.equal(historicalReference(snapshot([row('2026-06',22500),row('2026-05',21000,'unknown')]),query).available,false);
  assert.equal(historicalReference(snapshot([row('2026-06',22500),{month:'2026-05',coverage:'complete',categories:[]}]),query).available,false);
  assert.equal(historicalReference(snapshot([...valid,valid[0]]),query).reason,'ambiguous-month');
  assert.equal(historicalReference(snapshot([row('2026-06',0),row('2026-05',0)]),query).referenceCents,0);
});
