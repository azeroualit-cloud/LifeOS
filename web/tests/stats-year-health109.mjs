/* Collaudo STORICO-ANNO-109: Nutrizione > Statistiche > A mostra l'anno anche dove il diario del sito è vuoto (Apple Salute). CHROMIUM_PATH=/usr/bin/google-chrome node tests/stats-year-health109.mjs */
import {chromium} from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');
const today='2026-12-14';
const add=(iso,n)=>new Date(Date.parse(iso+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const page=await (await browser.newContext({viewport:{width:1440,height:900},colorScheme:'dark'})).newPage();
const errs=[];page.on('pageerror',e=>{if(!/Invalid time value/.test(e.message))errs.push(e.message)});
await page.route('**/*',async r=>{const q=r.request();
 if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});
 const u=new URL(q.url());if(!u.pathname.startsWith('/api/'))return r.fulfill({status:503,body:'x'});
 const m=u.pathname.slice(5),a=q.postData()?JSON.parse(q.postData()):[];
 if(m==='listFoodDiaryDays'){const out=[];for(let i=0;i<30;i++){const d=add(today,-i);if(d>=a[0]&&d<=a[1])out.push({id:d,at:d+'T10:00:00Z',name:'Pasto',kcal:3000});}return r.fulfill({json:{entries:out}});}
 if(m==='listHealthDays'){const out=[];for(let i=0;i<400;i++){const d=add(today,-i);if(d>=a[0]&&d<=a[1])out.push({day:d,type:'HKQuantityTypeIdentifierDietaryEnergyConsumed',unit:'kcal',sum:2000,count:3});}return r.fulfill({json:{version:1,days:out}});}
 if(m==='listFoods')return r.fulfill({json:{foods:[]}});
 if(m==='getSettings')return r.fulfill({json:{doc:a[0]==='nutrition-targets'?{calories:2200,protein:150,carbohydrate:250,fat:70}:a[0]==='supplement-stacks'?{stacks:[]}:{},modified:1}});
 return r.fulfill({json:true});});
await page.goto('http://lifeos.local');await page.waitForTimeout(300);
await page.evaluate((t)=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:t,shifts:[],events:[],tasks:[],categories:[]};fd.goals={kcal:2200,protein:150,carbs:250,fat:70};n98.view='stats';setView('nutrition');},today);
await page.waitForTimeout(1500);await page.waitForSelector('[data-n3-period="A"]');await page.click('[data-n3-period="A"]');await page.waitForTimeout(1500);
await page.click('[data-n3-open="calories"]');await page.waitForTimeout(1200);
const t=await page.locator('#nutrition').innerText();
assert(/Min 2000/.test(t),'il minimo dell\'anno è 2000 (da Apple Salute): '+t.slice(0,300));
assert(await page.evaluate(()=>n103.health['2026-02-10']?.calories===2000),'febbraio letto da Apple Salute');
await browser.close();
assert.deepEqual(errs,[]);console.log('ok');
