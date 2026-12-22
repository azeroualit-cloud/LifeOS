import {chromium} from 'playwright';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const html=readFileSync(process.argv[2],'utf8');const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{for(const width of [375,1440]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'no-preference'});page.setDefaultTimeout(5000);await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
  await page.evaluate(()=>{const old=workerRequest;workerRequest=(method,args,...rest)=>method==='listFoodDiaryDays'?Promise.resolve({entries:[]}):old(method,args,...rest);fdServerTargets={kcal:2600,protein:160,carbs:360,fat:70};fd.microGoals={magnesium:350,potassium:1400};n98.usage={};n98.stacks=[];n98.view='oggi';window.drawNutrition=(day,kcal,protein)=>{fd.day=day;fd.entries=[{id:'odometer-fixture',day,at:day+'T12:00:00Z',name:'Pasto sintetico',kcal,protein,carbs:150,fat:30,grams:400,app:{nutrientValues:{magnesium:105,potassium:315}}}];renderNutrition()};fd.day='2026-07-14';fd.entries=[];setView('nutrition')});
  const draw=async(day,kcal,protein)=>page.evaluate(async([d,k,p])=>{drawNutrition(d,k,p);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));},[day,kcal,protein]);
  const calorie=page.locator('#nutrition [data-odometer="nutrition-calories"]'),protein=page.locator('#nutrition [data-odometer="nutrition-macro-protein"]');
  const digits=loc=>loc.locator('.life-digit').allTextContents();
  await draw('2026-07-14',1240,120);await calorie.waitFor();assert.deepEqual(await digits(calorie),[]);
  await draw('2026-07-14',1245,121);assert.deepEqual(await digits(calorie),['5']);assert.deepEqual(await digits(protein),['1']);assert.equal(await calorie.textContent(),await page.evaluate(()=>fdNum(1245)));assert.equal(await protein.textContent(),'121');assert.match(await protein.locator('..').textContent(),/121.*160 g/);assert.match(await page.locator('#nutrition .n98-kcal').getAttribute('aria-label'),/1245|1.245/);
  assert.deepEqual(await digits(page.locator('#nutrition [data-odometer="nutrition-macro-carbs"]')),[]);
  await draw('2026-07-15',1300,130);assert.deepEqual(await digits(calorie),[]);assert.deepEqual(await digits(protein),[]);
  await draw('2026-07-15',999,131);assert.deepEqual(await digits(calorie),[]);
  await draw('2026-07-15',1000,132);assert.deepEqual(await digits(calorie),[]);
  await page.evaluate(()=>{const el=document.createElement('span');el.id='odometer-format-fixture';el.textContent='1.240,50 €';document.getElementById('nutrition').append(el);window.lifeNumber(el,'1.241,70 €');});
  const fixture=page.locator('#odometer-format-fixture');assert.deepEqual(await digits(fixture),['1','7']);assert.equal(await fixture.textContent(),'1.241,70 €');
  await page.evaluate(()=>{const el=document.getElementById('odometer-format-fixture');lifeNumber(el,'−1.241,70 €');});assert.deepEqual(await digits(fixture),[]);
  await page.evaluate(()=>{const el=document.getElementById('odometer-format-fixture');lifeNumber(el,'•••• €');lifeNumber(el,'1.245,70 €');});assert.deepEqual(await digits(fixture),[]);
  // Leaving and re-entering nutrition is not a live numerical update.
  await page.evaluate(()=>setView('tasks'));await draw('2026-07-15',1005,135);await page.evaluate(()=>setView('nutrition'));await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.deepEqual(await digits(calorie),[]);
  await page.emulateMedia({reducedMotion:'reduce'});await draw('2026-07-15',1001,133);assert.deepEqual(await digits(calorie),[]);assert.deepEqual(await digits(protein),[]);
  await page.emulateMedia({reducedMotion:'no-preference'});await page.evaluate(()=>{state.assetsVisible=true;setView('today');life.homeFinanceRevision++;life.finance={...(life.finance||{}),summary:{...(life.finance?.summary||{}),monthlyRemaining:1240.50}};renderLifeOS()});
  const budget=page.locator('#today [data-odometer="dashboard-overview"]');await budget.waitFor();assert.match(await budget.textContent(),/1.240|1240/);
  // The actual privacy handler emits this event before replacing the UI.
  await page.evaluate(()=>{state.assetsVisible=false;document.dispatchEvent(new Event('lifeos:privacy-change'));renderLifeOS()});assert.match(await budget.textContent(),/••/);
  await page.evaluate(()=>{life.finance.summary.monthlyRemaining+=11;state.assetsVisible=true;document.dispatchEvent(new Event('lifeos:privacy-change'));renderLifeOS()});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.deepEqual(await digits(budget),[]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);console.log(width,'actual calorie/macro updates: only changed digits, day/format/sign/privacy/reduced motion guards, text and goals intact');await page.close();
}}finally{await browser.close()}
