/* Collaudo Statistiche 100 (dati finti): HTML=<app.html> CHROMIUM_PATH=/usr/bin/google-chrome SHOTS=<cartella> node tests/stats100.mjs */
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
  if(m==='getFinanceOverview')return r.fulfill({json:{accounts:[],transactions:[],budget:{},monthly:[],categories:[]}});
  return r.fulfill({json:true});});
 await page.goto('http://lifeos.local');await page.waitForTimeout(300);
 await page.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-12-05',shifts:[],events:[],tasks:[],categories:[]};setView('stats');});
 await page.waitForSelector('.s1-main',{timeout:8000});await page.waitForTimeout(1200);
 return page;
}
const shot=async(p,f)=>{if(shots)await p.screenshot({path:`${shots}/${f}.png`,fullPage:true})};
// telefono: panoramica con privato bloccato
let p=await run(390,844);
let t=await p.locator('#stats').innerText();
assert(t.includes('Corsa')&&t.includes('Peso')&&t.includes('tipo-futuro'),'tipi generici in panoramica: '+t.slice(0,300));
assert.equal(await p.locator('.s1-lock').count(),0,'nessuna scheda "Tocca per mostrare" (6/12: privati sempre visibili sul sito)');
assert((await p.locator('.s1-tile').allInnerTexts()).some(x=>x.includes('Incontro')),'Incontro visibile');
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'niente overflow orizzontale (telefono)');
await shot(p,'telefono-panoramica');
await p.click('.s1-tile[data-st-type="corsa"]');await p.waitForSelector('.s1-cards');
t=await p.locator('#stats').innerText();
for(const w of ['Distanza','Durata','Fatica','Con compagnia','Percorso','Sensazioni','Persone','Metti a confronto','Ultime'])assert(t.includes(w),'manca '+w);
assert(!t.includes('Appunti'),'il testo non ha scheda');
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'overflow telefono dettaglio');
await shot(p,'telefono-dettaglio');
// somma/media e confronto
await p.click('[data-st-agg="avg"][data-st-f="f_km"]');assert((await p.locator('[data-st-agg="avg"][data-st-f="f_km"]').getAttribute('aria-pressed'))==='true');
await p.selectOption('[data-st-cmp="m"]','f_fat');await p.selectOption('[data-st-cmp="g"]','sett');
assert((await p.locator('.s1-full .s1-hrow').count())>=5,'confronto per giorno');
await p.selectOption('[data-st-cmp="g"]','pers');assert.equal(await p.locator('.s1-full .s1-hrow').count(),2,'confronto per persona');
// periodo personalizzato
await p.fill('[data-st-from]','2026-11-01');await p.evaluate(()=>document.querySelector('[data-st-from]').dispatchEvent(new Event('change',{bubbles:true})));
await p.waitForTimeout(500);assert.equal(await p.locator('[data-st-preset][aria-pressed="true"]').count(),0,'periodo personalizzato senza scatto attivo');
// privati
await p.click('[data-st-type=""]');await p.waitForTimeout(200);
assert((await p.locator('.s1-tile').allInnerTexts()).some(x=>x.includes('Incontro')),'Incontro visibile dopo Mostra');
await p.click('.s1-tile[data-st-type="incontro"]');await p.waitForSelector('.s1-cards');
t=await p.locator('#stats').innerText();assert(t.includes('Persone')&&t.includes('Giorno della settimana'),'tipo senza campi: '+t.slice(0,200));
await shot(p,'telefono-incontro');
// desktop
p=await run(1440,900);
assert.equal(await p.locator('.s1-rail').isVisible(),true);assert.equal(await p.locator('.s1-dh h2').innerText(),'Corsa','dettaglio predefinito sul tipo più usato');
await shot(p,'desktop-corsa');
await p.click('[data-st-type="__all"]');await p.waitForTimeout(100);await shot(p,'desktop-panoramica');
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'overflow desktop');
p=await run(1920,1080);await shot(p,'desktop-1920');
p=await run(1280,800,'x','light');await shot(p,'desktop-chiaro-1280');
assert.deepEqual(errors,[]);
console.log('stats100 ok',[...new Set(calls)].join(','));await browser.close();
