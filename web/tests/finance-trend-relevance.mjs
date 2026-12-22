import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync(process.argv[2],'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());
  page.setDefaultTimeout(5000);
  await page.goto('https://lifeos.invalid/');
  await page.waitForSelector('.loSummary button');
  const results=await page.evaluate(()=>{
    const current='2026-07';
    const row=(month,amount)=>({month,categories:[{name:'Benzina',amount}]});
    const old=[row('2026-05',400),row('2026-04',100),row('2026-03',100)];
    const hole=[row('2026-06',400),row('2026-05',100),row('2026-03',100)];
    const contiguous=[row('2026-06',400),row('2026-05',100),row('2026-04',100),row('2026-03',100)];
    const summarize=rows=>{const m=loTrendModel(rows,current,current,['Benzina']);return {reference:m.reference,baseline:m.baseline,focused:m.focused.map(x=>m.labels.get(x.name)),history:m.history.size};};
    const stable=[row('2026-07',800),row('2026-06',220),row('2026-05',210),row('2026-04',225)];
    return [summarize(old),summarize(hole),summarize(contiguous),summarize(stable)];
  });
  assert.deepEqual(results,[{reference:null,baseline:[],focused:[],history:3},
    {reference:'2026-06',baseline:['2026-05'],focused:[],history:3},
    {reference:'2026-06',baseline:['2026-05','2026-04','2026-03'],focused:['Benzina'],history:4},
    {reference:'2026-06',baseline:['2026-05','2026-04'],focused:[],history:4}]);
  await page.evaluate(()=>{
    const current=todayIso().slice(0,7);
    const row=(n,amount)=>({month:finPrev(current,n),categories:[{name:'Benzina',amount}]});
    window.trendFixture=[row(2,400),row(3,100),row(4,100)];
    const old=workerRequest; workerRequest=(method,args,...rest)=>method==='getFinanceCategoryPeriod'?Promise.resolve({months:window.trendFixture}):old(method,args,...rest);
    finAvgCache.clear();loTrendLoads.clear();
    state.assetsVisible=true;
    document.body.insertAdjacentHTML('beforeend',loTrendCard({key:current,year:Number(current.slice(0,4)),month:Number(current.slice(5,7))},''));
  });
  const card=page.locator('.lo-trend-card');
  await card.locator('[data-lo-trend-cat]').waitFor();
  assert.equal(await card.locator('[data-lo-trend-pick]').count(),0);
  assert.match(await card.locator('[data-lo-trend-summary]').textContent(),/mese chiuso/);
  const selected=card.locator('[data-lo-trend-cat]');
  await selected.selectOption('benzina');
  await card.locator('.lo-trend-bar').first().waitFor();
  assert.ok(await card.locator('.lo-trend-bar[data-kind="missing"]').count()>0);
  console.log('Trend: no stale or discontinuous ranking, contiguous comparison preserved, historical chart remains available.');
}finally {await browser.close();}
