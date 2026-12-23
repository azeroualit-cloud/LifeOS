import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html=readFileSync(process.argv[2],'utf8'),audit=process.argv.includes('--audit');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try {for(const width of [320,375,1440]){
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
 await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());
 await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
 for(const theme of ['dark','light']){
  await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
  await page.evaluate(()=>{setView('tasks');life.data={...life.data,categories:[{key:'action',label:'Attivo'}],tasks:Array.from({length:80},(_,i)=>({id:i,title:'Attivita sintetica '+i,status:'todo',list_kind:'action'})),events:[],upcomingEvents:[],activityEvents:[]};renderLifeOS();});
  await page.waitForTimeout(300);
  const counts=await page.evaluate(async()=>{
    const orig=Document.prototype.querySelectorAll;let nav=0,tabs=0;
    Document.prototype.querySelectorAll=function(s,...args){if(s==='.nav button[data-view]')nav++;if(s==='.os-category-tabs,.finance-tabs')tabs++;return orig.call(this,s,...args)};
    try {for(let i=0;i<8;i++){renderLifeOS();await new Promise(r=>setTimeout(r,90));}return {nav,tabs};}
    finally{Document.prototype.querySelectorAll=orig;}
  });
  console.log(width,theme,JSON.stringify(counts));
  if(!audit)assert.deepEqual(counts,{nav:0,tabs:0});
  for(const view of ['calendar','nutrition','today','movements','analysis','budget']){
    await page.evaluate(v=>setView(v),view);
    await page.waitForFunction(()=>[...document.querySelectorAll('.nav button[data-view]')].every(b=>(b.getAttribute('aria-current')==='page')===b.classList.contains('active')));
  }
  // Legacy horizontal tabs are not rendered by the current board. Validate
  // the retained shared contract with a synthetic strip in the real shell.
  await page.evaluate(()=>{
    const strip=document.createElement('nav');
    strip.className='os-category-tabs';
    strip.style.cssText='width:140px;overflow-x:auto;position:relative';
    for(let i=0;i<8;i++){const b=document.createElement('button');b.textContent='Synthetic '+i;strip.append(b)}
    document.querySelector('.shell').append(strip);
    strip.lastElementChild.classList.add('active');
  });
  await page.waitForFunction(()=>document.querySelector('.shell>.os-category-tabs')?.scrollLeft>0);
  await page.evaluate(()=>document.querySelector('.shell>.os-category-tabs').remove());
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
 }
 await page.close();
}}finally{await browser.close();}
