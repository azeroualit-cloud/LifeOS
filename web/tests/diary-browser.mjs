import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';
import {bloomFoodsAction} from '../../backend/bloom-foods/bloomfoods.mjs';

const db = env();
const html = readFileSync(process.argv[2], 'utf8');
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
  const page = await browser.newPage({timezoneId:'America/New_York',viewport:{width:390,height:844}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.request().isNavigationRequest()
    ? route.fulfill({body:html,contentType:'text/html'})
    : route.fulfill({status:503,body:'Offline test'}));
  await page.exposeFunction('diaryRequest',(action,args)=>bloomFoodsAction(db,action,args));
  await page.goto('https://lifeos.invalid/');
  const result = await page.evaluate(async () => {
    workerRequest = window.diaryRequest;
    fdLoad = () => {};
    fd.day = '2026-12-21';
    await workerRequest('saveSettings',['nutrition-goals',{micro:{magnesium:400,potassium:3000}},Date.now()]);
    fdServerTargets = {kcal:2200}; // Already populated by the dashboard.
    fdLoadTargets();
    for(let i=0;fd.targetsLoading && i<100;i++) await new Promise(resolve=>setTimeout(resolve,10));
    const food = {id:'test',name:'Test',family:'supplement',basis:'g',micro:{magnesium:7600,potassium:62000}};
    const {entry} = await n98SaveEntry(food,2,'capsule','00:15');
    entry.app.nutrientValues.magnesium = 152;
    await n98Rescale(entry,3);
    const {entries} = await workerRequest('listFoodDiaryDays',[fd.day,fd.day]);
    const values = n98MicroPct(entries);
    return [entries.length,n98Qty(entries[0]),entries[0].grams,entries[0].at,
      ...['magnesium','potassium'].map(k=>values.find(v=>v.k===k).p), typeof window.lifeConfirm];
  });
  assert.deepEqual(result,[1,'3 capsule',null,'2026-12-20T23:15:00.000Z',57,62,'function']);
  assert.deepEqual(errors,[]);
  console.log('Offline Chrome + SQLite',result);
} finally { await browser.close(); }
