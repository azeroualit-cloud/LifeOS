/* Collaudo EXPORT-FIN-104 (dati finti): HTML=<app.html> SHOTS=<cartella> node tests/finexport104.mjs
   tasto «Esporta dati» in Finanza e in Admin: JSON con le tabelle finanziarie (senza Nutrizione/Bloom) + CSV movimenti. */
import {chromium} from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');
const shots=process.env.SHOTS||'';if(shots)fs.mkdirSync(shots,{recursive:true});
const T={movements:[{id:1,actual_date:'2026-12-01',description:'Spesa; "Coop"',amount:-12.5,account:'Conto',category:'Alimentari'},{id:2,actual_date:'2026-12-02',description:'Stipendio',amount:1800,account:'Conto',category:'Stipendio'}],
 financial_categories:[{id:1,name:'Cibo'}],web_settings:[{key:'plans',value:'{}'}],foods:[{id:1,name:'Avena'}],web_food_diary:[{id:1}],bloom_items:[{id:1}],os_events:[{id:1}]};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
const errors=[];
const ctx=await browser.newContext({viewport:{width:1440,height:900},colorScheme:'dark',acceptDownloads:true});
const page=await ctx.newPage();
page.on('pageerror',e=>{if(!/Invalid time value/.test(e.message))errors.push(e.message)});
await page.route('**/*',async r=>{const q=r.request();
 if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});
 const u=new URL(q.url());if(!u.pathname.startsWith('/api/'))return r.fulfill({status:503,body:'x'});
 const m=u.pathname.slice(5),args=q.postData()?JSON.parse(q.postData()):[];
 if(m==='getAdminStatus')return r.fulfill({json:{tables:Object.entries(T).map(([name,v])=>({name,rows:v.length})),bytes:1000,lastMovement:'2026-12-02',limits:{storageBytes:5e8,dailyWrites:1,dailyReads:1},auth:'Password',time:new Date().toISOString()}});
 if(m==='getAdminExport'){const rows=T[args[0]]||[];return r.fulfill({json:{table:args[0],offset:args[1],rows,done:true}});}
 if(m==='getSettings')return r.fulfill({json:{doc:{},modified:1}});
 return r.fulfill({json:true});});
await page.goto('http://localhost:8123');await page.waitForTimeout(400);
await page.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-12-13',shifts:[],events:[],tasks:[],categories:[]};setView('overview');});
await page.waitForTimeout(600);
assert.equal(await page.locator('#fin-export-btn').count(),1,'tasto in Finanza');
if(shots)await page.screenshot({path:shots+'/finanza.png'});
const downloads=[];page.on('download',d=>downloads.push(d));
await page.locator('#fin-export-btn').click();await page.waitForTimeout(1500);
assert.equal(downloads.length,2,'due file');
const names=downloads.map(d=>d.suggestedFilename());
const jf=downloads[names.findIndex(n=>n.endsWith('.json'))],cf=downloads[names.findIndex(n=>n.endsWith('.csv'))];
const j=JSON.parse(fs.readFileSync(await jf.path(),'utf8'));
assert.deepEqual(Object.keys(j.tables).sort(),['financial_categories','movements','web_settings']);
const csv=fs.readFileSync(await cf.path(),'utf8');assert.match(csv,/-12,5/);assert.match(csv,/"Spesa; ""Coop"""/);assert.equal(csv.trim().split(/\r?\n/).length,3);
// niente tasto fuori da Finanza
await page.evaluate(()=>setView('calendar'));await page.waitForTimeout(500);
assert.equal(await page.locator('#fin-export-btn').count(),0,'non in Calendario');
// Admin
await page.evaluate(()=>setView('admin'));await page.waitForSelector('[data-adm="finance"]');
if(shots)await page.screenshot({path:shots+'/admin.png'});
await page.locator('[data-adm="finance"]').click();await page.waitForTimeout(1500);
assert.equal(downloads.length,4,'Admin: altri due file');
assert.deepEqual(errors,[]);
console.log('OK finexport104');await browser.close();
