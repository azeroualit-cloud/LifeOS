import {chromium} from 'playwright';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';import {bloomFoodsAction} from '../../backend/bloom-foods/bloomfoods.mjs';
const html=readFileSync(process.argv[2],'utf8'),audit=process.argv.includes('--audit');const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{for(const width of [375,1440]){
  const db=env(), request=(action,args)=>bloomFoodsAction(db,action,args);
  for(let i=0;i<250;i++)await request('saveBloomItem',[{id:'perf-'+i,title:'Nota sintetica '+i,text:'Corpo di prova',kind:'note'}]);
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});page.setDefaultTimeout(5000);await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());await page.exposeFunction('bloomRequest',request);await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
  await page.evaluate(async()=>{const old=workerRequest;workerRequest=(method,args,...rest)=>['getBloom','getBloomItem'].includes(method)?window.bloomRequest(method,args):old(method,args,...rest);nb.bloom=await window.bloomRequest('getBloom',[]);setView('bloom')});
  const cards=page.locator('#bloom .b100-card[data-nb-item]');await cards.first().waitFor();assert.equal(await cards.count(),250);
  const selection=page.locator('#bloom [data-ux-select]');await selection.waitFor();await selection.click();await cards.first().click();const chosen=await cards.first().getAttribute('data-nb-item');assert.equal(await cards.first().evaluate(el=>el.classList.contains('ux-sel')),true);
  await page.evaluate(()=>renderBloom());await page.waitForFunction(id=>document.querySelector(`[data-nb-item="${id}"]`)?.classList.contains('ux-sel'),chosen);
  await selection.click();assert.equal(await page.locator('#bloom .ux-sel').count(),0);
  const counts=await page.evaluate(async()=>{
    const totals={};let phase='setup'; const query=Document.prototype.querySelectorAll, elementQuery=Element.prototype.querySelectorAll;
    function wrap(original){return function(selector,...args){const result=original.call(this,selector,...args);if(selector==='#bloom .b100-card[data-nb-item]'||selector==='.b100-card[data-nb-item]'){const x=totals[phase]??={scans:0,visited:0};x.scans++;x.visited+=result.length;}return result;}}
    Document.prototype.querySelectorAll=wrap(query);Element.prototype.querySelectorAll=wrap(elementQuery);
    async function flush(){await new Promise(r=>setTimeout(r,0));}
    for(const [name,view,run] of [['activity','tasks',()=>renderLifeOS()],['finance','overview',()=>render()],['nutrition','nutrition',()=>renderNutrition()]]){
      setView(view);await flush();phase=name;totals[phase]={scans:0,visited:0};const start=performance.now();for(let i=0;i<10;i++){run();await flush();}totals[phase].elapsed=Math.round(performance.now()-start);phase='setup';
    }
    Document.prototype.querySelectorAll=query;Element.prototype.querySelectorAll=elementQuery;return totals;
  });
  assert.equal(await cards.count(),250);console.log(width,JSON.stringify(counts));if(!audit)for(const key of ['activity','finance','nutrition'])assert.equal(counts[key].visited,0,JSON.stringify(counts));
  await page.evaluate(()=>setView('bloom'));await selection.waitFor();await selection.click();await cards.nth(1).click();assert.ok(await cards.nth(1).evaluate(el=>el.classList.contains('ux-sel')));await selection.click();
  await page.close();
}}finally{await browser.close()}
