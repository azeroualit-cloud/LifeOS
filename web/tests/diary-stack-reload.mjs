import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';
import {bloomFoodsAction} from '../../backend/bloom-foods/bloomfoods.mjs';
const db=env(), request=(m,a)=>bloomFoodsAction(db,m,a);
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const html=readFileSync(process.argv[2],'utf8'), writes=[];
 let mode='lost',scope='a'.repeat(64);
 await page.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({body:html,contentType:'text/html'}):route.fulfill({status:503}));
 await page.exposeFunction('diaryRequest',async(m,a)=>{
  if(m==='getRevisions110')return {scope};
  if(m==='saveFoodDiaryEntry'||m==='retryFoodDiaryCreate'){
   writes.push(a[0].id);
   if(a[0].name==='Potassio'&&mode==='offline')throw Error('offline');
   const result=await request(m,a);
   if(a[0].name==='Potassio'&&mode==='lost'){mode='normal';throw Error('response lost after commit');}
   return result;
  }
  return request(m,a);
 });
 async function load(){await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
 await page.evaluate(()=>{
  const local=workerRequest;workerRequest=(m,a,...rest)=>['getRevisions110','listFoodDiary','listFoodDiaryDays','saveFoodDiaryEntry','retryFoodDiaryCreate','deleteFoodDiaryEntry'].includes(m)?window.diaryRequest(m,a):local(m,a,...rest);
  fd.day='2026-12-21';fd.entries=[];n98.stacks=[];nb.foods=[{id:'mg',name:'Magnesio',family:'supplement',basis:'g',micro:{magnesium:3500}},{id:'k',name:'Potassio',family:'supplement',basis:'g',micro:{potassium:3000}},{id:'d',name:'Vitamina D',family:'supplement',basis:'g',micro:{vitaminD:2000}}];setView('nutrition');
  n98.stacks=[{id:'s',name:'Mattina',items:[{foodID:'mg',name:'Magnesio',quantity:1},{foodID:'k',name:'Potassio',quantity:2},{foodID:'d',name:'Vitamina D',quantity:1}]}];
  n98.skip={'s:d':true};n98.view='aggiungi';
 });}
 await load();await page.evaluate(()=>n98LogStack('s','08:00'));assert.equal((await request('listFoodDiary',[0])).entries.length,2);
 await load();await page.evaluate(()=>n98LogStack('s','08:00'));
 const rows=(await request('listFoodDiary',[0])).entries;console.log('Stack lost reply, reload, repeat:',rows.length,'rows; distinct UUIDs',new Set(writes).size);assert.equal(rows.length,2);assert.equal(writes.length,2); assert.equal(await page.evaluate(()=>n98StackLogger.pending()),null);
 // Partial acceptance with missing receipt: no new write after reload.
 await load();mode='offline';await page.evaluate(()=>n98LogStack('s','08:00'));mode='normal';const partial=writes.length;
 const marker=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('lifeos-diary-stack-intent-v1')));
 assert.deepEqual(Object.keys(marker).sort(),['day','key','records','scope']);assert.equal(marker.records.length,2);
 assert.ok(marker.records.every(r=>Object.keys(r).sort().join(',')==='id,receipt'));assert.ok(!JSON.stringify(marker).match(/Magnesio|Potassio|Mattina|quantity/));
 // Changed selection, mismatched and unavailable scope must not perform any write.
 await load();await page.evaluate(()=>{n98.skip={};return n98LogStack('s','08:00')});assert.equal(writes.length,partial);assert.match(await page.evaluate(()=>n98.msg),/selezione originale/);
 scope='b'.repeat(64);await load();await page.evaluate(()=>n98LogStack('s','08:00'));assert.equal(writes.length,partial);assert.match(await page.evaluate(()=>n98.msg),/Sessione precedente/);
 scope=null;await load();await page.evaluate(()=>n98LogStack('s','08:00'));assert.equal(writes.length,partial);assert.match(await page.evaluate(()=>n98.msg),/Sessione precedente/);
 scope='a'.repeat(64);await load();await page.evaluate(()=>n98LogStack('s','08:00'));assert.equal(writes.length,partial);assert.match(await page.evaluate(()=>n98.msg),/1\/2 ricevute esatte verificate. Nessun nuovo invio/);
 assert.equal(await page.evaluate(()=>n98StackLogger.pending().confirmed),1);assert.match(await page.evaluate(()=>n98.msg),/Verificate: Magnesio. Da controllare nel diario: Potassio/);
 const beforeClose=(await request('listFoodDiary',[0])).entries;
 await page.locator('[data-n98-stack-close]').first().click();await page.locator('.lo-action-confirm').getByRole('button',{name:'Annulla',exact:true}).click();
 assert.ok(await page.evaluate(()=>n98StackLogger.pending()));await page.locator('[data-n98-stack-close]').first().click();
 assert.match(await page.locator('.lo-action-confirm').innerText(),/eventualmente ricevute/);await page.locator('.lo-action-confirm').getByRole('button',{name:'Chiudi tentativo'}).click();await page.waitForFunction(()=>!n98StackLogger.pending());
 assert.equal(writes.length,partial);assert.deepEqual((await request('listFoodDiary',[0])).entries,beforeClose);
 await load();mode='lost';await page.evaluate(()=>n98LogStack('s','08:00'));const changedID=writes.at(-1),changed=(await request('listFoodDiary',[0])).entries.find(e=>e.id===changedID),beforeConflict=writes.length;
 await request('saveFoodDiaryEntry',[{...changed,name:'Telefono',modified:changed.modified+1}]);await load();await page.evaluate(()=>n98LogStack('s','08:00'));
 assert.equal(writes.length,beforeConflict);assert.match(await page.evaluate(()=>n98.msg),/1\/2 ricevute esatte verificate/);assert.equal((await request('listFoodDiary',[0])).entries.find(e=>e.id===changedID).name,'Telefono');
  await page.evaluate(()=>n98StackLogger.close());
 await page.evaluate(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==='lifeos-diary-stack-intent-v1'||key==='lifeos-diary-single-intent-v1')throw Error('Storage blocked');return original.call(this,key,value);};});
 const beforeStorage=writes.length;await page.evaluate(()=>n98LogStack('s','08:00'));assert.equal(writes.length,beforeStorage);assert.match(await page.evaluate(()=>n98.msg),/Storage blocked/);
 await page.evaluate(()=>{n98.sel='mg';n98.qty='1';n98.unit='capsule';return n98Add();});assert.equal(writes.length,beforeStorage);assert.match(await page.evaluate(()=>n98.msg),/Storage blocked/);
 console.log('Opaque marker, altered selection, scope mismatch/missing, partial recovery, explicit close, competing phone edit and storage failure verified');
}finally{await browser.close()}

