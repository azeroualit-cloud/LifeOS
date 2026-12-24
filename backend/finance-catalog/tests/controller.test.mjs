import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { handleCatalog } from '../http/controller.mjs';
const base='https://local.invalid/api/v2/finance/catalog';
function fixture(){const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON;CREATE TABLE movements(source_row INTEGER PRIMARY KEY);');sqlite.exec(readFileSync(new URL('../infrastructure/001-catalog.sql',import.meta.url),'utf8'));sqlite.exec(`INSERT INTO finance_catalog_revision VALUES('u',1);INSERT INTO finance_category_groups_v2(account_id,id,name) VALUES('u','g','Auto');INSERT INTO finance_categories_v2(account_id,id,group_id,name,normalized_name,kind) VALUES('u','c','g','Benzina','benzina','expense');`);return {sqlite,DB:{prepare(sql){return {bind(...args){return {execute(){return {results:sqlite.prepare(sql).all(...args)}}}}}},async batch(stmts){sqlite.exec('BEGIN');try{const results=stmts.map(s=>s.execute());sqlite.exec('COMMIT');return results;}catch(e){sqlite.exec('ROLLBACK');throw e}}}}}
const command={requestId:'new',expectedRevision:1,command:{type:'rename',id:'c',name:'Carburante'}};
const post=(body,headers={'content-type':'application/json'})=>new Request(base,{method:'POST',headers,body:JSON.stringify(body)});
test('controller uses verified principal, never request account; old revision returns conflict without altering catalog',async()=>{
 const {DB,sqlite}=fixture();const call=(req,principal)=>handleCatalog(req,{DB,principal});
 assert.equal((await call(new Request(base),null)).status,401);
 assert.equal((await call(new Request(base+'?account=u'),'other')).status,404);
 const first=await call(new Request(base),'u');assert.equal(first.status,200);assert.equal((await first.json()).revision,1);assert.equal(first.headers.get('cache-control'),'no-store');
 const renamed=await call(post(command),'u');assert.equal(renamed.status,200);assert.deepEqual(await renamed.json(),{status:'applied',revision:2});
 const stale=await call(post({...command,requestId:'other'}),'u');assert.equal(stale.status,409);assert.deepEqual(await stale.json(),{status:'stale',revision:2});
 const legacy=await handleCatalog(new Request(base+'/legacy'),{DB,principal:'u'});assert.deepEqual(await legacy.json(),{groups:[{name:'Auto',items:['Carburante']}],income:[]});
 assert.equal((await call(post(command,{'content-type':'text/plain'}),'u')).status,415);
 assert.equal((await call(post({...command,account:'other'}),'u')).status,400);
 assert.equal((await call(new Request(base,{method:'DELETE'}),'u')).status,405);sqlite.close();
});
