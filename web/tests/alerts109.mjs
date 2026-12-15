/* Collaudo Avvisi a lista unica (ALERTS-UNIFIED-2026-12-14), dati finti: CHROMIUM_PATH=/usr/bin/google-chrome SHOTS=<cartella> node tests/alerts109.mjs */
import {chromium} from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');
const shots=process.env.SHOTS||'';if(shots)fs.mkdirSync(shots,{recursive:true});
const v1={rules:[{id:'r1',name:'Benzina oltre 150 €',type:'categoryOver',enabled:true,time:'19:00',days:[1,2,3,4,5,6,7],params:{category:'Benzina',amount:150},delivery:'silent'},
 {id:'w',name:'Riepilogo',type:'weeklySummary',enabled:true,time:'20:00',days:[7]}],
 finance:{rhythmOn:true,rhythmThreshold:10,recurringOn:false,recurringPercent:25,recurringEuro:15,weeklyOn:true,weeklyHour:9,frequency:1},
 prayer:{enabled:false,before:10,prayers:{fajr:true,dhuhr:true,asr:true,maghrib:true,isha:true}},quiet:{from:'22:00',to:'07:00'},maxPerDay:6};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
const errors=[];
async function run(width,height,{doc=v1,week=true}={}){
 const saved=[];let cur={doc:structuredClone(doc),modified:1};
 const page=await (await browser.newContext({viewport:{width,height},deviceScaleFactor:1,colorScheme:'dark'})).newPage();
 page.on('pageerror',e=>{if(!/Invalid time value/.test(e.message))errors.push(width+': '+e.message)});
 if(week)await page.addInitScript(()=>{window.__weekly=0;window.loWeekly=()=>{window.__weekly++;};});
 await page.route('**/*',async r=>{const q=r.request();
  if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});
  const u=new URL(q.url());if(!u.pathname.startsWith('/api/'))return r.fulfill({status:503,body:'x'});
  const m=u.pathname.slice(5),args=q.postData()?JSON.parse(q.postData()):[];
  if(m==='getSettings')return r.fulfill({json:args[0]==='alerts'?cur:{doc:{},modified:0}});
  if(m==='saveSettings'){if(args[0]==='alerts'){cur={doc:args[1],modified:args[2]};saved.push(structuredClone(args[1]));}return r.fulfill({json:{saved:true,doc:args[1],modified:args[2]}});}
  if(m==='listAlertLog')return r.fulfill({json:{entries:[{title:'Turno di domani',body:'Domani: Mattina.',at:'2026-12-14T20:00:00Z'}]}});
  if(m==='listFoods')return r.fulfill({json:{foods:[]}});
  if(m==='getLifeData')return r.fulfill({json:{shifts:[],events:[],tasks:[],categories:[]}});
  return r.fulfill({json:true});});
 await page.goto('http://lifeos.local');await page.waitForTimeout(300);
 await page.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-12-15',shifts:[],events:[],tasks:[],categories:[]};setView('alerts');});
 await page.waitForSelector('.al9-row',{timeout:8000});await page.waitForTimeout(1600);
 return {page,saved,cur:()=>cur};
}
const shot=async(p,f)=>{if(shots)await p.screenshot({path:`${shots}/${f}.png`,fullPage:false})};
let {page:p,saved}=await run(1440,900);
// migrazione salvata, niente blocco fisso
assert(saved.some(d=>d.version===2),'il documento v2 viene salvato');
const v2=saved.find(d=>d.version===2);
assert.deepEqual(v2.rules.map(r=>r.id),['r1','fin-rhythm','fin-recurring','prayer','system']);
assert.equal(v2.weekly.enabled,true);
let t=await p.locator('#alerts').innerText();
assert(!t.includes('Avvisi della Finanza'),'il blocco fisso Finanza non c\'è più');
for(const w of ['Ritmo sopra la norma','Spese ricorrenti fuori norma','Orari della preghiera','Problemi del sito e dei dati','Benzina oltre 150 €','Riepilogo della settimana','Stato del sistema'])assert(t.includes(w),'manca '+w);
assert.equal(await p.locator('.al9-row').count(),5);
assert.equal(await p.evaluate(()=>window.__weekly),1,'il riepilogo si apre una volta');
await shot(p,'1-desktop-lista');
// filtro area
await p.click('[data-al9-area="fin"]');assert.equal(await p.locator('.al9-row').count(),3);
await p.click('[data-al9-area="all"]');
// nuovo avviso
await p.click('[data-al9-new]');await p.waitForSelector('.al9-dim.in');
await p.click('[data-al9-type="nutritionBelow"]');await p.waitForTimeout(250);
await p.fill('#al9-form [name=name]','Proteine alle 18');await p.fill('#al9-form [name=time]','18:00');
await p.locator('#al9-form [name=day][value="6"]').uncheck({force:true});await p.locator('#al9-form [name=day][value="7"]').uncheck({force:true});
assert.equal(await p.locator('[data-al9-pv-title]').innerText(),'Proteine alle 18','anteprima aggiornata');
await shot(p,'2-desktop-nuovo');
const n0=saved.length;await p.click('#al9-form [type=submit]');await p.waitForTimeout(400);
const last=saved[saved.length-1];assert(saved.length>n0);
const nr=last.rules.find(r=>r.name==='Proteine alle 18');
assert(nr&&nr.type==='nutritionBelow'&&nr.time==='18:00'&&nr.days.join()==='1,2,3,4,5'&&nr.params.nutrient==='protein','nuova regola salvata: '+JSON.stringify(nr));
// modifica Ritmo: soglia e frequenza
await p.click('[data-al9-edit="fin-rhythm"]');await p.waitForSelector('.al9-dim.in');
await p.fill('#al9-form [name=p_percent]','15');await p.selectOption('#al9-form [name=p_frequency]','2');
await p.waitForTimeout(250);await shot(p,'3-desktop-modifica');
await p.click('#al9-form [type=submit]');await p.waitForTimeout(400);
const rh=saved[saved.length-1].rules.find(r=>r.id==='fin-rhythm');assert.equal(rh.params.percent,15);assert.equal(rh.params.frequency,2);assert(!('time' in rh),'Ritmo scatta appena succede');
// preghiere
await p.click('[data-al9-edit="prayer"]');await p.waitForSelector('.al9-dim.in');
await p.locator('#al9-form [name=prayer][value="sunrise"]').check({force:true});await p.click('#al9-form [data-al9-form-toggle]');
await p.click('#al9-form [type=submit]');await p.waitForTimeout(400);
const pr=saved[saved.length-1].rules.find(r=>r.id==='prayer');assert.equal(pr.enabled,true);assert(pr.params.prayers.includes('sunrise'));
// spegni ed elimina
await p.click('[data-al9-toggle="r1"]');await p.waitForTimeout(300);
assert.equal(saved[saved.length-1].rules.find(r=>r.id==='r1').enabled,false);
p.on('dialog',d=>d.accept());
await p.click('[data-al9-edit="r1"]');await p.waitForSelector('.al9-dim.in');await p.click('[data-al9-delete]');await p.waitForTimeout(400);
assert(!saved[saved.length-1].rules.some(r=>r.id==='r1'),'eliminata');
// riepilogo spento
await p.click('[data-al9-weekly]');await p.waitForTimeout(300);assert.equal(saved[saved.length-1].weekly.enabled,false);
// telefono, stato con problema, riepilogo già visto
const bad={...v2,system:{checked:new Date().toISOString(),changedAt:'2026-12-15T01:07:00Z',bad:'health',checks:[{key:'server',label:'Sito e server',ok:true,detail:'risponde'},{key:'alerts',label:'Avvisi del server',ok:true,detail:'ok'},{key:'health',label:"Salute dall'iPhone",ok:false,detail:'3 giorni fa'}]}};
let r2=await run(390,844,{doc:bad});
t=await r2.page.locator('#alerts').innerText();
assert(t.includes("Salute dall'iPhone: 3 giorni fa"),'riquadro del problema');
assert.equal(await r2.page.evaluate(()=>document.querySelector('[data-view="alerts"].al9-has-issue')!==null),true,'pallino su Avvisi');
assert.equal(await r2.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'overflow telefono');
await shot(r2.page,'4-telefono-problema');
await r2.page.click('[data-al9-banner-off]');assert.equal(await r2.page.locator('.al9-banner').count(),0,'si nasconde');
await r2.page.reload();await r2.page.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-12-15',shifts:[],events:[],tasks:[],categories:[]};setView('alerts');});await r2.page.waitForSelector('.al9-row');await r2.page.waitForTimeout(1600);
assert.equal(await r2.page.locator('.al9-banner').count(),0,'stesso problema: non ricompare');
assert.equal(await r2.page.evaluate(()=>window.__weekly),0,'riepilogo già visto questa settimana: niente');
await r2.page.click('[data-al9-new]');await r2.page.waitForSelector('.al9-dim.in');await r2.page.waitForTimeout(250);await shot(r2.page,'5-telefono-nuovo');
assert.deepEqual(errors,[]);
await browser.close();console.log('ALERTS109_OK');
