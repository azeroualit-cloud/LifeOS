import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';
import {bloomFoodsAction} from '../../backend/bloom-foods/bloomfoods.mjs';
const historical=await import('data:text/javascript;base64,'+execFileSync('git',['show','d39a925:backend/bloom-foods/bloomfoods.mjs']).toString('base64'));
const db=env(), request=(method,args)=>bloomFoodsAction(db,method,args);
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const html=readFileSync(process.argv[2],'utf8');
  await page.route('**/*', route=>route.request().isNavigationRequest()?route.fulfill({body:html,contentType:'text/html'}):route.fulfill({status:503}));
  let mode="lost"; const writes=[];
  await page.exposeFunction('diaryRequest',async (name,args)=>{
    if(name==='saveFoodDiaryEntry'||name==='retryFoodDiaryCreate') {
      writes.push(args[0].id);
      if(mode==='offline')throw Error('offline');
      if(mode==='old'&&name==='retryFoodDiaryCreate')return historical.bloomFoodsAction(db,name,args);
      if(mode==='queued'){mode='normal';return {saved:true,queued:true};}
      const result=await request(name,args);
      if(mode==='lost'){mode='normal';throw Error('response lost after commit');}
      return result;
    }
    return request(name,args);
  });
  await page.goto('https://lifeos.invalid/'); await page.waitForSelector('.loSummary button');
  await page.evaluate(()=>{
    const local=workerRequest; window.readOptions=[];
    workerRequest=(name,args,...rest)=>{if(name==='listFoodDiaryDays')window.readOptions.push(rest[0]);return ['listFoodDiary','listFoodDiaryDays','saveFoodDiaryEntry','retryFoodDiaryCreate','deleteFoodDiaryEntry'].includes(name)?window.diaryRequest(name,args):local(name,args,...rest)};
    fd.day='2026-12-21';fd.entries=[];nb.foods=[{id:'fixture',name:'Capsule',family:'supplement',basis:'g',micro:{magnesium:3500}}];setView('nutrition');
    n98.sel='fixture';n98.qty='2';n98.unit='capsule';
  });
  await page.evaluate(()=>n98Add());
  assert.equal((await request('listFoodDiary',[0])).entries.length,1);
  assert.match(await page.evaluate(()=>n98.msg),/response lost|non confermat|incert/i);
  await page.evaluate(()=>n98Add());
  const rows=(await request('listFoodDiary',[0])).entries;
  console.log('After one lost response + one retry:', rows.length,'rows, writes',writes);
  assert.equal(rows.length,1);
  assert.equal(await page.evaluate(()=>n98.undo?.id),rows[0].id);
  assert.equal(writes.length,1);
  assert.ok(await page.evaluate(()=>window.readOptions.some(o=>o?.fresh===true)));
  const select=()=>page.evaluate(()=>{n98.sel='fixture';n98.qty='2';n98.unit='capsule'});
  // Offline before commit: altered quantity cannot reuse or replace the pinned intent.
  await select();mode='offline';await page.evaluate(()=>n98Add());
  const offlineId=writes.at(-1), count=writes.length;
  await page.evaluate(()=>{n98.qty='3';return n98Add()});
  assert.equal(writes.length,count);
  assert.match(await page.evaluate(()=>n98.msg),/precedente non confermata/);
  await select();mode='old';await page.evaluate(()=>n98Add());
  assert.equal(writes.at(-1),offlineId);
  assert.equal((await request('listFoodDiary',[0])).entries.length,1);
  assert.match(await page.evaluate(()=>n98.msg),/incerta/);
  mode='lost';await page.evaluate(()=>n98Add()); // retry-only committed, lost response
  assert.equal(writes.at(-1),offlineId);
  await page.evaluate(()=>n98Add()); // reads exact existing row, no write
  assert.equal(writes.at(-1),offlineId);
  assert.equal((await request('listFoodDiary',[0])).entries.length,2);
  // Queue acknowledgement cannot be rendered as saved even with saved:true.
  await select();mode='queued';await page.evaluate(()=>n98Add());
  assert.match(await page.evaluate(()=>n98.msg),/non confermata/);
  const queuedId=writes.at(-1);
  await page.evaluate(()=>n98Add()); assert.equal(writes.at(-1),queuedId);
  assert.equal((await request('listFoodDiary',[0])).entries.length,3);
  // A phone edit after commit is not acknowledged as unchanged and not overwritten.
  await select();mode='lost';await page.evaluate(()=>n98Add());
  const changedId=writes.at(-1);
  const changed=(await request('listFoodDiary',[0])).entries.find(e=>e.id===changedId);
  await request('saveFoodDiaryEntry',[{...changed,name:'Telefono',modified:changed.modified+1}]);
  const writesBefore=writes.length;await page.evaluate(()=>n98Add());
  assert.equal(writes.length,writesBefore);
  assert.match(await page.evaluate(()=>n98.msg),/cambiata/);
  assert.equal((await request('listFoodDiary',[0])).entries.find(e=>e.id===changedId).name,'Telefono');
  mode='lost';await page.evaluate(()=>n98Quick('fixture'));
  const quickId=writes.at(-1), quickWrites=writes.length;
  await page.evaluate(()=>n98Quick('fixture'));
  assert.equal(writes.length,quickWrites);
  assert.equal(await page.evaluate(()=>n98.undo?.id),quickId);
  console.log('Offline, old endpoint, queued, altered intent, phone competing edit and Quick verified.');
} finally {await browser.close()}
