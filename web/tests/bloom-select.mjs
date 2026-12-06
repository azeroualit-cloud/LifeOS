/* Selezione multipla Bloom: node tests/bloom-select.mjs */
import {chromium} from 'playwright';import fs from 'node:fs';import assert from 'node:assert';
const html=fs.readFileSync(new URL('../app.html',import.meta.url),'utf8');
const items=Array.from({length:8},(_,i)=>({id:'b'+i,kind:'note',title:'Nota '+i,body:'testo',tags:['c0'],files:[],url:'',modifiedAt:1760000000+i*86400}));
const calls=[];
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const p=await (await b.newContext({viewport:{width:1280,height:900},colorScheme:'dark'})).newPage();
const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
await p.route('**/*',async r=>{const q=r.request();if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});const m=new URL(q.url()).pathname.slice(5);const a=q.postData()?JSON.parse(q.postData()):[];
 if(m==='getBloom')return r.fulfill({json:{collections:[{id:'c0',name:'Viaggi'},{id:'c1',name:'Cucina'}],items:items.map(i=>({...i}))}});
 if(m==='getBloomItem')return r.fulfill({json:items.find(i=>i.id===a[0])});
 if(['saveBloomItem','trashBloomItem'].includes(m)){calls.push([m,a]);return r.fulfill({json:{ok:true}})}
 return r.fulfill({json:true})});
await p.goto('http://lifeos.local');await p.waitForTimeout(300);
await p.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-10-17',shifts:[],events:[],tasks:[],categories:[],routines:[]};setView('bloom')});await p.waitForTimeout(900);
await p.click('[data-ux-select]');
const cards=p.locator('#bloom .b100-card');
await cards.nth(0).click();await cards.nth(1).click();await cards.nth(4).click({modifiers:['Shift']});
let n=await p.locator('#bloom .b100-card.ux-sel').count();assert.equal(n,5,'shift range: '+n);
assert.equal(await p.locator('.modal-wrap:not(.hidden)').count(),0,'nessun dialog aperto');
await p.screenshot({path:'/tmp/sel.png'});await p.click('[data-ux-act=archive]');await p.waitForTimeout(700);
assert.equal(calls.filter(c=>c[0]==='saveBloomItem'&&c[1][0].archived===true).length,5);
await p.click('[data-ux-select]');await cards.nth(2).click();await p.click('[data-ux-act=trash]');await p.waitForTimeout(500);
assert.equal(calls.filter(c=>c[0]==='trashBloomItem').length,1);
await p.click('[data-ux-select]');await cards.nth(0).click({modifiers:['Control']});assert.ok(await p.locator('.ux-selbar').count()===1);await p.keyboard.press('Escape');assert.equal(await p.locator('.ux-selbar').count(),0);
console.log('bloom-select ok',errs);await b.close();
