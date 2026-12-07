// + per pagina e sidebar retratta (FAB-SIDE-101). Lancio: node web/tests/fab-sidebar.mjs (playwright, Chromium).
import {chromium} from 'playwright';import fs from 'node:fs';import assert from 'node:assert/strict';
const html=fs.readFileSync(new URL('../app.html',import.meta.url),'utf8');
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const page=await (await b.newContext({viewport:{width:1280,height:800}})).newPage();
await page.route('**/*',r=>{const q=r.request();if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});
 const u=new URL(q.url());if(!u.pathname.startsWith('/api/'))return r.fulfill({status:503,body:'x'});
 const m=u.pathname.slice(5);return r.fulfill({json:m==='getBloom'?{collections:[],items:[],tags:[]}:m==='listFoods'?{foods:[]}:true});});
await page.goto('http://localhost:8123/');await page.waitForTimeout(400);
await page.evaluate(()=>{life.data={today:'2026-12-05',shifts:[],events:[],tasks:[],categories:[{key:'action',label:'Attività'}],routines:[],activityEvents:[],upcomingEvents:[]};life.category='action';life.month='2026-12';life.selected='2026-12-05'});
const exp={today:null,tasks:'Aggiungi attività',calendar:'Aggiungi evento',overview:'Nuovo movimento',nutrition:'Aggiungi alimento',bloom:'Aggiungi a Bloom',alerts:null,stats:null,admin:null,guide:null};
for(const [v,l] of Object.entries(exp)){await page.evaluate(v=>{try{setView(v)}catch(e){}},v);
 const got=await page.evaluate(()=>document.querySelector('#page-fab button')?.getAttribute('aria-label')??null);assert.equal(got,l,v);}
await page.evaluate(()=>setView('nutrition'));await page.click('#page-fab button');
assert.equal(await page.evaluate(()=>n98.pop===true&&!!document.querySelector('#nutrition .n98-pop [data-n98-q]')),true);
await page.evaluate(()=>setView('bloom'));await page.click('#page-fab button');
assert.ok(await page.$('#nb-dialog'));
await page.reload();await page.waitForTimeout(350);
const w=()=>page.evaluate(()=>document.querySelector('.sidebar').getBoundingClientRect().width);
assert.equal(await w(),64);await page.click('#sb-toggle');await page.waitForTimeout(350);assert.equal(await w(),224);
await page.reload();await page.waitForTimeout(350);assert.equal(await w(),224);
await b.close();console.log('fab-sidebar ok');
