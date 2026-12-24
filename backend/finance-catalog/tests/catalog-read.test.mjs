import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { readCatalog, readCategoryTotals } from '../infrastructure/read.mjs';
import { legacyPicker } from '../application/legacy-picker.mjs';
function fixture(){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON; CREATE TABLE movements(source_row INTEGER PRIMARY KEY, category TEXT, amount REAL, actual_date TEXT, account TEXT,status TEXT,movement_type TEXT);');
 sqlite.exec(readFileSync(new URL('../infrastructure/001-catalog.sql',import.meta.url),'utf8'));
 sqlite.exec(`INSERT INTO finance_catalog_revision VALUES('u',7),('v',2);
 INSERT INTO finance_category_groups_v2(account_id,id,name,sort_order) VALUES('u','transport','Trasporti',1),('u','home','Casa',2),('v','private','Private',1);
 INSERT INTO finance_categories_v2(account_id,id,group_id,name,normalized_name,kind,archived,sort_order) VALUES
 ('u','fuel','transport','Carburante','carburante','expense',0,1),('u','old','home','Oggetti','oggetti','expense',1,1),('u','income','home','Stipendio','stipendio','income',0,2),('v','secret','private','Secret','secret','expense',0,1);
 INSERT INTO finance_category_aliases_v2 VALUES('u','fuel','Benzina','historical'),('u','fuel','benzina','suggestion');
 INSERT INTO movements VALUES(1,'Benzina',-35,'2026-10-15','Trade Republic','Eseguito','Spesa'),(2,'Oggetti',-8,'2026-10-16','Revolut','Eseguito','Spesa'),(3,'Secret',-99,'2026-10-17','Revolut','Eseguito','Spesa'),(4,'Benzina',-20.19,'2026-10-17','Revolut','Eseguito','Spesa'),(5,'Benzina',-10,'2026-10-18','Revolut','Eseguito','Entrata');
 INSERT INTO finance_movement_category_v2 VALUES('u',1,'fuel','Benzina','manual',6),('u',2,'old','Oggetti','legacy',6),('v',3,'secret','Secret','manual',2),('u',4,'fuel','Benzina','manual',6),('u',5,'fuel','Benzina','manual',6);`);
 const db={prepare(sql){return {bind(...args){return {execute(){return {results:sqlite.prepare(sql).all(...args)}}}}}},async batch(stmts){sqlite.exec('BEGIN');try {const results=stmts.map(s=>s.execute());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e}},};
 return {db,sqlite};
}
test('current picker is projected from the same versioned catalog, not separate settings',async()=>{
 const {db,sqlite}=fixture();const snapshot=await readCatalog(db,'u');
 assert.equal(snapshot.revision,7);assert.equal(snapshot.version,2);assert.equal(snapshot.categories.length,3);
 assert.deepEqual(legacyPicker(snapshot),{groups:[{name:'Trasporti',items:['Carburante']}],income:['Stipendio']});
 const fuel=snapshot.categories.find(x=>x.id==='fuel');assert.deepEqual(fuel.legacyKeys,['Benzina']);
 assert.deepEqual(fuel.aliases,['benzina']);assert.equal(fuel.groupId,'transport');
 assert.equal(snapshot.categories.some(x=>x.name==='Secret'),false);
 assert.equal(await readCatalog(db,'missing'),null);sqlite.close();
});
test('report uses stable ids, current labels, archived history and integer-cent sums, never another principal',async()=>{
 const {db,sqlite}=fixture();
 assert.deepEqual(await readCategoryTotals(db,'u','2026-10-01','2026-11-01'),[
  {id:'fuel',name:'Carburante',archived:false,cents:5519}, {id:'old',name:'Oggetti',archived:true,cents:800}]);
 assert.deepEqual(await readCategoryTotals(db,'v','2026-10-01','2026-11-01'),[{id:'secret',name:'Secret',archived:false,cents:9900}]);
 const row=sqlite.prepare('SELECT category FROM movements WHERE source_row=1').get();assert.equal(row.category,'Benzina');sqlite.close();
});
