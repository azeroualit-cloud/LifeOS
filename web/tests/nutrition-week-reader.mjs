import {chromium} from 'playwright';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const html=readFileSync(process.argv[2],'utf8'),audit=process.argv.includes('--audit');const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{for(const width of [375,1440]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});page.setDefaultTimeout(5000);await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
  const metrics=await page.evaluate(async()=>{
    const A='2026-07-06',B='2026-07-13';window.weekPending=[];const old=workerRequest;
    fdServerTargets={kcal:2300,protein:150,carbs:250,fat:60};fd.microGoals={};n98.usage={};n98.stacks=[];fd.entries=[];fd.week=null;fd.weekLoading=null;
    workerRequest=(method,args,...rest)=>method==='listFoodDiaryDays'&&args[1]===fdShift(args[0],6)?new Promise((resolve,reject)=>weekPending.push({from:args[0],resolve,reject})):method==='listFoodDiaryDays'?Promise.resolve({entries:[]}):old(method,args,...rest);
    fd.day=A;n98.view='oggi';setView('nutrition');fd.entries=[];
    for(const day of [A,B,A]){fd.day=day;fd.entries=[];renderNutrition();}
    const before=weekPending.map(x=>x.from);const rows=(from,kcal)=>({entries:[{id:'row-'+from,day:from,at:from+'T12:00:00Z',kcal,protein:0,carbs:0,fat:0,fibre:0}]});
    const flush=()=>new Promise(r=>setTimeout(r,10));
    weekPending.find(x=>x.from===A).resolve(rows(A,700));await flush();
    weekPending.find(x=>x.from===B).resolve(rows(B,1200));await flush();
    return {before,after:weekPending.map(x=>x.from),selected:fd.day,week:fd.week,loading:fd.weekLoading};
  });
  console.log(width,JSON.stringify(metrics));if(audit){await page.close();continue;}
  assert.deepEqual(metrics.before,['2026-07-06','2026-07-13']);assert.deepEqual(metrics.after,metrics.before);assert.equal(metrics.week.from,metrics.selected);assert.equal(metrics.week.totals[metrics.selected],700);assert.equal(metrics.loading,null);
  const more=page.locator('#nutrition .lo-nut-more');await more.locator('summary').click();assert.match(await more.textContent(),/700/);
  await page.evaluate(()=>{fd.day='2026-07-20';fd.entries=[];renderNutrition();});await page.evaluate(()=>weekPending.find(x=>x.from==='2026-07-20').reject(Error('offline test')));await page.waitForFunction(()=>fd.week?.error);assert.match(await more.textContent(),/non disponibile/i);assert.equal(await more.locator('.n98-week').count(),0);
  const n=await page.evaluate(()=>weekPending.length);await page.evaluate(()=>{for(let i=0;i<5;i++)renderNutrition()});assert.equal(await page.evaluate(()=>weekPending.length),n);
  await more.getByRole('button',{name:'Riprova'}).click();await page.waitForFunction(n=>weekPending.length===n+1,n);
  await page.evaluate(()=>weekPending.at(-1).resolve({entries:[{id:'retry-week',day:'2026-07-20',at:'2026-07-20T12:00:00Z',kcal:900,protein:0,carbs:0,fat:0,fibre:0},{id:'zero-week',day:'2026-07-21',at:'2026-07-21T12:00:00Z',kcal:0,protein:0,carbs:0,fat:0,fibre:0}]}));await page.waitForFunction(()=>fd.week?.totals?.['2026-07-20']===900);assert.match(await more.textContent(),/900/);
  const explicitZero=more.locator('[data-fd-goto="2026-07-21"]');assert.match(await explicitZero.getAttribute('aria-label'),/0 kcal/);assert.equal(await explicitZero.locator('.nu-v').textContent(),'0');
  const weekCalls=await page.evaluate(()=>weekPending.length);const sameWeek=more.locator('[data-fd-goto="2026-07-22"]');assert.match(await sameWeek.getAttribute('aria-label'),/Non registrato/);await sameWeek.click();await page.waitForFunction(()=>fd.day==='2026-07-22');assert.equal(await page.evaluate(()=>weekPending.length),weekCalls);
  await page.close();
}}finally{await browser.close()}
