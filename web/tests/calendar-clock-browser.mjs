import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';

const worker=await import('data:text/javascript;base64,'+Buffer.from(readFileSync(new URL('../../manual/build-68/worker.js',import.meta.url),'utf8')+'\nexport {initializeLife,lifeAction};').toString('base64'));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
 for(const width of [320,1440]){
  const db=env();
  await worker.initializeLife(db);
  const rpc=(method,...args)=>worker.lifeAction(db,method,args);
  const data=await rpc('getLifeData','2026-03');
  const sent=[];
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(pathToFileURL(process.argv[2]).href);
  await page.waitForSelector('.loSummary button');
  await page.exposeFunction('calendarRpc',async(method,args)=>{
   if(method==='saveEvent'||method==='splitEventSeries')sent.push(method);
   return rpc(method,...args);
  });
  await page.evaluate(data=>{
   osRequest=(method,...args)=>window.calendarRpc(method,args);
   life.data=data;life.month='2026-03';life.selected='2026-03-29';
   osOpenEvent('new');
  },data);
  const form=page.locator('#life-form[data-kind=event]');
  const save=form.locator('[data-life-save]');
  const error=form.locator('.os-form-error');
  await form.locator('[name=title]').fill('Synthetic event');
  await form.locator('[name=start_time]').fill('15:00');
  await form.locator('[name=end_time]').fill('14:00');
  await save.click();
  await page.waitForTimeout(300);
  assert.deepEqual(sent,[],'invalid time must not invoke mutation');
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM os_events WHERE title='Synthetic event'").get().n,0);
  assert.equal(await error.isVisible(),true);
  assert.match(await error.textContent(),/fine/i);
  assert.equal(await save.isEnabled(),true);
  await form.locator('[name=start_time]').fill('14:00');
  await form.locator('[name=end_time]').fill('15:00');
  await save.click();
  await form.waitFor({state:'detached'});
  assert.deepEqual(sent,['saveEvent']);
  const row=db.sqlite.prepare("SELECT id,day,start_time,end_time FROM os_events WHERE title='Synthetic event'").get();
  assert.equal(row.day,'2026-03-29');
  assert.equal(row.start_time,'14:00');
  assert.equal(row.end_time,'15:00');
  await page.evaluate(id=>osOpenEvent(id),row.id);
  await form.locator('[name=frequency]').selectOption('weekly');
  await save.click();
  await form.waitFor({state:'detached'});
  const before=JSON.stringify(db.sqlite.prepare('SELECT * FROM os_event_repeat').all());
  await page.evaluate(id=>osOpenEvent(id,'2026-04-05'),row.id);
  await form.locator('[name=start_time]').fill('15:00');
  await form.locator('[name=end_time]').fill('14:00');
  await save.click();
  await page.waitForTimeout(300);
  assert.deepEqual(sent,['saveEvent','saveEvent']);
  assert.equal(JSON.stringify(db.sqlite.prepare('SELECT * FROM os_event_repeat').all()),before);
  await form.locator('[name=start_time]').fill('');
  await form.locator('[name=end_time]').fill('');
  await save.click();
  await form.waitFor({state:'detached'});
  assert.deepEqual(sent,['saveEvent','saveEvent','splitEventSeries']);
  assert.equal(db.sqlite.prepare('SELECT until_day FROM os_event_repeat WHERE event_id=?').get(row.id).until_day,'2026-04-04');
  const child=db.sqlite.prepare('SELECT day,start_time,end_time FROM os_events WHERE id<>? AND title=?').get(row.id,'Synthetic event');
  assert.deepEqual({...child},{day:'2026-04-05',start_time:null,end_time:null});
  await page.close();
  console.log(width,'real calendar form: reject invalid without write, correct and split with SQLite readback');
 }
} finally {await browser.close();}
