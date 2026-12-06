/* Foto prima/dopo + filmato dei frame. HTML=<app.html> OUT=<cartella> node tests/ux-shots.mjs */
import {chromium} from 'playwright';import fs from 'node:fs';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');const out=process.env.OUT||'/tmp/ux';fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const errs=[];
for(const [w,h,tag] of [[1280,900,'d'],[390,844,'m']]){
 const ctx=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,colorScheme:'dark',reducedMotion:'no-preference'});const p=await ctx.newPage();p.on('pageerror',e=>errs.push(e.message));
 await p.route('**/*',async r=>{const q=r.request();if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});const m=new URL(q.url()).pathname.slice(5);if(m==='getBloom')return r.fulfill({json:{collections:[],items:[]}});return r.fulfill({json:true})});
 await p.goto('http://lifeos.local');await p.waitForTimeout(300);
 await p.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-10-17',shifts:[{day:'2026-10-17',kind:'morning'}],events:[],tasks:[{id:1,title:'Chiamare assicurazione',list_kind:'action',status:'todo',sort_order:0}],categories:[]};setView('calendar');});
 await p.waitForTimeout(400);
 // filmato ingresso Dashboard: frame a 0/40/80/120/200/320 ms
 await p.evaluate(()=>setView('today'));
 const t=[0,50,100,160,240,400];let last=0;
 for(const ms of t){await p.waitForTimeout(ms-last);last=ms;await p.screenshot({path:`${out}/${tag}-enter-${String(ms).padStart(3,'0')}.png`});}
 await p.waitForTimeout(500);await p.screenshot({path:`${out}/${tag}-dashboard.png`});
 // popup
 await p.evaluate(()=>nbOpen('Nuova nota',nbItemForm(null,null),true));
 let l2=0;for(const ms of [60,120,260]){await p.waitForTimeout(ms-l2);l2=ms;await p.screenshot({path:`${out}/${tag}-modal-${ms}.png`});}
 await p.waitForTimeout(300);
 const f=await p.evaluate(()=>document.activeElement?.name||document.activeElement?.tagName);console.log(tag,'fuoco su',f);
 await ctx.close();
}
await b.close();console.log('errori',errs.slice(0,5));
