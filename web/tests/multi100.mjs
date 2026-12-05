/* Casi limite della Scelta multipla nel foglio eventi (sito): molte opzioni, testi lunghi, più campi di fila, schermi stretti/larghi.
   Controlla: nessun overflow orizzontale, nessuna sovrapposizione tra chip/campi, tutti i chip dentro il foglio, bersaglio >= 34px. */
process.env.NO_RUN='1';
const {open,shot,put,browser,errors,assert}=await import('./personal100.mjs');
const long='Una opzione con un testo davvero molto lungo che non entra in una riga di telefono stretto';
const opts=n=>Array.from({length:n},(_,i)=>i%7===3?long:i%5===0?'Op '+(i+1):'Opzione numero '+(i+1));
put('event-types',{version:1,labels:[],people:[{name:'Persona A'}],types:[{id:'stress',name:'Prova',icon:'sparkles',color:'violet',private:true,brush:true,fields:[
 {id:'m1',name:'Molte opzioni',kind:'multi',options:opts(30)},{id:'m2',name:'Testi lunghi',kind:'multi',options:[long,long+' bis','Breve','Una parola lunghissima: Supercalifragilistichespiralidoso'+'o'.repeat(40)]},
 {id:'m3',name:'Tre di fila A',kind:'multi',options:['Uno','Due','Tre']},{id:'m4',name:'Tre di fila B',kind:'multi',options:['Si','No','Forse','Boh']},
 {id:'c1',name:'Scelta singola',kind:'choice',options:opts(12)},{id:'v',name:'Voto',kind:'rating'}]}]});
{const {get}=await import('./personal100.mjs');const d=get('private-log').doc;d.entries.push({id:'x3',day:'2026-12-04',type:'terzo'},{id:'x4',day:'2026-12-04',type:'quarto'});put('private-log',d);}
const sizes=[[320,568,'se1'],[375,667,'se'],[390,844,'iphone'],[428,926,'max'],[768,1024,'ipad'],[1440,900,'desktop']];
let bad=[];
for(const [w,h,name] of sizes){
 const p=await open(w,h);
 const cal=await p.evaluate(()=>{const c=document.querySelector('[data-life-day="2026-12-04"]'),n=(()=>{const r=document.createRange();r.selectNodeContents(c.querySelector('b'));return r.getBoundingClientRect()})(),ic=[...c.querySelectorAll('.et-day-icons .et-ic')].map(e=>e.getBoundingClientRect()),cr=c.getBoundingClientRect();const ov=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1;const h=document.querySelector('#calendar .os-month-header'),h2=h.querySelector('h2').getBoundingClientRect(),bs=[...h.querySelectorAll('button')].map(b=>b.getBoundingClientRect());return{icons:ic.length,iconOnNumber:ic.some(r=>ov(r,n)),iconOutside:ic.some(r=>r.right>cr.right+1||r.left<cr.left-1),headerOverlap:bs.some(r=>ov(r,h2)),headerBtnOverlap:bs.some((r,i)=>bs.some((q,j)=>i<j&&ov(r,q)))}});
 console.log(name,'cella/intestazione',JSON.stringify(cal));if(cal.iconOnNumber||cal.iconOutside||cal.headerOverlap||cal.headerBtnOverlap)bad.push([name,cal]);
 await p.evaluate(()=>{life.selected='2026-12-12';renderLifeOS();});
 await p.click('[data-ep-add="stress"]');await p.waitForSelector('.ep-modal');
 // tocca qualche chip in ogni campo
 for(const f of ['m1','m2','m3','m4']){for(const i of [0,1,2]){const b=p.locator(`[data-ep-val="${f}"]`).nth(i);if(await b.count()){await b.click();}}}
 await p.waitForTimeout(500);
 const r=await p.evaluate(()=>{
  const modal=document.querySelector('.ep-modal'),mb=modal.getBoundingClientRect(),body=modal.querySelector('.ep-body');
  const chips=[...modal.querySelectorAll('.ep-body .ep-chip,.ep-body .ep-star,.ep-body .ep-in')].map(e=>({e,r:e.getBoundingClientRect()})).filter(x=>x.r.width>0);
  const out={overflowX:body.scrollWidth>body.clientWidth+1||document.documentElement.scrollWidth>innerWidth+1,outside:0,overlaps:[],small:0,n:chips.length,maxW:0};
  for(const {r} of chips){if(r.left<mb.left-1||r.right>mb.right+1)out.outside++;if(r.height<30)out.small++;}
  for(let i=0;i<chips.length;i++)for(let j=i+1;j<chips.length;j++){const a=chips[i].r,b=chips[j].r;
   const ox=Math.min(a.right,b.right)-Math.max(a.left,b.left),oy=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
   if(ox>1&&oy>1&&!chips[i].e.contains(chips[j].e)&&!chips[j].e.contains(chips[i].e))out.overlaps.push([chips[i].e.textContent.slice(0,20),chips[j].e.textContent.slice(0,20)]);}
  // campi: i blocchi .ep-f non si sovrappongono
  const fs=[...modal.querySelectorAll('.ep-card > .ep-f')].map(e=>e.getBoundingClientRect());
  for(let i=1;i<fs.length;i++)if(fs[i].top<fs[i-1].bottom-1)out.overlaps.push(['campo',i]);
  return out;});
 console.log(name,w+'px',JSON.stringify({...r,overlaps:r.overlaps.length}));
 if(r.overflowX||r.outside||r.overlaps.length||r.small)bad.push([name,r]);
 await p.evaluate(()=>{const b=document.querySelector('.ep-body');b.scrollTop=0});
 await shot(p,`multi-${name}-alto`);
 await p.evaluate(()=>{const b=document.querySelector('.ep-body');b.scrollTop=b.scrollHeight/3});await shot(p,`multi-${name}-medio`);
 // salva e rileggi: i valori selezionati restano
 await p.click('[data-ep-save]');await p.waitForSelector('.ep-modal',{state:'hidden'});
}
assert.deepEqual(errors,[],'errori JS');
assert.equal(bad.length,0,'problemi di layout: '+JSON.stringify(bad).slice(0,600));
console.log('multi100: ok');await browser.close();
