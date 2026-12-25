import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startAuthenticatedStage} from './authenticated-stage.mjs';
import {seedAlerts,ruleName,futureName} from '../../../backend/finance-catalog/tests/alerts-layout-fixture.mjs';
import {seedPlans} from '../../../backend/finance-catalog/tests/plans-layout-fixture.mjs';
import {join} from 'node:path';
export function operationalRowsGate(name,engine,opts){
 for(const route of ['alerts','plans'])test(name+' '+route+' operational rows have consistent responsive guides without growing short sibling rows',async()=>{
 const stage=await startAuthenticatedStage();let browser;
 try{
 if(route==='alerts'){
  await seedAlerts(stage.DB);
  const rec=await stage.DB.prepare("SELECT doc FROM web_settings WHERE key='alerts'").first();const doc=JSON.parse(rec.doc);
  doc.rules[1].enabled=false;
  await stage.DB.prepare("UPDATE web_settings SET doc=?,modified=modified+1 WHERE key='alerts'").bind(JSON.stringify(doc)).run();
 }else await seedPlans(stage.DB);
 browser=await engine.launch({headless:true,...opts});const p=await browser.newPage({viewport:{width:375,height:900},reducedMotion:'reduce'});await stage.authorize(p);await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));await p.goto(stage.url+'/#'+route);
 if(route==='alerts')await p.getByText(ruleName,{exact:true}).waitFor();else await p.getByRole('button',{name:'Completa registrazione',exact:true}).waitFor();
 const issues=[];
 for(const width of [320,339,340,341,355,359,360,361,375,430,485,486,487,768,1024,1440,1920]){
 await p.setViewportSize({width,height:900});
 const rows=await p.evaluate(route=>{
 const r=e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height,right:b.right,bottom:b.bottom}};
 return [...document.querySelectorAll('main .category-row')].filter(e=>e.querySelector('button')&&(route==='alerts'?e.querySelector('button[aria-label^="Elimina"]'):e.querySelector('strong')?.textContent?.startsWith('Pagamento '))).map(e=>{
  const box=r(e),label=r(e.querySelector('strong')),buttons=[...e.querySelectorAll('button')].map(b=>{const bb=r(b),t=document.createRange();t.selectNodeContents(b);return {label:b.textContent.trim(),disabled:b.disabled,...bb,clipped:[...t.getClientRects()].some(x=>x.left<bb.x-.5||x.right>bb.right+.5||x.top<bb.y-.5||x.bottom>bb.bottom+.5)};});return {desc:e.querySelector('strong').textContent.trim(),box,label,buttons,gaps:buttons.slice(1).map((b,i)=>Math.max(b.y-buttons[i].bottom,b.x-buttons[i].right)),overflow:e.scrollWidth-e.clientWidth};
 });},route);
 assert.equal(rows.length,3);
 const [first,second,third]=rows;
 const expected=route==='alerts'?[['Modifica','Disattiva','Elimina'],['Modifica','Attiva','Elimina'],['Elimina']]:[['Completa registrazione','Elimina pagamento'],['Completa eliminazione','Elimina pagamento'],['Elimina pagamento']];
 assert.deepEqual(rows.map(x=>x.buttons.map(b=>b.label)),expected);
 for(const row of rows)if(row.overflow>1||row.gaps.some(x=>x<9.5)||row.buttons.some(x=>x.clipped||x.w<43.9||x.h<43.9||x.x<row.box.x-.5||x.right>row.box.right+.5))issues.push({width,geometry:row});
 const left=(row,b)=>b.x-row.box.x,right=(row,b)=>row.box.right-b.right,top=(row,b)=>b.y-row.box.y;
 if(route==='alerts'){
  if(first.box.w>=420){
   for(let i=0;i<3;i++)if(Math.abs(left(first,first.buttons[i])-left(second,second.buttons[i]))>1||Math.abs(top(first,first.buttons[i])-top(second,second.buttons[i]))>1)issues.push({width,reason:'different alert button rails',first,second});
   if(Math.abs(right(first,first.buttons[2])-right(third,third.buttons[0]))>1)issues.push({width,reason:'delete end rail',first,third});
   if(width>=1440&&second.box.h>60)issues.push({width,reason:'short alert unnecessarily taller',second});
  }else {
   if(Math.abs(left(first,first.buttons[0]))>1||Math.abs(left(second,second.buttons[0]))>1)issues.push({width,reason:'narrow action start guide',first,second});
   if(first.box.w>=275){for(let i=0;i<3;i++)if(Math.abs(left(first,first.buttons[i])-left(second,second.buttons[i]))>1)issues.push({width,reason:'same narrow alert action rail',first,second});}
  }
 }else{
  if(first.box.w>=294){
   for(const row of rows)if(Math.abs(right(row,row.buttons.at(-1)))>1||Math.abs(top(row,row.buttons[0])-7)>1)issues.push({width,reason:'payment action rails',row});
   if(third.box.w>=309&&third.box.h>60)issues.push({width,reason:'posted row unnecessarily taller',third});
  }else if(width===320&&first.box.h>125)issues.push({width,reason:'pending action unnecessarily tall',first});
 }
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 if([320,375,1440].includes(width))console.log('OPERATIONAL',JSON.stringify({name,route,width,heights:rows.map(r=>r.box.h),positions:rows.map(r=>r.buttons.map(b=>[left(r,b),top(r,b)]))}));
 if(width===1440&&process.env.LIFEOS_ROW_SCREENSHOT){
  const firstText=route==='alerts'?ruleName:'Pagamento da verificare';
  const loc=p.locator('.category-row').filter({hasText:firstText}).first();
  await loc.screenshot({path:join(process.env.TEMP,'lifeos-operational-'+route+'-'+name+'-'+process.env.LIFEOS_ROW_SCREENSHOT+'.png')});
 }
 }
 if(route==='alerts'){
  const x=p.getByRole('button',{name:'Modifica '+ruleName,exact:true});
  await x.focus();await p.keyboard.press('Tab');assert.equal(await p.getByRole('button',{name:'Disattiva '+ruleName,exact:true}).evaluate(e=>e===document.activeElement),true);
  await p.keyboard.press('Tab');assert.equal(await p.getByRole('button',{name:'Elimina '+ruleName,exact:true}).evaluate(e=>e===document.activeElement),true);
  await x.focus();await p.keyboard.press('Enter');await p.getByRole('button',{name:'Annulla',exact:true}).waitFor();await p.getByRole('button',{name:'Annulla',exact:true}).click();
 }else{
  const x=p.getByRole('button',{name:'Completa registrazione',exact:true});await x.focus();assert.equal(await x.evaluate(e=>document.activeElement===e),true);
 }
 assert.deepEqual(issues,[]);
 }finally{await browser?.close();await stage.close();}
 });
}
