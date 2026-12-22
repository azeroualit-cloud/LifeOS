import {chromium} from 'playwright';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';import {bloomFoodsAction} from '../../backend/bloom-foods/bloomfoods.mjs';
const html=readFileSync(process.argv[2],'utf8'),audit=process.argv.includes('--audit');const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{for(const width of [375,1440]){
  const db=env(), request=(action,args)=>bloomFoodsAction(db,action,args);
  for(let i=0;i<40;i++)await request('saveBloomItem',[{id:'finance-observer-fixture-'+i,title:'Nota sintetica '+i,text:'Corpo di prova',kind:'note'}]);
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});page.setDefaultTimeout(5000);await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());await page.exposeFunction('bloomRequest',request);await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
  for(const view of ['movements','budget','analysis']){
    await page.evaluate(v=>setView(v),view);const control=page.locator(`#${view} [data-fin-info][aria-label^="Maggiori informazioni:"]`).filter({visible:true}).last();await control.waitFor();
    const expanded=await control.getAttribute('aria-expanded');if(expanded==='true')await control.click();await control.click();assert.equal(await control.getAttribute('aria-expanded'),'true');assert.ok(await control.evaluate(el=>[...el.closest('.card,.fh-card,.finance-chart,section').querySelectorAll('.fin-note')].some(n=>!n.hidden)));await control.click();assert.equal(await control.getAttribute('aria-expanded'),'false');
  }
  await page.evaluate(async()=>{nb.bloom=await window.bloomRequest('getBloom',[])});
  const counts=await page.evaluate(async()=>{
    const totals={};let phase='setup';const query=Document.prototype.querySelectorAll, elementQuery=Element.prototype.querySelectorAll;
    function wrap(original){return function(selector,...args){const result=original.call(this,selector,...args);const kind=selector.startsWith('#movements .card p.hint')?'financeInfo':selector==='select[name="category"]'?'category':null;if(kind){const x=(totals[phase]??={})[kind]??={scans:0,visited:0};x.scans++;x.visited+=result.length;}return result;}}
    Document.prototype.querySelectorAll=wrap(query);Element.prototype.querySelectorAll=wrap(elementQuery);
    async function flush(ms=90){await new Promise(r=>setTimeout(r,ms));}
    for(const [name,view,run] of [['activity','tasks',()=>renderLifeOS()],['nutrition','nutrition',()=>renderNutrition()],['bloom','bloom',()=>renderBloom()]]){
      setView(view);await flush(150);phase=name;totals[phase]={financeInfo:{scans:0,visited:0},category:{scans:0,visited:0}};for(let i=0;i<6;i++){run();await flush();}phase='setup';
    }
    Document.prototype.querySelectorAll=query;Element.prototype.querySelectorAll=elementQuery;return totals;
  });
  console.log(width,JSON.stringify(counts));if(!audit)for(const key of ['activity','nutrition','bloom'])assert.equal(counts[key].financeInfo.scans,0,JSON.stringify(counts));
  // Re-render target sections and exercise their original expand/collapse UI.
  for(const view of ['movements','budget','analysis']){await page.evaluate(v=>setView(v),view);const control=page.locator(`#${view} [data-fin-info][aria-label^="Maggiori informazioni:"]`).filter({visible:true}).last();await control.waitFor();await control.click();assert.equal(await control.getAttribute('aria-expanded'),'true');await control.click();assert.equal(await control.getAttribute('aria-expanded'),'false');}
  // Existing category pills and automatic suggestion are independent.
  await page.evaluate(()=>setView('movements'));await page.locator('.page-fab .fab-button').click();const modal=page.locator('#dialog .modal');await modal.locator('.ff-cats button').first().waitFor();await modal.locator('.ff-cats button').filter({hasText:'Spostamenti'}).click();const leaf=modal.locator('.lo-subpills button').filter({hasText:'Benzina'});await leaf.waitFor();await leaf.click();assert.equal(await modal.locator('select[name="category"]').inputValue(),'Benzina');assert.equal(await leaf.getAttribute('aria-checked'),'true');await modal.locator('.form-actions button').filter({hasText:'Annulla'}).click();
  await page.close();
}}finally{await browser.close()}
