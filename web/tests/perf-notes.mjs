/* Misure in ms (dati finti): HTML=<app.html> CHROMIUM_PATH=/usr/bin/google-chrome node tests/perf-notes.mjs */
import {chromium} from 'playwright';
import fs from 'node:fs';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');
const N=Number(process.env.N||600);
const words='viaggio ricetta idea libro film palestra lavoro casa regalo musica'.split(' ');
const items=Array.from({length:N},(_,i)=>({id:'b'+i,kind:i%5?'note':'link',title:`${words[i%10]} ${i} `+words[(i*7)%10],url:i%5?'':'https://example.com/'+i,body:'testo '.repeat(30),tags:['c'+(i%6)],files:[],modifiedAt:1760000000+i,createdAt:1760000000+i}));
const bloom={collections:Array.from({length:6},(_,i)=>({id:'c'+i,name:'Cat '+i})),items};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const page=await (await browser.newContext({viewport:{width:1280,height:900}})).newPage();
const calls=[];
await page.route('**/*',async r=>{const q=r.request();
 if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});
 const u=new URL(q.url());if(!u.pathname.startsWith('/api/'))return r.fulfill({status:503,body:'x'});
 const m=u.pathname.slice(5);calls.push(m);
 if(m==='getBloom')return r.fulfill({json:bloom});
 if(m==='getBloomItem')return r.fulfill({json:{...items[0],notes:''}});
 return r.fulfill({json:true});});
await page.goto('http://lifeos.local');await page.waitForTimeout(300);
await page.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-12-05',shifts:[],events:[],tasks:[],categories:[]};setView('bloom');});
await page.waitForSelector('[data-nb-q=bloom]');await page.waitForTimeout(800);
// 1) digitazione nella ricerca: tempo per tasto fino al frame successivo
const typing=await page.evaluate(async()=>{
 const out=[];const text='viaggio 12';
 for(const ch of text){
  const el=document.querySelector('[data-nb-q=bloom]');el.focus();
  const t0=performance.now();el.value+=ch;el.dispatchEvent(new Event('input',{bubbles:true}));
  const sync=performance.now()-t0;
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  out.push({ch,sync:+sync.toFixed(1),frame:+(performance.now()-t0).toFixed(1)});
 }return out;});
const avg=a=>(a.reduce((x,y)=>x+y,0)/a.length).toFixed(1);
console.log('N',N,'ricerca: script ms/tasto',avg(typing.map(t=>t.sync)),'max',Math.max(...typing.map(t=>t.sync)),'| fino al frame',avg(typing.map(t=>t.frame)),'max',Math.max(...typing.map(t=>t.frame)));
// 2) apertura nota e digitazione nel testo: chiamate di rete mentre scrivo
await page.evaluate(()=>{const q=document.querySelector('[data-nb-q=bloom]');q.value='';q.dispatchEvent(new Event('input',{bubbles:true}));});
await page.waitForTimeout(300);
const before=calls.length;
const open=await page.evaluate(async()=>{const t0=performance.now();await nbOpenItem('b0');await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return +(performance.now()-t0).toFixed(1)});
await page.waitForSelector('textarea[name=body]');
const ta=await page.evaluate(async()=>{const el=document.querySelector('textarea[name=body]');el.focus();const o=[];for(let i=0;i<40;i++){const t0=performance.now();el.value+='x';el.dispatchEvent(new Event('input',{bubbles:true}));o.push(performance.now()-t0);}return o});
await page.waitForTimeout(500);
console.log('apri nota ms',open,'| digito nel testo: ms/tasto',avg(ta),'max',Math.max(...ta).toFixed(1),'| chiamate di rete durante la digitazione',calls.length-before-1,'(solo getBloomItem atteso)');
// 3) cambio pagina
const nav=await page.evaluate(async()=>{const o={};for(const v of ['today','calendar','overview','bloom','nutrition','stats']){const t0=performance.now();setView(v);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));o[v]=+(performance.now()-t0).toFixed(1);}return o});
console.log('cambio pagina ms',JSON.stringify(nav));
await browser.close();
