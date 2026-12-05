/* Collaudo avviso «mesi senza stipendio»: HTML=<app.html> CHROMIUM_PATH=/usr/bin/google-chrome node tests/dc97-salary.mjs */
import {chromium} from 'playwright';import fs from 'node:fs';import assert from 'node:assert/strict';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
async function run(date,payDay){
 const ctx=await browser.newContext({viewport:{width:1280,height:800}});const page=await ctx.newPage();
 await page.clock.install({time:new Date(date+'T10:00:00')});
 await page.route('**/*',async r=>{const q=r.request();if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});
  const u=new URL(q.url());if(!u.pathname.startsWith('/api/'))return r.fulfill({status:503,body:'x'});
  const m=u.pathname.slice(5),a=q.postData()?JSON.parse(q.postData()):[];
  if(m==='getFinanceData'){const mm=`${a[0]}-${String(a[1]).padStart(2,'0')}`;
   const tx=payDay&&mm<'2026-12'&&mm>='2026-05'?[{date:mm+'-'+payDay,amount:1900,category:'Stipendio'}]:[];
   return r.fulfill({json:{transactions:tx,lifetime:{salaryHistory:['2026-05','2026-06','2026-07','2026-08','2026-09','2026-10'].map(month=>({month}))}}});}
  if(m==='listFoods')return r.fulfill({json:{foods:[]}});if(m==='getFinanceCategoryUsage')return r.fulfill({json:{rows:[]}});
  return r.fulfill({json:true});});
 await page.goto('http://lifeos.local');await page.waitForTimeout(300);
 await page.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');});
 await page.evaluate(()=>dc97Run());await page.waitForFunction(()=>dc97.done);
 const r=await page.evaluate(()=>({salary:dc97.salary,payDay:dc97.payDay}));await ctx.close();return r;
}
let r=await run('2026-12-05',10);assert.deepEqual(r.salary,[]);assert.equal(r.payDay,10);
r=await run('2026-12-10',10);assert.deepEqual(r.salary,[],'il giorno stesso non si segnala');
r=await run('2026-12-12',10);assert.deepEqual(r.salary,['2026-11'],'dopo il giorno di paga si segnala');
r=await run('2026-12-05',null);assert.equal(r.payDay,10);assert.deepEqual(r.salary,[]);
r=await run('2026-12-20',27);assert.deepEqual(r.salary,[],'paga il 27: non ancora');
console.log('ok');await browser.close();
