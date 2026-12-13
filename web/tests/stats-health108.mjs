/* Collaudo Statistiche 108, Passi e Allenamenti (dati finti): HTML=<app.html> CHROMIUM_PATH=/usr/bin/google-chrome SHOTS=<cartella> node tests/stats100.mjs */
import {chromium} from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');
const shots=process.env.SHOTS||'';if(shots)fs.mkdirSync(shots,{recursive:true});
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const addDays=(iso,n)=>new Date(Date.parse(iso+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
const today='2026-12-05';
const kinds=['morning','afternoon','night','rest'];
const shifts=[];for(let i=0;i<150;i++){const d=addDays(today,-i);shifts.push({day:d,kind:kinds[i%4]});}
const types={version:1,labels:[],people:[],types:[
 {id:'incontro',name:'Incontro',icon:'sparkles',color:'violet',private:true,brush:true,fields:[]},
 {id:'corsa',name:'Corsa',icon:'sparkles',color:'blue',fields:[
  {id:'f_km',name:'Distanza',kind:'number',unit:'km'},{id:'f_min',name:'Durata',kind:'duration'},{id:'f_fat',name:'Fatica',kind:'rating'},
  {id:'f_co',name:'Con compagnia',kind:'bool'},{id:'f_pe',name:'Percorso',kind:'choice',options:['Lungofiume','Collina','Parco']},
  {id:'f_se',name:'Sensazioni',kind:'multi',options:['Leggero','Caldo','Crampi']},{id:'f_no',name:'Appunti',kind:'text'}]},
 {id:'peso',name:'Peso',icon:'sparkles',color:'green',fields:[{id:'f_kg',name:'Peso',kind:'number',unit:'kg'}]},
]};
const entries=[];let n=0;
for(let i=0;i<120;i++){const day=addDays(today,-i),k=kinds[i%4];
 if(i%3===0){const km=k==='rest'?8+rnd()*3:4+rnd()*2;entries.push({id:'c'+n++,day,type:'corsa',people:i%2?['Persona A']:['Persona B'],values:{f_km:Math.round(km*10)/10,f_min:Math.round(km*6),f_fat:k==='night'?4+(rnd()>.5?1:0):2+Math.floor(rnd()*3),f_co:rnd()>.4,f_pe:['Lungofiume','Collina','Parco'][i%3],f_se:rnd()>.5?['Leggero','Caldo']:['Crampi'],f_no:'x'}});}
 if(i%9===0)entries.push({id:'i'+n++,day,time:'20:30',type:'incontro',people:[i%2?'Persona A':'Persona B'],values:{}});
 if(i%7===0)entries.push({id:'p'+n++,day,type:'peso',values:{f_kg:78-i*0.02}});
 if(i%20===0)entries.push({id:'z'+n++,day,type:'tipo-futuro',people:[],values:{}});
}
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const errors=[];const calls=[];
async function run(width,height,name,theme){
 const page=await (await browser.newContext({viewport:{width,height},deviceScaleFactor:1,colorScheme:theme||'dark'})).newPage();
 page.on('pageerror',e=>{if(!/Invalid time value/.test(e.message))errors.push(width+': '+e.message)});
 await page.route('**/*',async r=>{const q=r.request();
  if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});
  const u=new URL(q.url());if(!u.pathname.startsWith('/api/'))return r.fulfill({status:503,body:'x'});
  const m=u.pathname.slice(5),args=q.postData()?JSON.parse(q.postData()):[];calls.push(m);
  if(m==='getSettings')return r.fulfill({json:{doc:args[0]==='private-log'?{entries}:types,modified:1}});
  if(m==='getLifeData')return r.fulfill({json:{shifts:shifts.filter(s=>s.day.startsWith(args[0]))}});
  if(m==='getFinanceData')return r.fulfill({json:{transactions:shifts.filter(s=>s.day.startsWith(String(args[0])+'-'+String(args[1]).padStart(2,'0'))).map(s=>({date:s.day,amount:-(s.kind==='rest'?26:12),type:'Spesa'}))}});
  if(m==='listFoodDiaryDays')return r.fulfill({json:{entries:shifts.slice(0,60).map(s=>({at:s.day+'T12:00:00Z',kcal:s.kind==='night'?2400:2100}))}});
  if(m==='listHealthDays'){if(process.env.NOHEALTH)return r.fulfill({status:500,body:'{"error":"Metodo non disponibile"}',contentType:'application/json'});calls.push('health:'+args.join('..'));
   const days=[];for(let i=0;i<400;i++){const d=addDays(today,-i),k=kinds[i%4];
    days.push({day:d,type:'HKQuantityTypeIdentifierStepCount',unit:'count',sum:k==='rest'?12000:6500,count:1});
    if(i%2===0||k==='rest')days.push({day:d,type:'HKWorkoutTypeIdentifier',unit:'min',sum:k==='rest'?70:40,count:1});
    days.push({day:d,type:'HKQuantityTypeIdentifierDietaryEnergyConsumed',unit:'kcal',sum:2000,count:3});}
   return r.fulfill({json:{version:1,days:days.filter(x=>x.day>=args[0]&&x.day<=args[1])}});}
  if(m==='getFinanceOverview')return r.fulfill({json:{accounts:[],transactions:[],budget:{},monthly:[],categories:[]}});
  return r.fulfill({json:true});});
 await page.goto('http://lifeos.local');await page.waitForTimeout(300);
 await page.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-12-05',shifts:[],events:[],tasks:[],categories:[]};setView('stats');});
 await page.waitForSelector('.s1-main',{timeout:8000});await page.waitForTimeout(1200);
 return page;
}
const shot=async(p,f)=>{if(shots)await p.screenshot({path:`${shots}/${f}.png`,fullPage:true})};
let p=await run(390,844);
let t=await p.locator('#stats').innerText();
assert(t.includes('Passi')&&t.includes('Allenamenti'),'tessere nuove in panoramica: '+t.slice(0,400));
assert(/Passi: .* al giorno nei giorni di/.test(t),'frase In breve sui passi: '+t.slice(0,500));
assert(/Allenamenti: \d+% dei giorni di/.test(t),'frase In breve sugli allenamenti');
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'overflow telefono panoramica');
assert((await p.locator('.s1-src').allInnerTexts()).some(x=>x.includes('Passi'))&&(await p.locator('.s1-src').allInnerTexts()).some(x=>x.includes('Allenamenti')),'righe in Dalla tua giornata');
await shot(p,'telefono-panoramica');
await p.click('.s1-tile[data-st-type="__steps"]');await p.waitForSelector('.s1-cards');
t=await p.locator('#stats').innerText();
for(const w of ['Media al giorno','Giorni sopra 10.000','Giorno migliore','Totale','Per turno'])assert(t.includes(w),'Passi: manca '+w);
assert.equal(await p.locator('.s1-dh h2').innerText(),'Passi');
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'overflow telefono Passi');
await shot(p,'telefono-passi');
await p.click('.s1-back');await p.waitForTimeout(150);
await p.click('.s1-tile[data-st-type="__train"]');await p.waitForSelector('.s1-cards');
t=await p.locator('#stats').innerText();
for(const w of ['Giorni allenati','A settimana','Tempo totale','Per allenamento','Minuti per','per turno'])assert(t.includes(w),'Allenamenti: manca '+w);
for(const w of ['Corsa','Forza','Camminata','Per tipo'])assert(!t.includes(w)||w==='Corsa','il tipo di allenamento non va mostrato: '+w);
assert(!t.includes('Per tipo'),'niente scheda per tipo');
await shot(p,'telefono-allenamenti');
p=await run(1440,900);
assert((await p.locator('.s1-ri').allInnerTexts()).some(x=>x.includes('Passi')),'voce Passi nel menu a sinistra');
await p.click('.s1-ri[data-st-type="__train"]');await p.waitForSelector('.s1-cards');
assert.equal(await p.locator('.s1-dh h2').innerText(),'Allenamenti');await shot(p,'desktop-allenamenti');
await p.click('.s1-ri[data-st-type="__steps"]');await p.waitForSelector('.s1-cards');await shot(p,'desktop-passi');
await p.click('[data-st-type="__all"]');await p.waitForTimeout(100);await shot(p,'desktop-panoramica');
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'overflow desktop');
p=await run(1280,800,'x','light');await shot(p,'desktop-chiaro-1280');
// senza il metodo sul server: niente tessere, niente errori
process.env.NOHEALTH='1';
p=await run(1440,900);
t=await p.locator('#stats').innerText();
assert(!t.includes('Allenamenti')&&!t.includes('Passi'),'senza listHealthDays le tessere spariscono');
assert.deepEqual(errors,[]);
console.log('stats-health108 ok',[...new Set(calls)].join(','));await browser.close();
