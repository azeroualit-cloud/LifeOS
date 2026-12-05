/* Collaudo Statistiche 100 (dati finti): HTML=<app.html> CHROMIUM_PATH=/usr/bin/google-chrome SHOTS=<cartella> node tests/stats100.mjs */
import {chromium} from 'playwright';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');
const shots=process.env.SHOTS||'';if(shots)fs.mkdirSync(shots,{recursive:true});
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const addDays=(iso,n)=>new Date(Date.parse(iso+'T12:00:00Z')+n*864e5).toISOString().slice(0,10);
const today='2026-12-05';
const kinds=['morning','afternoon','night','rest'];
const shifts=[];for(let i=0;i<150;i++){const d=addDays(today,-i);shifts.push({day:d,kind:kinds[i%4]});}
const types={version:1,labels:[],people:[],types:[
 {id:'incontro',name:'Incontro',icon:'sparkles',color:'violet',private:false,fields:[{id:'f_at',name:'Attività',kind:'multi',options:['Sesso','Bacio','Preliminari']}]}]};
const names=['Virginia','Gue','Nabi','Melissa','Kayla','Aly','Gabriela'];
const entries=[];let n=0;
for(let i=0;i<300;i+=1){if(i%16!==0&&i>20)continue;const day=addDays(today,-i*1);entries.push({id:'i'+n++,day,time:'20:30',type:'incontro',people:[names[n%names.length===0?0:(n<10?0:n%7)]],values:{f_at:['Sesso','Bacio','Preliminari'].slice(0,1+n%3)}});}
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const errors=[];const calls=[];
async function run(width,height,name,theme){
 const page=await (await browser.newContext({viewport:{width,height},deviceScaleFactor:1,colorScheme:theme||'dark'})).newPage();
 page.on('pageerror',e=>{if(!/Invalid time value/.test(e.message))errors.push(width+': '+e.message)});
 await page.route('**/*',async r=>{const q=r.request();
  if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});
  const u=new URL(q.url());if(!u.pathname.startsWith('/api/'))return r.fulfill({status:503,body:'x'});
  const m=u.pathname.slice(5),args=q.postData()?JSON.parse(q.postData()):[];calls.push(m);
  if(m==='getSettings')return r.fulfill({json:{doc:args[0]==='private-log'?{entries}:types,modified:1}});
  if(m==='getLifeData')return r.fulfill({json:{shifts:shifts.filter(s=>s.day.startsWith(args[0]))}});
  if(m==='getFinanceData')return r.fulfill({json:{transactions:shifts.filter(s=>s.day.startsWith(String(args[0])+'-'+String(args[1]).padStart(2,'0'))).map(s=>({date:s.day,amount:-(s.kind==='rest'?26:12),type:'Spesa'}))}});
  if(m==='listFoodDiaryDays')return r.fulfill({json:{entries:shifts.slice(0,60).map(s=>({at:s.day+'T12:00:00Z',kcal:s.kind==='night'?2400:2100}))}});
  if(m==='getFinanceOverview')return r.fulfill({json:{accounts:[],transactions:[],budget:{},monthly:[],categories:[]}});
  return r.fulfill({json:true});});
 await page.goto('http://lifeos.local');await page.waitForTimeout(300);
 await page.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-12-05',shifts:[],events:[],tasks:[],categories:[]};setView('stats');});
 await page.waitForSelector('.s1-main',{timeout:8000});await page.waitForTimeout(1200);
 return page;
}
const shot=async(p,f)=>{if(shots)await p.screenshot({path:`${shots}/${f}.png`,fullPage:true})};

for(const [w,h,th] of [[1280,800,'dark'],[1440,900,'dark'],[1920,1080,'dark'],[1920,1080,'light'],[390,844,'dark'],[390,844,'light']]){
 const p=await run(w,h,'x',th);await p.waitForTimeout(300);
 await p.screenshot({path:`${shots}/${process.env.TAG||'x'}-${w}-${th}.png`,fullPage:true});
 console.log(w,th,await p.evaluate(()=>{const r=[...document.querySelectorAll('#stats .s1-main > *')].map(e=>{const b=e.getBoundingClientRect();return e.className.split(' ')[0]+':'+Math.round(b.left)+','+Math.round(b.top)+','+Math.round(b.width)+'x'+Math.round(b.height)});return r.join(' | ')}));
}
await browser.close();console.log(errors);
