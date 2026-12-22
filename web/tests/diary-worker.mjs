import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';
import {execFileSync} from 'node:child_process';

// Exercise the site without depending on unpublished sync changes.
const backend = process.argv.includes('--previous-worker')
  ? 'data:text/javascript;base64,' + execFileSync('git',[
      'show','d39a925:backend/bloom-foods/bloomfoods.mjs'
    ]).toString('base64')
  : '../../backend/bloom-foods/bloomfoods.mjs';
const {bloomFoodsAction}=await import(backend);

const fixture = JSON.parse(readFileSync(new URL('../../native-next/Tests/Fixtures/diary-capsules.json',import.meta.url)));
const db = env();
const html = readFileSync(process.argv[2], 'utf8');
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
const request=(action,args)=>bloomFoodsAction(db,action,args);
try {
  const page = await browser.newPage({timezoneId:'America/New_York',viewport:{width:390,height:844}});
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.request().isNavigationRequest()
    ? route.fulfill({body:html,contentType:'text/html'})
    : route.fulfill({status:503,body:'Offline test'}));
  await page.exposeFunction('diaryRequest',request);
  await page.goto('https://lifeos.invalid/');
  await page.waitForSelector('.loSummary button');
  const [legacy, modern]=fixture.entries;
  const goals={magnesium:350,potassium:1400};
  await request('saveSettings',['nutrition-goals',{micro:goals},Date.now()]);
  await page.evaluate(async day=>{
    const local=workerRequest;
    const methods=['listFoodDiary','listFoodDiaryDays','saveFoodDiaryEntry','deleteFoodDiaryEntry'];
    workerRequest=(name,args,...rest)=>methods.includes(name) || (name==='getSettings' && args[0]==='nutrition-goals')
      ? window.diaryRequest(name,args) : local(name,args,...rest);
    fd.day=day;
    fdServerTargets={kcal:2200};
    fd.microGoals=undefined;
    fdLoadTargets();
    for(let i=0;i<200 && fd.targetsLoading;i++) await new Promise(r=>setTimeout(r,10));
    if(fd.targetsLoading) throw Error("Time limit loading personal goals");
  },legacy.day);
  // New site entry -> real SQLite Worker -> sync response, before any edit.
  const id=await page.evaluate(async ()=>{
    const food={id:'personal-mg-k',name:'Mg + K',family:'supplement',basis:'g',micro:{magnesium:3500,potassium:10500}};
    const {id}=await n98SaveEntry(food,2,'capsule','00:15');
    return id;
  });
  const sync=async()=> (await request('listFoodDiary',[0])).entries;
  const [fresh]=await sync();
  assert.equal(fresh.id,id);
  assert.equal(fresh.app.id,id);
  assert.equal(fresh.at,legacy.at);
  assert.equal(fresh.day,legacy.day);
  assert.equal(fresh.app.supplementQuantity,2);
  assert.equal(fresh.app.supplementUnit,'capsule');
  assert.equal(fresh.app.nutrientValues.magnesium.amount,70);
  assert.equal(fresh.app.nutrientValues.potassium.amount,210);
  assert.equal(fresh.grams,null);
  // Simulate an older writer omitting required Swift fields, under the same ID.
  await request('saveFoodDiaryEntry',[{...legacy,id,modified:fresh.modified+1}]);
  await page.evaluate(async ()=>{await fdLoad();setView('nutrition')});
  const dose=page.locator('[data-n98-qedit]').first();
  const values=()=>page.locator('.n3-pill:is([data-n3-go=magnesium],[data-n3-go=potassium]) b').allTextContents();
  await dose.waitFor();
  assert.deepEqual(await values(),['20%','15%']);
  assert.equal(await page.evaluate(()=>n98EntryIsSup(fd.entries[0])),true);
  await dose.click();
  await page.locator('[data-n98-qin]').fill('3');
  await page.locator('[data-n98-qin]').press('Enter');
  await page.waitForSelector('[data-n98-qedit]:has-text("3 capsule")');
  const all=await sync();
  assert.equal(all.length,1);
  const [three]=all;
  assert.equal(three.id,id);
  assert.equal(three.app.id,id);
  assert.equal(three.at,legacy.at);
  assert.equal(three.grams,null);
  assert.equal(three.ml,null);
  assert.equal(three.app.supplementUnit,'capsule');
  assert.equal(three.app.supplementQuantity,3);
  assert.equal(three.app.foodID,legacy.app.foodID);
  assert.equal(three.app.nutrientValues.magnesium.amount,105);
  assert.equal(three.app.nutrientValues.potassium.amount,315);
  assert.equal(three.app.nutrientValues.potassium.estimateSource,'label');
  assert.deepEqual(await values(),['30%','23%']);
  // Reload two capsules before applying the simulated phone edit. Replaying
  // three over three would let stale browser state pass this assertion.
  const reset=await request('saveFoodDiaryEntry',[{...legacy,id,modified:three.modified+5}]);
  assert.equal(reset.saved,true);
  await page.evaluate(()=>fdLoad());
  assert.deepEqual(await values(),['20%','15%']);
  assert.match(await dose.textContent(),/2 capsule/);
  const phone={...three,modified:three.modified+10,app:{...modern.app,id,confirmed:true,date:three.app.date}};
  const result=await request('saveFoodDiaryEntry',[phone]);
  assert.equal(result.saved,true);
  await page.evaluate(()=>fdLoad());
  assert.equal(await page.locator('[data-n98-qedit]').count(),1);
  assert.match(await dose.textContent(),/3 capsule/);
  const rows=await sync();
  assert.equal(rows.length,1);
  assert.deepEqual([rows[0].id,rows[0].app.id,rows[0].day,rows[0].at,rows[0].grams,rows[0].ml],
    [id,id,legacy.day,legacy.at,null,null]);
  assert.equal(await page.evaluate(()=>n98EntryIsSup(fd.entries[0])),true);
  assert.deepEqual(await values(),['30%','23%']);
  await page.evaluate(()=>{fd.microGoals={};renderNutrition()});
  assert.deepEqual(await values(),['30%','9%']);
  await page.evaluate(()=>{fd.microGoals={magnesium:-1,potassium:1400};renderNutrition()});
  assert.deepEqual(await values(),['30%','23%']);
  // One logged day without Mg or K is not a measured zero.
  const yesterday = new Date(Date.parse(legacy.at)-86400000).toISOString();
  await request('saveFoodDiaryEntry',[{id:'00000000-0000-4000-8000-000000000099',
    at:yesterday,name:'Pasto senza dati',grams:100,modified:phone.modified+1,app:{}}]);
  await page.evaluate(()=>{fd.microGoals={magnesium:350,potassium:1400};n98.view='micro';renderNutrition()});
  for (const days of [7,30]) {
    const choice=page.locator('[data-mc-p="'+days+'"]:visible').first();
    const box=await choice.boundingBox();
    assert.ok(await choice.evaluate(el=>el.offsetHeight>=44));
    assert.ok(box.height>=43.99 && box.x>=0 && box.x+box.width<=390);
    await choice.click();
    const row=key=>page.locator('[data-mc-k="'+key+'"]');
    await row('magnesium').waitFor();
    assert.deepEqual(await Promise.all(['magnesium','potassium'].map(k=>row(k).locator('.mc-v small').textContent())),
      ['media al giorno · 30%','media al giorno · 23%']);
    assert.match(await row('magnesium').locator('.mc-d').textContent(),/1 su 1/);
  }
  // An explicit numeric zero counts only for the nutrient actually supplied.
  const explicitZero=await page.evaluate(()=>{
    const known=fd.entries[0];
    const yesterday=new Date(Date.parse(known.at)-86400000).toISOString();
    const rows=window.lifeosMicro100.compute([known,
      {at:yesterday,app:{nutrientValues:{magnesium:0,potassium:{amount:null}}}}],7).rows;
    return ['magnesium','potassium'].map(key=>{
      const row=rows.find(r=>r.k===key);
      return [row.daysWithValues,row.pct];
    });
  });
  assert.deepEqual(explicitZero,[[2,15],[1,23]]);
  // Switching the interval twice must not let the oldest request win.
  const finalInterval=await page.evaluate(async () => {
    const local=workerRequest;
    const pending=[];
    workerRequest=(method,args,...rest)=>method==='listFoodDiaryDays'
      ? new Promise(resolve=>pending.push(resolve)) : local(method,args,...rest);
    document.querySelector('#nutrition [data-mc-p="7"]').click();
    document.querySelector('#nutrition [data-mc-p="30"]').click();
    const mic=window.lifeosMicro100.mic;
    pending[1]({entries:fd.entries});
    await new Promise(resolve=>setTimeout(resolve,10));
    pending[0]({entries:[]});
    await new Promise(resolve=>setTimeout(resolve,10));
    workerRequest=local;
    return [mic.period,mic.days.length];
  });
  assert.deepEqual(finalInterval,['30',1]);
  // Rendering a rejected response must not start another fetch by itself.
  const rejected=await page.evaluate(async()=>{
    const local=workerRequest;
    let reads=0;
    workerRequest=(method,args,...rest)=>{
      if(method!=='listFoodDiaryDays')return local(method,args,...rest);
      if(++reads>1)return new Promise(()=>{});
      return Promise.resolve({entries:[{id:'one',app:{id:'two'}}]});
    };
    document.querySelector('#nutrition [data-mc-p="7"]').click();
    await new Promise(resolve=>setTimeout(resolve,30));
    workerRequest=local;
    return [reads,!!document.querySelector('#nutrition [data-mc-retry]')];
  });
  assert.deepEqual(rejected,[1,true]);
  await page.locator('#nutrition [data-mc-retry]').click();
  await page.locator('[data-mc-k="magnesium"]').waitFor({timeout:3000});
  await page.locator('#nutrition [data-mc-p="oggi"]:visible').first().click();
  const unavailable=await page.evaluate(async()=>{
    const local=workerRequest;
    workerRequest=async()=>({entries:[{id:'one',app:{id:'two'}}]});
    await fdLoad();
    workerRequest=local;
    const root=document.querySelector('#nutrition');
    const micro=!!root.querySelector('[data-fd-retry]');
    n98.view='oggi';
    renderNutrition();
    return [micro,!!root.querySelector('[data-fd-retry]'),!!root.querySelector('.n98-kcal'),
      root.innerText.includes('Nessun alimento registrato')];
  });
  assert.deepEqual(unavailable,[true,true,false,false]);
  await page.locator('#nutrition [data-fd-retry]').click();
  await page.waitForSelector('[data-n98-qedit]:has-text("3 capsule")',{timeout:3000});
  // A slow response for yesterday must never replace today's rows.
  const interrupted = await page.evaluate(async () => {
    state.view = 'home';
    const pending = new Map();
    const local = workerRequest;
    workerRequest = (method,[day]) => new Promise(resolve => pending.set(day,resolve));
    fd.day = '2026-07-01';
    const slow = fdLoad();
    fd.day = '2026-07-02';
    const fast = fdLoad();
    pending.get(fd.day)({entries:[{day:fd.day}]});
    await fast;
    pending.get('2026-07-01')({entries:[{day:'2026-07-01'}]});
    await slow;
    // A settings outage is different from a successful empty document.
    fd.microGoals = {potassium:1400};
    fdServerTargets = undefined;
    workerRequest = async (method,[key]) => {
      if (key === 'nutrition-goals') throw Error('offline');
      return {doc:{calories:2100}};
    };
    fdLoadTargets();
    while (fd.targetsLoading) await new Promise(resolve=>setTimeout(resolve,5));
    workerRequest = local;
    return [fd.entries[0].day,fd.microGoals.potassium,fd.targetsRetryAt>Date.now(),fdServerTargets?.kcal];
  });
  assert.deepEqual(interrupted,['2026-07-02',1400,true,2100]);
  assert.deepEqual(errors,[]);
  console.log('Chrome + SQLite OK: 2 → 3 capsules, Mg 105 / K 315, custom 30/23, default 30/9. Phone payload simulated.');
} finally { await browser.close(); }
