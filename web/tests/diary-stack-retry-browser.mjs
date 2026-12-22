import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';
import {bloomFoodsAction} from '../../backend/bloom-foods/bloomfoods.mjs';
const historical=await import('data:text/javascript;base64,'+execFileSync('git',['show','d39a925:backend/bloom-foods/bloomfoods.mjs']).toString('base64'));
const db=env(), request=(m,a)=>bloomFoodsAction(db,m,a);
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const html=readFileSync(process.argv[2],'utf8'), writes=[];
 let mode="lost";
 await page.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({body:html,contentType:'text/html'}):route.fulfill({status:503}));
 await page.exposeFunction('diaryRequest',async(m,a)=>{
  if(m==='saveFoodDiaryEntry'||m==='retryFoodDiaryCreate')writes.push({name:a[0].name,id:a[0].id});
  if(m==='retryFoodDiaryCreate'&&mode==='old')return historical.bloomFoodsAction(db,m,a);
  if((m==='saveFoodDiaryEntry'||m==='retryFoodDiaryCreate')&&a[0].name==='Potassio'){
   if(mode==='offline')throw Error('offline');
   if(mode==='queued'){mode='normal';return {saved:true,queued:true,retryOnly:1};}
   const result=await request(m,a);
   if(mode==='lost'){mode='normal';throw Error('response lost after commit');}
   return result;
  }
  return request(m,a);
 });
 await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
 await page.evaluate(()=>{
  const local=workerRequest;workerRequest=(m,a,...rest)=>['listFoodDiary','listFoodDiaryDays','saveFoodDiaryEntry','retryFoodDiaryCreate','deleteFoodDiaryEntry'].includes(m)?window.diaryRequest(m,a):local(m,a,...rest);
  fd.day='2026-12-21';fd.entries=[];n98.stacks=[];nb.foods=[{id:'mg',name:'Magnesio',family:'supplement',basis:'g',micro:{magnesium:3500}},{id:'k',name:'Potassio',family:'supplement',basis:'g',micro:{potassium:3000}},{id:'d',name:'Vitamina D',family:'supplement',basis:'g',micro:{vitaminD:2000}}];setView('nutrition');
  n98.stacks=[{id:'s',name:'Mattina',items:[{foodID:'mg',name:'Magnesio',quantity:1},{foodID:'k',name:'Potassio',quantity:2},{foodID:'d',name:'Vitamina D',quantity:1}]}];
  n98.skip={'s:d':true};n98.view='aggiungi';
  return n98LogStack('s','08:00');
 });
 assert.equal((await request('listFoodDiary',[0])).entries.length,2);
 assert.match(await page.evaluate(()=>n98.msg),/non confermati/);
 assert.equal(await page.evaluate(()=>n98.skip['s:d']),true);
 assert.match(await page.locator('[data-n98-stack-close]').first().locator('..').textContent(),/1\/2 confermati/);
 await page.evaluate(()=>{n98.skip['s:d']=false;return n98LogStack('s','08:00')});
 assert.match(await page.evaluate(()=>n98.msg),/selezione originale/);assert.equal(writes.length,2);
 await page.evaluate(()=>{n98.skip['s:d']=true;renderNutrition()});
 await page.locator('[data-n98-stack="s"]').filter({hasText:'Riprova non confermati'}).click();
 await page.waitForFunction(()=>!n98.busy);
 const rows=(await request('listFoodDiary',[0])).entries;
 console.log('Stack retry after a confirmed first and lost second:',rows.length,'rows; writes:',writes);
 assert.equal(rows.length,2);assert.equal(writes.length,2);
 assert.deepEqual(rows.map(x=>x.name).sort(),['Magnesio','Potassio']);
 assert.equal(await page.evaluate(()=>n98.skip['s:d']),undefined);
 assert.equal(await page.evaluate(()=>n98StackLogger.pending()),null);
 // Explicit new full run when complete is intentional, including previously skipped D.
 await page.evaluate(()=>n98LogStack('s','08:01',true));
 assert.equal((await request('listFoodDiary',[0])).entries.length,5);
 const prior=writes.length;
 // A new partial run: first succeeded, second never committed; historical Worker
 // has no safe retry method and must not run a legacy UPSERT or replay the first.
 mode='offline';await page.evaluate(()=>{n98.skip={'s:d':true};return n98LogStack('s','08:02')});
 assert.equal((await request('listFoodDiary',[0])).entries.length,6);
 assert.equal(writes.length,prior+2);const pendingID=writes.at(-1).id;
 mode='old';await page.evaluate(()=>n98LogStack('s','08:02'));
 assert.equal(writes.at(-1).id,pendingID);assert.equal((await request('listFoodDiary',[0])).entries.length,6);
 mode='queued';await page.evaluate(()=>n98LogStack('s','08:02'));
 assert.equal(writes.at(-1).id,pendingID);assert.match(await page.evaluate(()=>n98.msg),/non confermati/);
 await page.evaluate(()=>n98LogStack('s','08:02'));assert.equal(writes.at(-1).id,pendingID);
 assert.equal((await request('listFoodDiary',[0])).entries.length,7);
 assert.equal(await page.evaluate(()=>n98StackLogger.pending()),null);
 // Missing catalogue row initially unsent; resolution should not replay known item.
 const missingBefore=writes.length;
 await page.evaluate(()=>{n98.stacks.push({id:'missing',name:'Altra',items:[{foodID:'mg',name:'Magnesio',quantity:1},{foodID:'q',name:'Zinco',quantity:1}]});return n98LogStack('missing','08:02')});
 assert.equal(writes.length,missingBefore+1);assert.match(await page.evaluate(()=>n98.msg),/non trovati: Zinco/);
 await page.evaluate(()=>{nb.foods.push({id:'q',name:'Zinco',family:'supplement',basis:'g',micro:{zinc:500}});return n98LogStack('missing','08:02')});
 assert.equal(writes.length,missingBefore+2);assert.equal(writes.at(-1).name,'Zinco');assert.equal(await page.evaluate(()=>n98StackLogger.pending()),null);
 // New partial run where phone edits the uncertain second item instead.
 mode='lost';await page.evaluate(()=>{n98.skip={'s:d':true};return n98LogStack('s','08:03')});
 const raced=writes.at(-1).id,racedRow=(await request('listFoodDiary',[0])).entries.find(e=>e.id===raced);
 await request('saveFoodDiaryEntry',[{...racedRow,name:'Modificato su iPhone',modified:racedRow.modified+1}]);
 const before=writes.length;
 await page.evaluate(()=>{fd.day='2026-12-22';return n98LogStack('s','08:03')});
 assert.match(await page.evaluate(()=>n98.msg),/selezione originale/);assert.equal(writes.length,before);
 await page.evaluate(()=>{fd.day='2026-12-21';return n98LogStack('s','08:03')});await page.evaluate(()=>n98LogStack('s','08:03'));
 assert.equal(writes.length,before);assert.match(await page.evaluate(()=>n98.msg),/non confermati/);
 assert.equal((await request('listFoodDiary',[0])).entries.find(e=>e.id===raced).name,'Modificato su iPhone');
 const rowsBeforeClose=(await request('listFoodDiary',[0])).entries;
 await page.locator('[data-n98-stack-close]').first().click();
 await page.locator('.lo-action-confirm').getByRole('button',{name:'Annulla',exact:true}).click();
 assert.ok(await page.evaluate(()=>n98StackLogger.pending()));
 await page.locator('[data-n98-stack-close]').first().click();
 await page.locator('.lo-action-confirm').getByRole('button',{name:'Chiudi tentativo'}).click();
 await page.waitForFunction(()=>!n98StackLogger.pending());
 assert.equal(writes.length,before);
 assert.deepEqual((await request('listFoodDiary',[0])).entries,rowsBeforeClose);
 assert.match(await page.evaluate(()=>n98.msg),/Nessuna voce eliminata/);
 console.log('Stack skip, altered selection, completed new run, old/queued retry, competing edit and explicit zero-write close verified.');
} finally {await browser.close()}
