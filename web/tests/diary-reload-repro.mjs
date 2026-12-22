import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';
import {bloomFoodsAction} from '../../backend/bloom-foods/bloomfoods.mjs';
const db=env(), request=(method,args)=>bloomFoodsAction(db,method,args);
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.on("pageerror",e=>console.log("PAGEERROR",e.message));
 const html=readFileSync(process.argv[2],'utf8');
 await page.route('**/*', route=>route.request().isNavigationRequest()?route.fulfill({body:html,contentType:'text/html'}):route.fulfill({status:503}));
 let lost=true; let unavailable=false; let scope='a'.repeat(64); const writes=[];
 await page.exposeFunction('diaryRequest',async (name,args)=>{
  if(name==='getRevisions110')return {scope};
  if(name==='saveFoodDiaryEntry'||name==='retryFoodDiaryCreate') {
   writes.push(args[0].id); if(unavailable)throw Error("offline before commit"); const result=await request(name,args);
   if(lost){lost=false;throw Error('response lost after commit');} return result;
  }
  return request(name,args);
 });
 async function load(){await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');await page.evaluate(()=>{
  const local=workerRequest; workerRequest=(name,args,...rest)=> ['getRevisions110','listFoodDiary','listFoodDiaryDays','saveFoodDiaryEntry','retryFoodDiaryCreate','deleteFoodDiaryEntry'].includes(name)?window.diaryRequest(name,args):local(name,args,...rest);
  fd.day='2026-12-21';fd.entries=[];nb.foods=[{id:'fixture',name:'Capsule',family:'supplement',basis:'g',micro:{magnesium:3500}}];setView('nutrition');n98.sel='fixture';n98.qty='2';n98.unit='capsule';
 });}
 await load();await page.evaluate(()=>n98Add());assert.equal((await request('listFoodDiary',[0])).entries.length,1);
 await load();await page.evaluate(()=>n98Add());const rows=(await request('listFoodDiary',[0])).entries;console.log('After lost response, full page reload and explicit retry:',rows.length,'rows; distinct UUIDs',new Set(writes).size);assert.equal(rows.length,1); assert.equal(writes.length,1); assert.equal(await page.evaluate(()=>n98.undo.id), rows[0].id);
 // Successful confirmation clears durable metadata; new intentional Add can write.
 await load();lost=true;await page.evaluate(()=>n98Add());assert.equal((await request('listFoodDiary',[0])).entries.length,2);
 const marker=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('lifeos-diary-single-intent-v1')));
 assert.deepEqual(Object.keys(marker).sort(),['day','id','key','receipt','scope']);assert.ok(!JSON.stringify(marker).includes('Capsule'));
 const before=writes.length;
 scope='b'.repeat(64);await load();await page.evaluate(()=>n98Add());assert.equal(writes.length,before);assert.match(await page.evaluate(()=>n98.msg),/Sessione precedente/);
 scope=null;await load();await page.evaluate(()=>n98Add());assert.equal(writes.length,before);assert.match(await page.evaluate(()=>n98.msg),/Sessione precedente/);
 scope='a'.repeat(64);await load();await page.evaluate(()=>n98Add());assert.equal(writes.length,before);assert.equal(await page.evaluate(()=>n98.undo.id),marker.id);
 // No receipt after a reload: old/unknown write support must not trigger an unseen replay.
 await load();unavailable=true;await page.evaluate(()=>n98Add());unavailable=false;const absentCount=writes.length;
 await load();await page.evaluate(()=>n98Add());assert.equal(writes.length,absentCount);assert.match(await page.evaluate(()=>n98.msg),/Nessun nuovo invio/);
 assert.equal(await page.evaluate(()=>n98SingleCreate.hasPending()),true);
  const rowsBeforeClose=(await request('listFoodDiary',[0])).entries;
 await page.locator('[data-n98-single-close]').first().click();
 await page.locator('.lo-action-confirm').getByRole('button',{name:'Annulla',exact:true}).click();
 assert.ok(await page.evaluate(()=>n98SingleCreate.hasPending()));
 await page.locator('[data-n98-single-close]').first().click();
 assert.match(await page.locator('.lo-action-confirm').innerText(),/eventualmente ricevute/);
 await page.locator('.lo-action-confirm').getByRole('button',{name:'Chiudi tentativo'}).click();
 await page.waitForFunction(()=>!n98SingleCreate.hasPending());
 assert.equal(writes.length,absentCount);assert.deepEqual((await request('listFoodDiary',[0])).entries,rowsBeforeClose);
 await load();lost=true;await page.evaluate(()=>n98Quick('fixture'));const quickId=writes.at(-1),qCount=writes.length;
 await load();await page.evaluate(()=>n98Quick('fixture'));assert.equal(writes.length,qCount);assert.equal(await page.evaluate(()=>n98.undo.id),quickId);
 await load();lost=true;await page.evaluate(()=>n98Add());const changedId=writes.at(-1);const changed=(await request('listFoodDiary',[0])).entries.find(e=>e.id===changedId);
 await request('saveFoodDiaryEntry',[{...changed,name:'Telefono',modified:changed.modified+1}]);
 const countBefore=writes.length;await load();await page.evaluate(()=>n98Add());assert.equal(writes.length,countBefore);assert.match(await page.evaluate(()=>n98.msg),/voce cambiata/);
 console.log('Scope mismatch/missing, safe absent receipt, explicit close and opaque metadata verified');
}finally{await browser.close()}






