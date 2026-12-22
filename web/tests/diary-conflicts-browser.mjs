import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';
import {bloomFoodsAction} from '../../backend/bloom-foods/bloomfoods.mjs';

const db=env(), request=(method,args)=>bloomFoodsAction(db,method,args);
const id='aa000000-0000-4000-8000-000000000022';
const t=Date.now()-10000, at='2026-12-21T08:15:00Z';
const day='2026-12-21';
await request('saveFoodDiaryEntry',[{id,at,name:'Originale',grams:100,kcal:200,protein:10,carbs:20,fat:10,revision:0,modified:t,app:{}}]);
const original=(await request('listFoodDiary',[0])).entries[0];
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const html=readFileSync(process.argv[2],'utf8');
  const errors=[];
  page.on('pageerror',e=>errors.push(e.stack));
  await page.route('**/*', route=>route.request().isNavigationRequest()?route.fulfill({body:html,contentType:'text/html'}):route.fulfill({status:503}));
  await page.exposeFunction('diaryRequest',request);
  await page.goto('https://lifeos.invalid/');
  await page.waitForSelector('.loSummary button');
  await page.evaluate(({original,day})=>{
    const local=workerRequest;
    const methods=['listFoodDiary','listFoodDiaryDays','saveFoodDiaryEntry','deleteFoodDiaryEntry'];
    workerRequest=(name,args,...rest)=>methods.includes(name)?window.diaryRequest(name,args):local(name,args,...rest);
    fd.day=day; fd.entries=[original]; nb.foods=[]; setView('nutrition');
    fdOpen(original);
  },{original,day});
  const update=await request('saveFoodDiaryEntry',[{...original,name:'iPhone',modified:t+10}]);
  await page.locator('#dialog input[name=name]').fill('Bozza');
  await page.evaluate(()=>fdSave(document.querySelector('#dialog form')));
  assert.equal((await request('listFoodDiary',[0])).entries[0].name,'iPhone');
  assert.equal(await page.locator('#dialog input[name=name]').inputValue(),'Bozza');
  assert.match(await page.locator('#dialog [data-fd-err]').textContent(),/cambiata|cambiato/);
  // Inline stale quantity must not modify the current server copy.
  await page.evaluate(async stale=>{closeDialog();await n98Rescale(stale,200)},original);
  assert.equal((await request('listFoodDiary',[0])).entries[0].grams,100);
  assert.match(await page.evaluate(()=>n98.msg),/cambiata|cambiato/);
  // Removing the original snapshot after an intervening edit is rejected.
  await page.evaluate(stale=>fdOpen(stale),original);
  await page.locator('#dialog [data-fd-delete]').click();
  await page.locator('.lo-action-confirm').getByRole('button',{name:'Elimina pasto'}).click();
  await page.locator('#dialog [data-fd-err]').filter({hasText:/cambiata|cambiato/}).waitFor();
  assert.equal((await request('listFoodDiary',[0])).entries[0].deleted,false);
  // Create and remember the exact confirmed revision for a subsequent Undo.
  const created=await page.evaluate(async()=>{
    closeDialog();
    const food={id:'fixture',name:'Capsule',family:'supplement',basis:'g',micro:{magnesium:3500}};
    const r=await n98SaveEntry(food,2,'capsule','10:00');
    n98.undo=r.undo;return r;
  });
  assert.equal(created.saved,true);assert.ok(created.undo);
  const added=created.entry;
  await request('saveFoodDiaryEntry',[{...added,name:'Telefono ha modificato',modified:added.modified+1}]);
  await page.evaluate(()=>n98Undo());
  assert.equal((await request('listFoodDiary',[0])).entries.find(e=>e.id===added.id).deleted,false);
  assert.match(await page.evaluate(()=>n98.msg),/cambiata|cambiato/);
  // A normal confirmed Undo succeeds, malformed acknowledgements reject.
  const success=await page.evaluate(async()=>{
    const food={id:'fixture',name:'Capsule',family:'supplement',basis:'g',micro:{magnesium:3500}};
    const r=await n98SaveEntry(food,2,'capsule','10:00');n98.undo=r.undo;await n98Undo();return r.id;
  });
  assert.equal((await request('listFoodDiary',[0])).entries.find(e=>e.id===success).deleted,true);
  assert.equal(await page.evaluate(()=>n98.msg),'Annullato.');
  const rejected=await page.evaluate(async()=>{
    const local=workerRequest;
    workerRequest=async()=>({queued:true});
    try {await n98SaveEntry({name:'Capsule',family:'supplement',basis:'g'},2,'capsule','10:00');return false}
    catch{return true} finally {workerRequest=local}
  });
  assert.equal(rejected,true);
  assert.deepEqual(errors,[]);
  console.log('Chrome + SQLite: stale editor draft retained, quantity/delete/Undo rejected, confirmed Undo succeeds.');
} finally {await browser.close()}
