import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
const schema=new URL('../infrastructure/001-catalog.sql',import.meta.url);
const make=()=>{const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON;');
  db.exec(`CREATE TABLE movements(source_row INTEGER PRIMARY KEY, category TEXT, amount REAL);
    INSERT INTO movements VALUES(1,'Benzina',-35),(2,'Sconosciuta',-10);`);
  db.exec(readFileSync(schema,'utf8'));return db;};
function seed(db){
  db.prepare('INSERT INTO finance_catalog_revision(account_id,revision) VALUES(?,?)').run('a',1);
  db.prepare('INSERT INTO finance_category_groups_v2(account_id,id,name) VALUES(?,?,?)').run('a','auto','Auto');
  db.prepare('INSERT INTO finance_category_groups_v2(account_id,id,name) VALUES(?,?,?)').run('a','casa','Casa');
  db.prepare('INSERT INTO finance_categories_v2(account_id,id,group_id,name,normalized_name,kind) VALUES(?,?,?,?,?,?)').run('a','fuel','auto','Benzina','benzina','expense');
  db.prepare('INSERT INTO finance_movement_category_v2(account_id,movement_source_row,category_id,label_at_write,provenance,catalog_revision) VALUES(?,?,?,?,?,?)').run('a',1,'fuel','Benzina','manual',1);
}
test('additive schema preserves original ledger and stable identity through rename, move and archive',()=>{
  const db=make();seed(db);const before=db.prepare('SELECT * FROM movements ORDER BY source_row').all();
  db.exec("UPDATE finance_categories_v2 SET name='Carburante',normalized_name='carburante',group_id='casa',archived=1 WHERE account_id='a' AND id='fuel'");
  assert.deepEqual(db.prepare('SELECT * FROM movements ORDER BY source_row').all(),before);
  const row=db.prepare(`SELECT c.id,c.name,c.group_id,c.archived,m.label_at_write,m.provenance FROM finance_movement_category_v2 m JOIN finance_categories_v2 c ON c.account_id=m.account_id AND c.id=m.category_id`).get();
  assert.deepEqual({...row},{id:'fuel',name:'Carburante',group_id:'casa',archived:1,label_at_write:'Benzina',provenance:'manual'});
  assert.throws(()=>db.exec("DELETE FROM finance_categories_v2 WHERE account_id='a' AND id='fuel'"),/FOREIGN KEY/);
  assert.equal(db.prepare('SELECT count(*) n FROM finance_movement_category_v2').get().n,1,'Unknown category stays unresolved');db.close();
});
test('DB rejects duplicate aliases, cross-account references and invalid category kinds',()=>{
  const db=make();seed(db);db.exec("INSERT INTO finance_catalog_revision VALUES('b',1); INSERT INTO finance_category_groups_v2(account_id,id,name) VALUES('b','other','Other')");
  const cat=db.prepare('INSERT INTO finance_categories_v2(account_id,id,group_id,name,normalized_name,kind) VALUES(?,?,?,?,?,?)');
  assert.throws(()=>cat.run('b','bad','auto','Bad','bad','expense'),/FOREIGN KEY/);
  assert.throws(()=>cat.run('a','bad','auto','Bad','bad','invalid'),/CHECK/);
  assert.throws(()=>cat.run('a','dup','auto','BENZINA','benzina','expense'),/UNIQUE/);
  const alias=db.prepare('INSERT INTO finance_category_aliases_v2(account_id,category_id,alias_key,alias_type) VALUES(?,?,?,?)');
  alias.run('a','fuel','gas','suggestion');
  assert.throws(()=>alias.run('a','fuel','gas','suggestion'),/UNIQUE/);
  assert.throws(()=>alias.run('b','fuel','gas','suggestion'),/FOREIGN KEY/);
  db.close();
});
