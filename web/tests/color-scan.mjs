/* Elenca gli elementi con colori saturi (per la tavolozza neutra): HTML=<app.html> node tests/color-scan.mjs */
import {chromium} from 'playwright';import fs from 'node:fs';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');
const fxs=fs.readFileSync(new URL('./shots.mjs',import.meta.url),'utf8');
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const p=await (await b.newContext({viewport:{width:1280,height:900},colorScheme:process.env.SCHEME||'dark'})).newPage();
await p.route('**/*',async r=>{const q=r.request();if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});const m=new URL(q.url()).pathname.slice(5);if(m==='getBloom')return r.fulfill({json:{collections:[{id:'c0',name:'Viaggi'}],items:[{id:'b1',kind:'note',title:'Nota',body:'x',tags:['c0'],files:[],modifiedAt:1760000000}]}});return r.fulfill({json:true})});
await p.goto('http://lifeos.local');await p.waitForTimeout(300);
await p.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-10-17',shifts:[{day:'2026-10-17',kind:'morning'},{day:'2026-10-18',kind:'night'}],events:[],tasks:[{id:1,title:'Chiamare',list_kind:'action',status:'todo',sort_order:0}],categories:[{key:'action',label:'Attività'}],routines:[]};life.category='action';life.month='2026-10';life.selected='2026-10-17';});
const sat=(c)=>{const m=c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);if(!m)return 0;const [r,g,bb]=[+m[1],+m[2],+m[3]],a=m[4]===undefined?1:+m[4];const mx=Math.max(r,g,bb),mn=Math.min(r,g,bb);return a<.15?0:(mx-mn)};
const out={};
for(const v of ['today','tasks','calendar','overview','movements','budget','analysis','extras','admin','alerts','stats','nutrition','bloom']){
 await p.evaluate(v=>setView(v),v);await p.waitForTimeout(700);
 const r=await p.evaluate((v)=>{const root=document.body;const o={};root.querySelectorAll('*').forEach(e=>{const r=e.getBoundingClientRect();if(!r.width||!r.height)return;const cs=getComputedStyle(e);for(const k of ['color','backgroundColor','borderTopColor','outlineColor','fill','stroke','boxShadow']){const val=cs[k];o[k+'|'+val+'|'+e.tagName.toLowerCase()+'.'+[...e.classList].slice(0,2).join('.')]=(o[k+'|'+val+'|'+e.tagName.toLowerCase()+'.'+[...e.classList].slice(0,2).join('.')]||0)+1}});return o},v);
 for(const [key,n] of Object.entries(r)){const [k,val,sel]=key.split('|');if(sat((val.match(/rgba?\([^)]*\)/)||[''])[0])>40){const kk=k+' '+val+' '+sel;out[kk]=out[kk]||new Set();out[kk].add(v)}}
}
for(const [k,v] of Object.entries(out).sort())console.log(k,'  <-',[...v].join(','));
await b.close();
