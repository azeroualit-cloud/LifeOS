/* Collaudo WRAPPED-109 (anno + settimana a storie), dati finti: CHROMIUM_PATH=/usr/bin/google-chrome node tests/wrapped109.mjs
   SHOTS=cartella salva le foto di ogni storia. */
import {chromium} from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');
const SHOTS=process.env.SHOTS;
let s=42;const r=()=>(s=(s*1103515245+12345)%2147483648)/2147483648;
const iso=d=>d.toISOString().slice(0,10);
const days=[];for(let d=new Date(Date.UTC(2026,0,1));d<=new Date(Date.UTC(2026,11,14));d.setUTCDate(d.getUTCDate()+1))days.push(iso(d));
const health=[];let kg=84.6;
for(const d of days){health.push({day:d,type:'HKQuantityTypeIdentifierStepCount',sum:Math.round(3000+r()*12000),count:20});
 if(r()<.45)health.push({day:d,type:'HKWorkoutTypeIdentifier',sum:Math.round(40+r()*50),count:1});
 if(r()<.5){kg-=0.013+(r()-.5)*.05;health.push({day:d,type:'HKQuantityTypeIdentifierBodyMass',sum:+kg.toFixed(2),count:1});}
 if(d<'2026-11-03'&&r()<.85)health.push({day:d,type:'HKQuantityTypeIdentifierDietaryEnergyConsumed',sum:Math.round(1900+r()*800),count:4},{day:d,type:'HKQuantityTypeIdentifierDietaryProtein',sum:150,count:4},{day:d,type:'HKQuantityTypeIdentifierDietaryCarbohydrates',sum:250,count:4},{day:d,type:'HKQuantityTypeIdentifierDietaryFatTotal',sum:70,count:4});}
const foods=['Yogurt greco','Pollo','Riso basmati','Banana','Uova','Pasta'];
const diary=[];for(const d of days.filter(d=>d>='2026-11-03'))for(let k=0;k<4;k++)diary.push({at:d+'T'+String(8+k*4).padStart(2,'0')+':00:00+01:00',name:foods[Math.floor(r()*foods.length)],kcal:400+Math.round(r()*300),protein:35,carbs:60,fat:18});
const cats=['Affitto','Spesa','Fuori casa','Benzina','Svago','Abbonamenti','Vestiti'];
const kinds=['morning','afternoon','night','rest','morning','afternoon','rest'];
const tx=(y,m)=>{const out=[];for(const d of days.filter(d=>d.startsWith(`${y}-${String(m).padStart(2,'0')}`))){if(d.endsWith('-01'))out.push({date:d,amount:-650,type:'Spesa',category:'Affitto'});for(let k=0;k<3;k++)if(r()<.5)out.push({date:d,amount:-Math.round(3+r()*45),type:'Spesa',category:cats[1+Math.floor(r()*6)]});if(d.endsWith('-10'))out.push({date:d,amount:2100,type:'Entrata',category:'Stipendio'},{date:d,amount:-300,type:'Trasferimento'});}return out;};
const bloom={items:Array.from({length:40},(_,i)=>({id:'b'+i,place:JSON.stringify({name:'Posto '+i,latitude:45.40+r()*.15,longitude:9.10+r()*.2,kind:['Ristorante','Bar','Viaggio','Museo'][i%4]})}))};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const ctx=await browser.newContext({viewport:{width:1280,height:900},colorScheme:'dark',deviceScaleFactor:1});
const page=await ctx.newPage();const errors=[];
await page.clock.install({time:new Date('2026-12-14T10:00:00')});
page.on('pageerror',e=>{if(!/Invalid time value/.test(e.message))errors.push(e.message)});
await page.route('**/*',async q=>{const rq=q.request();
 if(rq.isNavigationRequest())return q.fulfill({body:html,contentType:'text/html'});
 const u=new URL(rq.url());if(!u.pathname.startsWith('/api/'))return q.fulfill({status:503,body:'x'});
 const m=u.pathname.slice(5),a=rq.postData()?JSON.parse(rq.postData()):[];
 if(m==='listHealthDays')return q.fulfill({json:{version:1,days:health.filter(x=>x.day>=a[0]&&x.day<=a[1])}});
 if(m==='listFoodDiaryDays')return q.fulfill({json:{entries:diary.filter(e=>e.at.slice(0,10)>=a[0]&&e.at.slice(0,10)<=a[1])}});
 if(m==='getFinanceData')return q.fulfill({json:{transactions:tx(a[0],a[1])}});
 if(m==='getLifeData')return q.fulfill({json:{today:'2026-12-14',shifts:days.filter(d=>d.startsWith(a[0])).map((d,i)=>({day:d,kind:kinds[i%7]})),events:[],tasks:[],categories:[]}});
 if(m==='getBloom')return q.fulfill({json:bloom});
 return q.fulfill({json:{}});});
await page.goto('http://lifeos.local');await page.clock.runFor(500);
const fn=await page.evaluate(()=>[typeof loWrapped,typeof loWeekly]);
assert.deepEqual(fn,['function','function']);
// dati: anno
const Y=await page.evaluate(async()=>{const R=await lifeosWrapped.load('2026-01-01','2026-12-14',true);const sl=lifeosWrapped.yearSlides(2026,R);return {n:sl.length,txt:sl.map(x=>x.html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').slice(0,90))};});
assert.equal(Y.n,9,JSON.stringify(Y.txt));
assert(/Affitto/.test(Y.txt[1])&&!/Stipendio/.test(Y.txt.join()),'spese senza entrate/trasferimenti');
const W=await page.evaluate(async()=>{const mon=lifeosWrapped.lastMonday('2026-12-14');const R=await lifeosWrapped.load('2026-11-09','2026-12-13',false);return {mon,n:lifeosWrapped.weekSlides(mon,R).length};});
assert.equal(W.mon,'2026-12-07');assert.equal(W.n,7);
// lettore
const shoot=async(tag,n)=>{for(let k=0;k<n;k++){await page.clock.runFor(2600);if(SHOTS)await page.locator('.w9-ph').screenshot({path:`${SHOTS}/${tag}-${k}.png`});await page.keyboard.press('ArrowRight');}};
await page.evaluate(()=>loWrapped());await page.waitForSelector('.w9-s.on',{timeout:8000});await shoot('anno',9);
await page.keyboard.press('Escape');await page.clock.runFor(400);assert.equal(await page.locator('.w9').count(),0);
await page.evaluate(()=>loWeekly(true));await page.waitForSelector('.w9-s.on',{timeout:8000});await shoot('settimana',7);
await page.click('[data-w9="x"]');await page.clock.runFor(400);
// ingressi
await page.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');setView('today')});await page.clock.runFor(800);
if(SHOTS)await page.screenshot({path:`${SHOTS}/dashboard.png`});
await page.evaluate(()=>setView('stats'));await page.clock.runFor(1500);
assert.equal(await page.locator('#stats .w9-row2 .w9-ban').count(),2);
if(SHOTS)await page.screenshot({path:`${SHOTS}/statistiche.png`});
assert.deepEqual(errors,[]);
await browser.close();console.log('WRAPPED_109_OK');
