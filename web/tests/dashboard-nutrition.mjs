import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const html = readFileSync(process.argv[2],'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());
  await page.goto('https://lifeos.invalid/');
  await page.waitForSelector('.loSummary button');
  await page.evaluate(()=>{
    let old=workerRequest;
    window.diaryCalls=0; window.failDiary=true;
    fdServerTargets=undefined; fd.microGoals=undefined; fd.targetsRetryAt=0;
    workerRequest=async (method,args,...rest)=>{
      if(method==='listFoodDiaryDays'){
        diaryCalls++;
        if(failDiary)throw Error('offline test');
        return {entries:[{id:'sample',app:{id:'sample'},kcal:384,protein:24,carbs:45,fat:10}]};
      }
      if(method==='getSettings'&&args[0]==='nutrition-targets')return {doc:{calories:2300,protein:150,carbohydrate:250,fat:60}};
      if(method==='getSettings'&&args[0]==='nutrition-goals')return {doc:{micro:{potassium:1400},fibre:35}};
      return old(method,args,...rest);
    };
    life.data.today='2026-07-14';renderLifeOS();
  });
  const card=page.locator('.d-nut');
  await page.waitForFunction(()=>window.diaryCalls>=1);
  await page.waitForTimeout(100);
  assert.match(await card.textContent(),/non disponibile/i);
  assert.equal(await card.locator('.d-big').count(),0);
  assert.equal(await page.evaluate(()=>diaryCalls),1);
  await page.evaluate(()=>{window.failDiary=false;});
  await card.getByRole('button',{name:'Riprova'}).click();
  await card.locator('.d-big').waitFor();
  assert.match(await card.locator('.d-big').textContent(),/384/);
  assert.match(await card.locator('.d-big').textContent(),/2[.]?300/);
  await page.evaluate(()=>{life.data.today='2026-07-15';window.failDiary=true;renderLifeOS();});
  await page.waitForTimeout(100);
  assert.match(await card.textContent(),/non disponibile/i);
  assert.equal(await card.locator('.d-big').count(),0);
  assert.equal(await page.evaluate(()=>diaryCalls),3);
  assert.equal(await page.evaluate(()=>fd.microGoals.potassium),1400);
  console.log('Dashboard: failed day shown as unavailable, one request, manual recovery, correct targets, next day no stale values');
} finally {await browser.close();}
