import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readCatalog } from '../infrastructure/read.mjs';
import { changeCatalog } from '../application/mutate.mjs';
import { legacyPicker } from '../application/legacy-picker.mjs';

test('workerd D1: concurrent commands, replay and legacy projection share catalog without ledger mutation',async()=>{
 const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:'export default { fetch(){return new Response("synthetic test only")}}',compatibilityDate:'2026-12-01',d1Databases:{DB:'rework-catalog-synthetic'},d1Persist:false}));
 try{
  const db=await mf.getD1Database('DB');
  const schema=readFileSync(new URL('../infrastructure/001-catalog.sql',import.meta.url),'utf8').replace(/^\s*--.*$/gm,'');
  const seed=`CREATE TABLE movements(source_row INTEGER PRIMARY KEY, category TEXT); ${schema}
    INSERT INTO finance_catalog_revision VALUES('u',1);
    INSERT INTO finance_category_groups_v2(account_id,id,name) VALUES('u','auto','Auto'),('u','home','Casa');
    INSERT INTO finance_categories_v2(account_id,id,group_id,name,normalized_name,kind) VALUES('u','fuel','auto','Benzina','benzina','expense');
    INSERT INTO movements VALUES(1,'Benzina'); INSERT INTO finance_movement_category_v2 VALUES('u',1,'fuel','Benzina','manual',1);`;
  await db.batch(seed.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  const a={requestId:'a',expectedRevision:1,command:{type:'rename',id:'fuel',name:'Carburante',aliasPreviousName:true}};
  const b={requestId:'b',expectedRevision:1,command:{type:'move',id:'fuel',groupId:'home'}};
  const results=await Promise.all([changeCatalog(db,'u',a),changeCatalog(db,'u',b)]);
  assert.deepEqual(results.map(r=>r.status).sort(),['applied','stale']);
  const winner=results[0].status==='applied'?a:b;assert.deepEqual(await changeCatalog(db,'u',winner),{status:'applied',revision:2});
  const loser=winner===a?b:a;const second={...loser,requestId:'next',expectedRevision:2};
  assert.deepEqual(await changeCatalog(db,'u',second),{status:'applied',revision:3});
  assert.deepEqual(legacyPicker(await readCatalog(db,'u')),{groups:[{name:'Casa',items:['Carburante']}],income:[]});
  assert.equal((await db.prepare('SELECT category FROM movements WHERE source_row=1').first()).category,'Benzina');
  assert.equal((await db.prepare('SELECT label_at_write FROM finance_movement_category_v2 WHERE movement_source_row=1').first()).label_at_write,'Benzina');
 }finally{await mf.dispose()}
});
