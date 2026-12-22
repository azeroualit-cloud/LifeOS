import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';
import {bloomFoodsAction} from '../../backend/bloom-foods/bloomfoods.mjs';
const html=readFileSync(process.argv[2],'utf8');
assert.ok(html.includes("connect-src 'none'"));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
const key='finance-categories';
const oldSource=execFileSync('git',['show','308e034:backend/bloom-foods/bloomfoods.mjs'],{encoding:'utf8'});
const oldWorker=await import('data:text/javascript;base64,'+Buffer.from(oldSource).toString('base64'));
const initial={groups:[{name:'Auto',items:['Benzina']}],income:['Rimborsi']};
const competing={groups:[{name:'Trasporti',items:['Carburante']}],income:['Rimborsi']};
const newDraft={groups:[{name:'Auto',items:['Benzina','Parcheggio']}],income:['Rimborsi']};
try {
 for(const width of [390,1366]){
  const db=env(),call=(method,args)=>bloomFoodsAction(db,method,args);
  const before=await call('saveSettings',[key,initial,Date.now()-10000]);
  let responseMode='current', writes=[];
  const page=await browser.newPage({viewport:{width,height:844}});
  await page.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({body:html,contentType:'text/html'}):route.fulfill({status:503}));
  await page.exposeFunction('categoryRequest',async(method,args)=>{
   if(method==='saveSettings'){
    writes.push(args);
    if(responseMode==='queued')return {saved:true,queued:true,doc:args[1],modified:args[2]};
    if(responseMode==='unknown')return {doc:args[1],modified:args[2]};
    if(responseMode==='droppedCas')return {saved:true,doc:args[1],modified:args[2],financeCategoryRevision:1};
   }
   if(responseMode==='readFail'&&method==='getSettings')throw Error('Offline');
   return responseMode==='legacy'?oldWorker.bloomFoodsAction(db,method,args):call(method,args);
  });
  await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
  await page.evaluate(()=>{
   const local=workerRequest; workerRequest=(name,args,...rest)=>['saveSettings','getSettings'].includes(name)&&args[0]==='finance-categories'?window.categoryRequest(name,args):local(name,args,...rest);
   Object.assign(cat,{loaded:false,busy:'',saved:null,draft:null,error:'',msg:'',modified:0});
   document.getElementById('cat95')?.remove();const host=document.createElement('div');document.body.append(host);host.innerHTML=catHtml();
  });
  await page.waitForSelector('[data-cat-save]');
  const edit=()=>page.evaluate(()=>catMutate(d=>d.groups[0].items.push('Parcheggio')));
  await edit();
  await call('saveSettings',[key,competing,before.modified+1]);
  await page.locator('[data-cat-save]').click();await page.waitForFunction(()=>cat.busy!=='save' && !!(cat.error||cat.msg));
  assert.deepEqual((await call('getSettings',[key])).doc,competing,'stale form must not overwrite current Worker');
  assert.deepEqual(await page.evaluate(()=>cat.draft),newDraft,'stale draft preserved');
  assert.equal(writes[0][3],before.modified,'expected version negotiated');
  await page.locator('[data-cat-discard]').click();await page.waitForFunction(()=>cat.saved?.groups[0].name==='Trasporti' && !cat.busy);
  const after=await call('getSettings',[key]);
  await edit();
  responseMode='queued';await page.locator('[data-cat-save]').click();await page.waitForFunction(()=>!cat.busy && !!cat.msg);
  assert(await page.evaluate(()=>!!cat.draft));assert.doesNotMatch(await page.evaluate(()=>cat.msg),/^Salvato/);assert.deepEqual((await call('getSettings',[key])).doc,after.doc);
  responseMode='unknown';await page.locator('[data-cat-save]').click();await page.waitForFunction(()=>!cat.busy && !!cat.error);
  assert(await page.evaluate(()=>!!cat.draft));
  responseMode='droppedCas';await page.locator('[data-cat-save]').click();await page.waitForFunction(()=>!cat.busy && !!cat.error);
  assert(await page.evaluate(()=>!!cat.draft),'missing echoed CAS precondition is not confirmed');
  assert.deepEqual((await call('getSettings',[key])).doc,after.doc);
  responseMode='current';await page.locator('[data-cat-save]').click();await page.waitForFunction(()=>!cat.busy && !cat.draft);
  assert.deepEqual((await call('getSettings',[key])).doc.groups[0].items,['Carburante','Parcheggio']);
  responseMode='legacy';await page.evaluate(async()=>{cat.loaded=false;await catLoad();});
  await page.evaluate(()=>catMutate(d=>d.groups[0].items.push('Pedaggio')));
  await page.locator('[data-cat-save]').click();await page.waitForFunction(()=>!cat.busy&&!cat.draft);
  assert.equal(writes.at(-1).length,3,'old endpoint does not advertise conditional writes');
  assert.deepEqual((await call('getSettings',[key])).doc.groups[0].items,['Carburante','Parcheggio','Pedaggio']);
  responseMode='readFail';await page.evaluate(async()=>{cat.loaded=false;await catLoad();});
  assert.equal(await page.locator('[data-cat-save]').count(),0);
  responseMode='legacy';
  // Small synthetic panel is mounted outside the shell; exercise its delegated event without fixed-nav coverage.
  await page.locator('[data-cat-reload]').dispatchEvent('click');await page.waitForSelector('[data-cat-save]');
  assert.equal(await page.evaluate(()=>cat.ready),true);
  console.log(width,'category draft/CAS, queued, malformed receipt, legacy compatibility, read retry');await page.close();
 }
} finally {await browser.close();}
