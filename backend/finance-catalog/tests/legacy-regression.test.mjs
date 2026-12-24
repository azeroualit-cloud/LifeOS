import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Exact deployed artifact, not altered legacy or a fabricated reproducer.
const raw = readFileSync(join(homedir(),'lifeos','LifeOS-dot-floating-glass-1223','web','local-preview','glass-paired-release','worker-release.mjs'));
assert.equal(createHash('sha256').update(raw).digest('hex'),'12d13b32111eb4c20c330277d0a41872f12e4fccf7292c3a0f6634fc7317d044');
const src=raw.toString('utf8');
function fn(start,end,scope){
  const a=src.indexOf(`async function ${start}(`), b=src.indexOf(end,a);
  assert.ok(a>=0&&b>a);return runInNewContext(src.slice(a,b)+`;${start}`,scope);
}
test('regression evidence: editing canonical picker does NOT change legacy analytics category',async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE web_settings(key TEXT PRIMARY KEY,doc TEXT,modified INTEGER);
    CREATE TABLE movements(source_row INTEGER PRIMARY KEY,actual_date TEXT,account TEXT,status TEXT,movement_type TEXT,amount REAL,category TEXT);
    CREATE TABLE movement_financial_categories(movement_source_row INTEGER PRIMARY KEY,detail_category TEXT);
    INSERT INTO movements VALUES(1,'2026-10-15','Trade Republic','Eseguito','Spesa',-35,'Benzina');
    INSERT INTO movement_financial_categories VALUES(1,'Benzina');
    INSERT INTO web_settings VALUES('finance-categories','{"groups":[{"name":"Auto","items":["Benzina"]}]}',1);`);
  const env={DB:{prepare(sql){return {bind(...args){return {async run(){return db.prepare(sql).run(...args)},async all(){return {results:db.prepare(sql).all(...args)}}}}}}}};
  const save=fn('saveFinanceCategorySettings','async function saveSettings',{validateFinanceCategoryDoc(){},getSettings:async()=>JSON.parse(db.prepare('SELECT doc FROM web_settings').get().doc)});
  const period=fn('getFinanceCategoryPeriod','__name(getFinanceCategoryPeriod',{ensureFinanceCategories:async()=>{}});
  const next={groups:[{name:'Trasporti',items:['Carburante']}]};
  assert.equal((await save(env,'finance-categories',next,JSON.stringify(next),2,1)).saved,true);
  assert.equal(JSON.parse(db.prepare('SELECT doc FROM web_settings').get().doc).groups[0].items[0],'Carburante');
  const report=JSON.parse(JSON.stringify(await period(env,'2026-10',3)));
  assert.deepEqual(report.months[2].categories,[{name:'Benzina',amount:35}]);
  // Requirements oracle must reject the old design: same identity and current label.
  assert.throws(()=>assert.equal(report.months[2].categories[0].name,'Carburante'));
  assert.equal(db.prepare('SELECT category FROM movements').get().category,'Benzina');
  db.close();
});
