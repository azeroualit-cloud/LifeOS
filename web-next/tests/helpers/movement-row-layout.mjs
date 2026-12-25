import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startAuthenticatedStage} from './authenticated-stage.mjs';
import {seedMovements,longDescription} from '../../../backend/finance-catalog/tests/movements-layout-fixture.mjs';
import {join} from 'node:path';
export function movementRowGate(name,engine,opts){
 test(name+' movement row amount is first-line data and actions use shared spacing at all widths',async()=>{
 const stage=await startAuthenticatedStage();let browser;
 try{
 await seedMovements(stage.DB);
 await stage.DB.prepare('UPDATE movements SET amount=-1234567.89 WHERE source_row=552').run();
 browser=await engine.launch({headless:true,...opts});
 const page=await browser.newPage({viewport:{width:375,height:900},reducedMotion:'reduce'});await stage.authorize(page);await page.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));
 await page.goto(stage.url+'/#movements');await page.getByText(longDescription,{exact:true}).waitFor();
 const row=page.locator('.movement-list li').filter({hasText:longDescription}),short=page.locator('.movement-list li').filter({hasText:'Fixture 551'});
 const labels=['Cambia categoria','Modifica movimento','Cambia destinazione'];
 const mask=page.getByRole('button',{name:'Nascondi importi',exact:true});const issues=[];
 for(const hidden of [false,true]){
 if(hidden)await mask.click();
 for(const width of [320,375,393,414,430,768,1024,1440,1920]){
 await page.setViewportSize({width,height:900});
 for(const [which,loc] of [['long',row],['short',short]]){
  assert.deepEqual(await loc.getByRole('button').allTextContents(),labels);
  const g=await loc.evaluate(e=>{
    const rect=x=>{const b=x.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height,right:b.right,bottom:b.bottom}};
    const label=e.querySelector('strong'),amount=e.querySelector('.number'),buttons=[...e.querySelectorAll('button')];
    const b=buttons.map(x=>{const t=document.createRange();t.selectNodeContents(x);const box=rect(x),text=[...t.getClientRects()];return {...box,textClipped:text.some(v=>v.left<box.x-.5||v.right>box.right+.5||v.top<box.y-.5||v.bottom>box.bottom+.5)};});
    return {row:rect(e),label:rect(label),amount:rect(amount),amountText:amount.textContent,buttons:b,gaps:b.slice(1).map((x,i)=>Math.max(x.y-b[i].bottom,x.x-b[i].right)),overflow:e.scrollWidth-e.clientWidth,documentOverflow:document.documentElement.scrollWidth-innerWidth};
  });
  const titleOffset=Math.abs(g.amount.y-g.label.y);
  const lines=new Set(g.buttons.map(x=>Math.round(x.y))).size;
  if(width===375&&lines>2)issues.push({hidden,width,which,lines,reason:'three native actions should fit in two or fewer lines without truncation'});
  if(titleOffset>2.5||Math.abs(g.amount.right-g.row.right)>1||g.label.right>g.amount.x+.5||g.gaps.some(x=>x<9.5)||g.buttons.some(x=>x.w<43.9||x.h<43.9||x.textClipped||x.x<g.row.x-.5||x.right>g.row.right+.5)||g.overflow>1||g.documentOverflow>1)issues.push({hidden,width,which,titleOffset,...g});
  assert.equal(g.amountText.includes('••••'),hidden);
  if(which==='long'&&!hidden)assert.match(g.amountText,/1\.234\.567,89/);
  if(which==='long'&&[320,375,1440].includes(width))console.log('MOVEMENT_ROW',JSON.stringify({name,hidden,width,height:g.row.h,titleOffset,actionGaps:g.gaps,buttons:g.buttons.map(x=>[x.w,x.h]),amount:g.amount.w}));
 }
 if(!hidden&&width===375&&process.env.LIFEOS_ROW_SCREENSHOT){
  await row.screenshot({path:join(process.env.TEMP,'lifeos-movement-row-'+name+'-'+process.env.LIFEOS_ROW_SCREENSHOT+'.png')});
 }
 }
 }
 await mask.click();
 await page.setViewportSize({width:393,height:900});
 const actions=row.getByRole('button');await actions.first().focus();
 for(let i=0;i<3;i++){assert.equal(await actions.nth(i).evaluate(e=>document.activeElement===e),true);if(i<2)await page.keyboard.press('Tab');}
 await actions.nth(1).focus();await page.keyboard.press('Enter');await page.getByRole('heading',{name:'Modifica movimento',exact:true}).waitFor();await page.getByRole('button',{name:'Annulla',exact:true}).click();assert.equal(await actions.nth(1).evaluate(e=>document.activeElement===e),true);
 assert.deepEqual(issues,[]);
 }finally{await browser?.close();await stage.close();}
 });
}
