/* Collaudo Statistiche 109, Peso (tendenza depurata) (dati finti): HTML=<app.html> CHROMIUM_PATH=/usr/bin/google-chrome SHOTS=<cartella> node tests/stats100.mjs */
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
    if(i%2===0)days.push({day:d,type:'HKQuantityTypeIdentifierBodyMass',unit:'kg',sum:(84-i*0.03+Math.sin(i)*0.8+(i===30?3:0))*(i%6===0?2:1),count:i%6===0?2:1});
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
const trendOf=(w)=>{const ds=Object.keys(w).sort();let v=0,prev=null;return ds.map(d=>{v=prev?v+(w[d]-v)*(1-Math.pow(0.9,Math.max(1,Math.round((Date.parse(d+'T12:00:00Z')-Date.parse(prev+'T12:00:00Z'))/864e5)))):w[d];prev=d;return v})};
let p=await run(390,844);
let t=await p.locator('#stats').innerText();
assert(t.includes('Peso')&&t.includes('tendenza'),'tessera Peso in panoramica: '+t.slice(0,500));
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'overflow telefono panoramica');
await shot(p,'telefono-panoramica');
await p.click('.s1-tile[data-st-type="__weight"]');await p.waitForSelector('.s1-wchart');
t=await p.locator('#stats').innerText();
for(const w of ['Tendenza','Nel periodo','Ultima pesata','Pesate','Pesate e tendenza'])assert(t.includes(w),'Peso: manca '+w);
assert.equal(await p.locator('.s1-dh h2').innerText(),'Peso');
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'overflow telefono Peso');
// la formula del sito = quella dell'app: stessi numeri su dati noti
const got=await p.evaluate(()=>{const w={'2026-01-01':80,'2026-01-02':85,'2026-01-17':80};return stTrendWeight(w).map(x=>x.v)});
const exp=trendOf({'2026-01-01':80,'2026-01-02':85,'2026-01-17':80});
got.forEach((v,i)=>assert(Math.abs(v-exp[i])<1e-9,'formula tendenza'));
assert(Math.abs(got[1]-80.5)<1e-9,'una pesata alta sposta di un decimo: '+got[1]);
assert(Math.abs(got[2]-(80.5+(80-80.5)*(1-Math.pow(0.9,15))))<1e-9,'dopo 15 giorni di pausa conta 1-0,9^15');
await shot(p,'telefono-peso');
p=await run(1440,900);
assert((await p.locator('.s1-ri').allInnerTexts()).some(x=>x.includes('Peso')),'voce Peso nel menu a sinistra');
await p.click('.s1-ri[data-st-type="__weight"]');await p.waitForSelector('.s1-wchart');await shot(p,'desktop-peso');
await p.click('[data-st-type="__all"]');await p.waitForTimeout(100);await shot(p,'desktop-panoramica');
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'overflow desktop');
assert.deepEqual(errors,[]);
console.log('stats-peso109 ok');await browser.close();
