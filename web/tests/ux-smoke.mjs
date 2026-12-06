/* Prova rapida UX-100: ricerca Bloom filtra, tutte le viste si aprono senza errori nuovi */
import {chromium} from 'playwright';import fs from 'node:fs';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');
const items=Array.from({length:50},(_,i)=>({id:'b'+i,kind:'note',title:(i%2?'viaggio ':'ricetta ')+i,body:'x',tags:[],files:[],modifiedAt:1760000000+i}));
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const p=await (await b.newContext({viewport:{width:1280,height:900}})).newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.route('**/*',async r=>{const q=r.request();if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});const m=new URL(q.url()).pathname.slice(5);if(m==='getBloom')return r.fulfill({json:{collections:[],items}});return r.fulfill({json:true})});
await p.goto('http://lifeos.local');await p.waitForTimeout(300);
await p.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-10-17',shifts:[],events:[],tasks:[],categories:[]};});
for(const v of ['today','tasks','calendar','overview','movements','budget','analysis','extras','admin','alerts','guide','stats','nutrition','bloom']){await p.evaluate(v=>setView(v),v);await p.waitForTimeout(250);}
await p.waitForSelector('[data-nb-q=bloom]');
await p.click('[data-nb-q=bloom]');await p.keyboard.type('viaggio',{delay:10});await p.waitForTimeout(300);
const n=await p.locator('[data-nb-item]').count();const foc=await p.evaluate(()=>document.activeElement?.dataset?.nbQ);
console.log('risultati per "viaggio":',n,'(atteso 25) fuoco mantenuto:',foc);
console.log('errori:',[...new Set(errs)].filter(e=>!/Invalid time value|find/.test(e)));
await p.screenshot({path:(process.env.OUT||'/tmp')+'/bloom.png'});
await b.close();
