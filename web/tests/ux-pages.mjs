/* Foto di tutte le pagine con dati finti: OUT=<cartella> node tests/ux-pages.mjs */
import {chromium} from 'playwright';import fs from 'node:fs';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');const out=process.env.OUT||'/tmp/pages';fs.mkdirSync(out,{recursive:true});
const items=Array.from({length:12},(_,i)=>({id:'b'+i,kind:i%3?'note':'link',title:['Viaggio a Lisbona','Ricetta carbonara','Libro da leggere','Idea sito'][i%4]+' '+i,body:'testo di esempio '.repeat(6),tags:['c'+(i%3)],files:[],modifiedAt:1760000000+i*86400}));
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const p=await (await b.newContext({viewport:{width:1280,height:900},colorScheme:'dark'})).newPage();
await p.route('**/*',async r=>{const q=r.request();if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});const m=new URL(q.url()).pathname.slice(5);
 if(m==='getBloom')return r.fulfill({json:{collections:[0,1,2].map(i=>({id:'c'+i,name:['Viaggi','Cucina','Letture'][i]})),items}});
 return r.fulfill({json:true})});
await p.goto('http://lifeos.local');await p.waitForTimeout(300);
await p.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-10-17',shifts:[],events:[],tasks:[],categories:[],routines:[]};});
for(const v of (process.env.VIEWS||'nutrition,bloom,alerts,stats,admin').split(',')){await p.evaluate(v=>setView(v),v);await p.waitForTimeout(900);await p.screenshot({path:`${out}/${v}.png`,fullPage:true});}
await b.close();
