import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { changeCatalog } from '../application/mutate.mjs';
import { readCatalog } from '../infrastructure/read.mjs';
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON; CREATE TABLE movements(source_row INTEGER PRIMARY KEY, category TEXT);');
 sqlite.exec(readFileSync(new URL('../infrastructure/001-catalog.sql',import.meta.url),'utf8'));
 sqlite.exec(`INSERT INTO finance_catalog_revision VALUES('u',1);
 INSERT INTO finance_category_groups_v2(account_id,id,name) VALUES('u','auto','Auto'),('u','home','Casa');
 INSERT INTO finance_categories_v2(account_id,id,group_id,name,normalized_name,kind) VALUES('u','fuel','auto','Benzina','benzina','expense'),('u','service','auto','Manutenzione','manutenzione','expense');
 INSERT INTO finance_category_aliases_v2 VALUES('u','fuel','Benzina','historical');
 INSERT INTO movements VALUES(1,'Benzina'); INSERT INTO finance_movement_category_v2 VALUES('u',1,'fuel','Benzina','manual',1);`);
 const db={prepare(sql){return {bind(...args){return {execute(){return {results:sqlite.prepare(sql).all(...args)}}}}}},async batch(stmts){sqlite.exec('BEGIN');try {const results=stmts.map(s=>s.execute());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e}},};
 return {db,sqlite};
}
const rename={requestId:'rename-1',expectedRevision:1,command:{type:'rename',id:'fuel',name:'Carburante',aliasPreviousName:true}};
test('mutation CAS, retry receipt and conflicting reuse, with history intact',async()=>{
 const {db,sqlite}=fixture();const first=await changeCatalog(db,'u',rename);
 assert.deepEqual(first,{status:'applied',revision:2});
 const retry=await changeCatalog(db,'u',rename);assert.deepEqual(retry,{status:'applied',revision:2});
 assert.deepEqual(await changeCatalog(db,'u',{...rename,command:{...rename.command,name:'Altro'}}),{status:'request_conflict'});
 assert.deepEqual(await changeCatalog(db,'u',{requestId:'stale',expectedRevision:1,command:{type:'move',id:'fuel',groupId:'home'}}),{status:'stale',revision:2});
 const snapshot=await readCatalog(db,'u');const item=snapshot.categories.find(c=>c.id==='fuel');
 assert.equal(item.name,'Carburante');assert.deepEqual(item.aliases,['benzina']);assert.equal(item.groupId,'auto');
 assert.equal(sqlite.prepare('SELECT category FROM movements').get().category,'Benzina');
 assert.equal(sqlite.prepare('SELECT label_at_write FROM finance_movement_category_v2').get().label_at_write,'Benzina');sqlite.close();
});
test('two simultaneous writes to the same revision cannot both succeed; no receipt for invalid mutation',async()=>{
 const {db,sqlite}=fixture();const move={requestId:'move-1',expectedRevision:1,command:{type:'move',id:'fuel',groupId:'home'}};
 const result=await Promise.all([changeCatalog(db,'u',rename),changeCatalog(db,'u',move)]);
 assert.deepEqual(result.map(r=>r.status).sort(),['applied','stale']);
 const snapshot=await readCatalog(db,'u');assert.equal(snapshot.revision,2);
 await assert.rejects(changeCatalog(db,'u',{requestId:'collision',expectedRevision:2,command:{type:'rename',id:'fuel',name:'Manutenzione'}}),/ambiguous/i);
 assert.equal(sqlite.prepare('SELECT count(*) n FROM finance_catalog_receipts_v2').get().n,1);
 assert.equal((await readCatalog(db,'u')).revision,2);sqlite.close();
});
