import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync(process.argv[2],'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
 for(const width of [375,1440]){
  const page=await browser.newPage({viewport:{width,height:900}});
  await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());
  await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
  await page.evaluate(()=>{
   const current=todayIso().slice(0,7);
   const row=(n,categories)=>({month:finPrev(current,n),categories});
   window.avgFixture=[row(0,[{name:'Benzina',amount:220},{name:'Bollo',amount:0}]),row(1,[{name:'Benzina',amount:210}]),row(2,[]),row(3,[{name:'Benzina',amount:225},{name:'Affitto',amount:450}])];
   const old=workerRequest;
   workerRequest=(method,args,...rest)=>method==='getFinanceCategoryPeriod'?Promise.resolve({months:window.avgFixture}):old(method,args,...rest);
   localStorage.setItem(FIN_AVG_KEY,finPrev(current,3));
   finAvgCache.clear();loTrendLoads.clear();setView('overview');
  });
  const detail=page.locator('#overview details').filter({has:page.locator('.fo-catavg')});
  await detail.locator('summary').first().click();
  const box=detail.locator('.fo-catavg-body');
  const fuel=box.locator('.fo-ca').filter({hasText:'Benzina'});
  await fuel.waitFor();
  assert.match(await fuel.textContent(),/218/,'Media registrata 210 e 225: 217,50 -> 218 EUR, non 145');
  assert.match(await fuel.textContent(),/2\/3/,'Explicit known/selected period count');
  assert.equal(await fuel.locator('em').textContent(),'—','No delta on unknown coverage');
  const rent=box.locator('.fo-ca').filter({hasText:'Affitto'});
  assert.match(await rent.textContent(),/Nessun dato/,'Missing current category is not zero');
  const bollo=box.locator('.fo-ca').filter({hasText:'Bollo'});
  assert.match(await bollo.textContent(),/0 €/,'Explicit zero retained');
  const selector=detail.locator('[data-fin-avg-from]');
  await selector.selectOption({index:0});
  await page.waitForFunction(()=>document.querySelector('#overview .fo-catavg-body')?.textContent.includes('2/12'));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  await page.evaluate(()=>{state.assetsVisible=false;const key=document.querySelector('#overview .fo-catavg').dataset.key;finCatAvgLoad(key);});
  await page.waitForFunction(()=>document.querySelector('#overview .fo-catavg-body')?.textContent.includes('••••'));
  assert.equal(await box.locator('.fo-ca-t i').count(),0,'Privacy removes numeric bar widths');
  await page.close();
 }
}finally{await browser.close();}
