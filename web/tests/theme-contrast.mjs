import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync(process.argv[2],'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
const selectors={
 today:['.loSummary>button>span'],
 calendar:['.os-weekdays span','.os-section-label'],
 nutrition:['.lo-nut-diary .n98-ch>span'],
 overview:['.sc-msg.ok'],
 budget:['.sc-msg.ok','.wf-in>b'],
 analysis:['.an-stat strong.pos']
};
try{for(const width of [375,1440]){
 const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
 await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());
 await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
 await page.evaluate(()=>{
  const day='2026-12-22';life.selected=day;life.month=day.slice(0,7);
  life.data={...life.data,today:day,shifts:[{day,kind:Object.keys(osShift)[0]}],events:[{day,id:10,title:'Incontro di prova',occurrence_status:'open',start_time:'09:30'}],tasks:[]};
  osPrivate.doc={entries:[{id:'p1',day,time:'09:30',type:'incontro',people:['Persona sintetica']} ]};
  fd.day=day;fdServerTargets={kcal:2600,protein:160,carbs:360,fat:70};fd.microGoals={magnesium:350,potassium:1400};
  const entries=[{id:'food-1',name:'Piatto sintetico',day,at:day+'T09:30:00Z',grams:100,kcal:200,protein:24,carbs:38,fat:4,app:{nutrientValues:{magnesium:105,potassium:315,vitaminC:55,calcium:0}}}];
  const old=workerRequest;workerRequest=(method,args,...rest)=>method==='listFoodDiaryDays'?Promise.resolve({entries}):old(method,args,...rest);fd.entries=entries;n98.view='oggi';
 });
 for(const [section,targets] of Object.entries(selectors)){
  await page.evaluate(s=>setView(s),section);
  await page.waitForTimeout(100);
  for(const theme of ['dark','light']){
   await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
   // Positive text correction is scoped to light theme; dark Sankey may use gradients.
   if(theme==='dark'&&['overview','budget','analysis'].includes(section))continue;
   const checks=section==='calendar'&&theme==='light'?[...targets,'.os-calendar-details .os-mini .os-row-action:not(:disabled)','.os-next-ev.timed>b']:targets;
   const result=await page.evaluate(({section,targets})=>{
    const canvas=document.createElement('canvas'),c=canvas.getContext('2d',{willReadFrequently:true});canvas.width=canvas.height=1;
    function color(x){c.clearRect(0,0,1,1);c.fillStyle=x;c.fillRect(0,0,1,1);const a=c.getImageData(0,0,1,1).data;return [a[0],a[1],a[2],a[3]/255]}
    function blend(f,b){return [0,1,2].map(i=>f[i]*f[3]+b[i]*(1-f[3])).concat(1)}
    function luminance(a){return a.slice(0,3).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((s,n,i)=>s+n*[.2126,.7152,.0722][i],0)}
    const root=document.getElementById(section);
    return targets.map(sel=>{
     const els=[...root.querySelectorAll(sel)].filter(e=>e.getClientRects().length);
     const ratios=els.map(e=>{
      let bg=[255,255,255,1],xs=[];for(let x=e;x;x=x.parentElement)xs.unshift(x);
      for(const x of xs){const s=getComputedStyle(x);if(s.backgroundImage!=='none'||Number(s.opacity)<1)throw Error('Non-flat background: '+sel);bg=blend(color(s.backgroundColor),bg)}
      const fg=blend(color(getComputedStyle(e).color),bg),a=luminance(fg),b=luminance(bg);return {ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),fg,bg};
     });
     return {sel,count:els.length,ratios};
    });
   },{section,targets:checks});
   for(const {sel,count,ratios} of result){
    assert.ok(count>0,section+' missing '+sel);
    assert.ok(ratios.every(x=>x.ratio>=4.5),JSON.stringify({width,section,theme,sel,ratios}));
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   if(section==='today'){
    const summary=page.locator('.loSummary');
    const fills=await summary.locator('svg').evaluateAll(xs=>xs.map(e=>getComputedStyle(e).color));
    assert.equal(new Set(fills).size,4,'keep four decorative accent identities');
    if(process.env.LIFEOS_SCREENSHOT_DIR)await summary.screenshot({path:process.env.LIFEOS_SCREENSHOT_DIR+'/summary-'+width+'-'+theme+'.png'});
   }
   console.log(width,section,theme,result.map(x=>[x.sel,Math.min(...x.ratios.map(r=>r.ratio)).toFixed(2)]));
  }
 }
 await page.close();
}}finally{await browser.close()}
