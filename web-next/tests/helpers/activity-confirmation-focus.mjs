import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startLocal} from '../../../backend/finance-catalog/local/server.mjs';
export function activityConfirmationFocusGate(name,engine,opts){
 test(name+' existing task deletion confirmations reveal safe keyboard focus and restore their trigger',async()=>{
 const stage=await startLocal();let browser;
 try{
 await stage.DB.prepare("WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<12) INSERT INTO os_tasks(title,list_kind,status,sort_order) SELECT 'Done synthetic '||n,'action','done',n+1 FROM seq").run();
 browser=await engine.launch({headless:true,...opts});
 const page=await browser.newPage({viewport:{width:320,height:820},reducedMotion:'reduce'});await page.goto(stage.url + '/?mobileNav=legacy');
 await page.getByRole('link',{name:'Attività',exact:true}).click();
 const issues=[];
 for(const width of [320,393,1440]){
 await page.setViewportSize({width,height:820});
 for(const [flow,opener,groupName,description] of [
 ['bulk','Elimina completate','Conferma eliminazione completate','Eliminare 12 attività completate di questa categoria? Le altre restano invariate.'],
 ['single','Elimina attività Attivita prova','Conferma eliminazione attività','Eliminare Attivita prova?']
 ]){
 const trigger=page.getByRole('button',{name:opener,exact:true});
 await trigger.waitFor();await trigger.focus();await page.keyboard.press('Enter');
 const group=page.getByRole('group',{name:groupName,exact:true}),cancel=group.getByRole('button',{name:'Annulla',exact:true});
 await group.getByText(description,{exact:true}).waitFor();await cancel.waitFor();
 const g=await cancel.evaluate(e=>{const r=e.getBoundingClientRect(),nav=document.querySelector('.navigation')?.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {active:document.activeElement===e,activeTag:document.activeElement?.tagName,activeText:document.activeElement?.textContent?.trim().slice(0,40),description:(e.getAttribute('aria-describedby')??'').split(' ').map(id=>document.getElementById(id)?.textContent?.trim()).filter(Boolean),rect:[r.x,r.y,r.width,r.height,r.bottom],navTop:nav?.top,viewport:innerHeight,hit:hit===e||e.contains(hit)};});
 console.log('CONFIRM_FOCUS',JSON.stringify({name,width,flow,...g}));
 if(!g.active||!g.description.includes(description)||!g.hit||g.rect[1]<0||g.rect[4]>g.viewport||(width<768&&g.rect[4]>g.navTop+1))issues.push({width,flow,...g});
 assert.equal((await stage.DB.prepare("SELECT COUNT(*) n FROM os_tasks").first()).n,13);
 // Use Enter when the intended least-destructive action holds focus.
 // A red baseline is cancelled by explicit button, never by unknown focus.
 if(g.active)await page.keyboard.press('Enter');else await cancel.click();
 await group.waitFor({state:'detached'});
 const restored=await trigger.evaluate(e=>document.activeElement===e);
 if(!restored)issues.push({width,flow,reason:'trigger not restored'});
 assert.equal((await stage.DB.prepare("SELECT COUNT(*) n FROM os_tasks").first()).n,13);
 }
 }
 assert.deepEqual(issues,[]);
 }finally{await browser?.close();await stage.close();}
 });
}
