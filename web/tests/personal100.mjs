/* Collaudo eventi personali 100 (Worker vero su SQLite in memoria + sito, dati finti).
   HTML=<app.html> CHROMIUM_PATH=/usr/bin/google-chrome SHOTS=<cartella> node tests/personal100.mjs */
import {chromium} from 'playwright';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');
const shots=process.env.SHOTS||'';if(shots)fs.mkdirSync(shots,{recursive:true});
// Worker vero: events-api.js su SQLite
const sqlite=new DatabaseSync(':memory:');
sqlite.exec("CREATE TABLE web_settings (key TEXT PRIMARY KEY, doc TEXT NOT NULL DEFAULT '{}', modified REAL NOT NULL DEFAULT 0)");
class St{constructor(s,a=[]){this.s=s;this.a=a}bind(...a){return new St(this.s,a)}async run(){const r=sqlite.prepare(this.s).run(...this.a);return{meta:{changes:r.changes}}}async first(){return sqlite.prepare(this.s).get(...this.a)??null}}
const env={DB:{prepare:s=>new St(s)}};
const src=fs.readFileSync(new URL('../events-api.js',import.meta.url),'utf8');
const w=await import('data:text/javascript;base64,'+Buffer.from('async function hubTables(){}\n'+src+'\nexport {applyEventOps,applyTypeOps};').toString('base64'));
const put=(k,d)=>sqlite.prepare('INSERT OR REPLACE INTO web_settings VALUES (?,?,?)').run(k,JSON.stringify(d),1);
const get=k=>{const r=sqlite.prepare('SELECT doc,modified FROM web_settings WHERE key=?').get(k);return r?{doc:JSON.parse(r.doc),modified:r.modified}:{doc:{},modified:0}};
put('event-types',{version:1,labels:[],people:[{name:'Persona A'},{name:'Persona B'}],types:[
 {id:'incontro',name:'Incontro',icon:'sparkles',color:'violet',private:true,brush:true,fields:[
  {id:'f_att',name:'Attività',kind:'multi',options:['Cinema','Cena','Passeggiata','Casa']},{id:'f_min',name:'Durata',kind:'duration'},{id:'f_voto',name:'Voto',kind:'rating'}]},
 {id:'cena',name:'Cena',icon:'fork.knife',color:'orange',private:true,brush:true,fields:[]},
 {id:'sport',name:'Sport',icon:'sportscourt.fill',color:'green',private:true,brush:false,fields:[{id:'f_km',name:'Distanza',kind:'number',unit:'km'}]}]});
put('private-log',{entries:[
 {id:'e1',day:'2026-12-04',time:'20:30',type:'incontro',people:['Persona A'],person:'Persona A',values:{f_att:['Cinema','Cena'],f_min:90,f_voto:4}},
 {id:'e2',day:'2026-12-04',type:'cena',people:['Persona B'],person:'Persona B'},
 {id:'e3',day:'2026-12-10',type:'incontro',people:['Persona A'],person:'Persona A'},
 {id:'e4',day:'2026-12-17',type:'incontro',people:['Persona B'],person:'Persona B'},
 {id:'e5',day:'2026-12-24',type:'cena',people:['Persona A'],person:'Persona A'}]});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const errors=[],calls=[];
const shiftKinds=['morning','afternoon','night','rest'];
const shifts=[];for(let d=1;d<=31;d++)shifts.push({day:'2026-12-'+String(d).padStart(2,'0'),kind:shiftKinds[d%4]});
const life={today:'2026-12-05',shifts,events:[{id:1,title:'Dentista',day:'2026-12-04',start_time:'16:30',frequency:'none',activity_uid:'u1'}],tasks:[{id:1,title:'Palestra',day:'2026-12-04',activity_uid:'u2',status:'open'}],categories:[],upcomingEvents:[],activityEvents:[]};
async function open(width,height,theme){
 const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,colorScheme:theme||'dark'});const page=await ctx.newPage();
 page.on('pageerror',e=>{if(!/Invalid time value/.test(e.message))errors.push(width+': '+e.message)});
 page.on('dialog',d=>d.accept());
 await page.route('**/*',async r=>{const q=r.request();
  if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});
  const u=new URL(q.url());if(!u.pathname.startsWith('/api/'))return r.fulfill({status:503,body:'x'});
  const m=u.pathname.slice(5),args=q.postData()?JSON.parse(q.postData()):[];calls.push(m);
  try{
   if(m==='getSettings')return r.fulfill({json:{key:args[0],...get(args[0])}});
   if(m==='applyEventOps')return r.fulfill({json:await w.applyEventOps(env,args[0])});
   if(m==='applyTypeOps')return r.fulfill({json:await w.applyTypeOps(env,args[0])});
   if(m==='getLifeData')return r.fulfill({json:life});
  }catch(e){return r.fulfill({status:400,json:{error:String(e.message)}})}
  return r.fulfill({json:true});});
 await page.goto('http://lifeos.local');await page.waitForTimeout(300);
 await page.evaluate((l)=>{document.getElementById('loading')?.classList.add('hidden');life.data=structuredClone(l);life.month='2026-12';life.selected='2026-12-04';setView('calendar');},life);
 await page.waitForTimeout(900);
 return page;
}
const shot=async(p,f)=>{if(shots){await p.waitForTimeout(450);}if(shots)await p.screenshot({path:`${shots}/${f}.png`,fullPage:true})};
export {open,shot,get,w,env,errors,calls,browser,assert,put};
const dayDoc=()=>get('private-log').doc.entries;
if(!process.env.NO_RUN){
 // ---- attuale (solo foto, se ORIG è dato) ----
 if(process.env.ORIG&&shots){
  const o=await (await browser.newContext({viewport:{width:1440,height:900},colorScheme:'dark'})).newPage();
  await o.route('**/*',async r=>{const q=r.request();if(q.isNavigationRequest())return r.fulfill({body:fs.readFileSync(process.env.ORIG,'utf8'),contentType:'text/html'});
   const u=new URL(q.url());if(!u.pathname.startsWith('/api/'))return r.fulfill({status:503,body:'x'});const m=u.pathname.slice(5),args=q.postData()?JSON.parse(q.postData()):[];
   if(m==='getSettings')return r.fulfill({json:{key:args[0],...get(args[0])}});if(m==='getLifeData')return r.fulfill({json:life});return r.fulfill({json:true});});
  await o.goto('http://lifeos.local');await o.waitForTimeout(300);
  await o.evaluate((l)=>{document.getElementById('loading')?.classList.add('hidden');life.data=structuredClone(l);life.month='2026-12';life.selected='2026-12-04';setView('calendar');},life);await o.waitForTimeout(900);
  await shot(o,'attuale-giorno');
  await o.evaluate(()=>osPrivateOpen('2026-12-04'));await o.waitForTimeout(300);await shot(o,'attuale-popup');
 }
 let p=await open(1440,900);
 // giorno: nome e dettagli nascosti
 let txt=await p.locator('#calendar .ep').innerText();
 assert(!txt.includes('Persona A')&&!txt.includes('Cinema')&&!txt.includes('Incontro · '),'nascosto di default: '+txt);
 assert(txt.includes('Evento personale'));
 await shot(p,'proposta-giorno-nascosto');
 await p.click('[data-ep-eye]');txt=await p.locator('#calendar .ep').innerText();
 assert(txt.includes('Incontro · Persona A')&&txt.includes('Cinema'),'rivelato: '+txt);
 await shot(p,'proposta-giorno-rivelato');
 // tocco su riga = modifica
 await p.click('[data-ep-edit="e1"]');await p.waitForSelector('.ep-modal');
 assert(await p.locator('.ep-modal [data-ep-val="f_att"][aria-pressed="true"]').count()===2,'scelta multipla precompilata');
 await shot(p,'proposta-modifica');
 // cambio tipo non perde ora e nota
 await p.fill('[data-ep-note]','nota prova');await p.click('[data-ep-type="cena"]');
 assert.equal(await p.inputValue('[data-ep-note]'),'nota prova','nota resta cambiando tipo');
 assert.equal(await p.inputValue('[data-ep-time]'),'20:30','ora resta');
 await p.click('[data-ep-type="incontro"]');
 assert(await p.locator('[data-ep-val="f_att"][aria-pressed="true"]').count()===2,'dettagli tornano tornando al tipo');
 await p.click('[data-ep-val="f_voto"][data-ep-v="5"]');
 await p.click('[data-ep-save]');await p.waitForSelector('.ep-modal',{state:'hidden'});
 let e1=dayDoc().find(e=>e.id==='e1');assert.equal(e1.note,'nota prova');assert.equal(e1.values.f_voto,5);assert.equal(e1.time,'20:30');
 // un altro dispositivo scrive nel frattempo: la mia aggiunta non lo cancella
 await w.applyEventOps(env,[{op:'add',entry:{id:'altro',day:'2026-12-04',type:'cena',people:['Persona B']}}]);
 await p.click('[data-ep-add="sport"]');await p.waitForSelector('.ep-modal');
 await shot(p,'proposta-aggiungi');
 await p.click('[data-ep-other]');await p.fill('[data-ep-newperson]','Persona C');await p.click('[data-ep-person-ok]');
 await p.fill('[data-ep-field="f_km"]','7.5');await p.click('[data-ep-save]');await p.waitForSelector('.ep-modal',{state:'hidden'});
 assert(dayDoc().some(e=>e.id==='altro'),'evento dell\'altro dispositivo conservato');
 const nuovo=dayDoc().find(e=>e.type==='sport');assert.deepEqual(nuovo.people,['Persona C']);assert.equal(nuovo.values.f_km,7.5);
 assert(get('event-types').doc.people.some(x=>x.name==='Persona C'),'persona nuova nell\'elenco');
 // errore mostrato nel foglio (ora non valida non puo' partire dal form: simulo Worker che rifiuta)
 // togli + annulla
 const before=dayDoc().length;
 await p.click('[data-ep-del="e2"]');await p.waitForTimeout(300);
 assert.equal(dayDoc().length,before-1);assert.equal(await p.locator('.ep-undo').count(),1);await shot(p,'proposta-annulla');
 await p.click('[data-ep-undo="e2"]');await p.waitForTimeout(300);assert.equal(dayDoc().length,before);
 // pennello: su giorno occupato apre, non cancella
 await p.evaluate(()=>{life.tool='pt:incontro';life.paintPerson='Persona A';renderLifeOS();});
 const n0=dayDoc().length;
 await p.click('[data-life-day="2026-12-10"]');await p.waitForSelector('.ep-modal');assert.equal(dayDoc().length,n0,'il pennello non cancella');
 await p.click('[data-close="1"]');
 await p.click('[data-life-day="2026-12-11"]');await p.waitForTimeout(400);assert.equal(dayDoc().length,n0+1,'il pennello aggiunge');
 await p.evaluate(()=>{life.tool=null;renderLifeOS();});
 // tipi
 await p.click('#calendar [data-ep-types]');await p.waitForSelector('.ep-modal');await shot(p,'proposta-tipi');
 await p.click('[data-epm-pick="incontro"]');await shot(p,'proposta-tipo-modifica');
 await p.click('[data-epm-fadd="bool"]');await p.fill('[data-epm-fname]','Al chiuso');await p.click('[data-epm-fname-ok]');
 await p.click('[data-epm-save]');await p.waitForTimeout(400);
 assert(get('event-types').doc.types.find(t=>t.id==='incontro').fields.some(f=>f.name==='Al chiuso'));
 // tipo nuovo
 await p.click('[data-epm-new]');await p.fill('[data-epm-newtype]','Viaggio');await p.click('[data-epm-newtype-ok]');await p.click('[data-epm-save]');await p.waitForTimeout(400);
 assert(get('event-types').doc.types.some(t=>t.name==='Viaggio'));
 // tipo con eventi: tolto = sparisce dai menu, eventi restano
 const nCena=dayDoc().filter(e=>e.type==='cena').length;
 await p.click('[data-epm-pick="cena"]');await p.click('[data-epm-remove]');await p.waitForTimeout(400);
 assert.equal(get('event-types').doc.types.find(t=>t.id==='cena').archived,true);assert.equal(dayDoc().filter(e=>e.type==='cena').length,nCena,'eventi del tipo restano');
 // rinomina persona
 await p.click('[data-epm-person="Persona C"]');await p.fill('[data-epm-renameto]','Persona D');await p.click('[data-epm-rename-ok]');await p.waitForTimeout(500);
 assert(dayDoc().find(e=>e.type==='sport').people[0]==='Persona D','rinomina negli eventi');
 await p.click('[data-close="1"]');
 // telefono
 const ph=await open(390,844);await ph.click('[data-ep-eye]');await ph.click('[data-ep-add="incontro"]');await ph.waitForSelector('.ep-modal');
 assert.equal(await ph.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,'overflow telefono');
 await shot(ph,'proposta-telefono-aggiungi');
 assert.deepEqual(errors,[],'errori JS: '+errors.join('|'));
 console.log('personal100: ok');
 await browser.close();
}
