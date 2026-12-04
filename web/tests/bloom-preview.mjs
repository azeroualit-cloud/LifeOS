/* Collaudo anteprime Bloom (sito): HTML=<app.html> CHROMIUM_PATH=/usr/bin/google-chrome node tests/bloom-preview.mjs */
import {chromium} from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');
const now=Math.floor(Date.now()/1000);
const it=(id,o)=>({id,kind:o.url?'link':'note',title:'',url:'',body:'',notes:'',tags:[],place:'',archived:false,trashedAt:null,modifiedAt:now-86400*Number(id),files:[],...o});
const items=[it('1',{url:'https://a.example.com/x'}),it('2',{url:'https://b.example.com/y',title:'Mio titolo',body:'Mio testo'}),
 it('3',{url:'https://c.example.com/z'}),it('4',{title:'Solo un titolo.'}),it('5',{title:'Titolo uguale',body:'Titolo uguale'}),it('6',{title:'Con testo',body:'Altro testo'})];
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const pv={'https://a.example.com/x':{ok:true,title:'Titolo <img src=x onerror=window.__x=1> dal server',description:'Descrizione dal server',site:'Sito A',image:png},
 'https://b.example.com/y':{ok:true,title:'Titolo server B',description:'Descr B',site:'Sito B',image:''}};
const calls=[];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const page=await (await browser.newContext({viewport:{width:1280,height:900}})).newPage();
const errors=[];page.on('pageerror',e=>{if(!/Invalid time value/.test(e.message))errors.push(e.message)});
await page.route('**/*',async r=>{const q=r.request();
 if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});
 const u=new URL(q.url());if(!u.pathname.startsWith('/api/'))return r.fulfill({status:503,body:'x'});
 const m=u.pathname.slice(5),args=q.postData()?JSON.parse(q.postData()):[];
 if(m==='getBloom')return r.fulfill({json:{collections:[],items}});
 if(m==='getBloomItem')return r.fulfill({json:items.find(x=>x.id===args[0])});
 if(m==='getLinkPreview'){calls.push(args[0]);await new Promise(s=>setTimeout(s,args[0].includes('a.')?500:50));
  if(args[0].includes('c.'))return r.fulfill({status:400,json:{error:'x'}});return r.fulfill({json:pv[args[0]]||{ok:false}});}
 return r.fulfill({json:true});});
await page.goto('http://lifeos.local');await page.waitForTimeout(300);
await page.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-12-05',shifts:[],events:[],tasks:[],categories:[]};setView('bloom');});
await page.waitForSelector('.b100-card');
// la ricerca non perde il cursore mentre arrivano le anteprime (A risponde dopo 500 ms)
await page.focus('[data-nb-q="bloom"]');await page.keyboard.type('x');
await page.waitForTimeout(900);
assert.equal(await page.evaluate(()=>document.activeElement?.dataset?.nbQ),'bloom','la ricerca deve restare a fuoco');
await page.fill('[data-nb-q="bloom"]','');await page.waitForTimeout(200);
const card=id=>page.locator(`.b100-card[data-nb-item="${id}"]`);
// 1: nessun titolo né testo: titolo e descrizione dal server, miniatura, nome sito
let t=await card('1').innerText();assert(t.includes('<img src=x onerror=window.__x=1> dal server')&&t.includes('Descrizione dal server')&&t.includes('Sito A'),t);
assert.equal(await card('1').locator('img.lp-thumb').count(),1);
// 2: titolo e testo dell'utente vincono; senza immagine niente miniatura
t=await card('2').innerText();assert(t.includes('Mio titolo')&&t.includes('Mio testo')&&!t.includes('Descr B'),t);
assert.equal(await card('2').locator('img').count(),0);
// 3: errore del server: la scheda resta com'era (host)
t=await card('3').innerText();assert(t.includes('c.example.com'),t);
// citazioni: solo titolo, oppure titolo = testo; non se c'è altro testo
assert.equal(await card('4').locator('q').count(),1);assert.equal(await card('5').locator('q').count(),1);assert.equal(await card('6').locator('q').count(),0);
// ogni link chiesto una sola volta
assert.deepEqual([...calls].sort(),['https://a.example.com/x','https://b.example.com/y','https://c.example.com/z']);
// dialogo: blocco anteprima
await card('1').click();await page.waitForSelector('.lp-slot');
t=await page.locator('.lp-slot').innerText();assert(t.includes('dal server'),t);
assert.equal(await page.locator('.lp-slot img.lp-hero').count(),1);
// XSS: i testi del server arrivano escapati
assert.equal(await page.evaluate(()=>window.__x),undefined);
assert.deepEqual(errors,[]);
console.log('bloom-preview ok');await browser.close();
