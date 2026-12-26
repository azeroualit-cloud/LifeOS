import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
// Plan writes use Workerd's real Rome civil date. Keep the Plans browser on the same live clock; only fixed historical Activity/Calendar fixtures use a test clock.
const exact = name=>({name,exact:true});
const frame=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const journal=(p,kind)=>p.evaluate(kind=>[sessionStorage,localStorage].some(s=>Object.keys(s).some(k=>k.startsWith('lifeos:v2:')&&k.endsWith(':'+kind))),kind);
for(const f of [
 {name:'Plans',route:'/#plans',path:'/api/v2/finance/plans',kind:'plans',open:'Nuovo piano',field:'Nome piano',save:'Crea piano',prepare:async p=>p.getByLabel('Importo piano',exact('Importo piano')).fill('12,34')},
 {name:'Activities',route:'/#activities',path:'/api/v2/activities',kind:'activities',open:'Nuova attivit\u00e0',field:'Titolo',save:'Salva attivit\u00e0'},
 {name:'Calendar',route:'/#calendar?month=2026-10',path:'/api/v2/activities',kind:'activities',open:'Nuovo incontro',field:'Titolo',save:'Salva attivit\u00e0'},
]) test(`${f.name} known offline blocks a fresh command, keeps editable draft and never auto-replays`,async()=>{
 const s=await startAuthenticatedStage(),b=await chromium.launch({channel:'chrome',headless:true}),context=await b.newContext({viewport:{width:375,height:900}}),p=await context.newPage();
 try{
 await s.authorize(p);if(f.kind!=='plans')await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));await p.goto(s.url+f.route);
 const posts=[];p.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname===f.path)posts.push(r.postDataJSON())});
 await p.getByRole('button',exact(f.open)).click();const field=p.getByLabel(f.field,{exact:true});await field.fill('Synthetic offline '+f.name);await f.prepare?.(p);
 const save=p.getByRole('button',exact(f.save));await save.and(p.locator('button:enabled')).waitFor();await context.setOffline(true);await p.waitForFunction(()=>navigator.onLine===false);await frame(p);
 assert.equal(await save.isDisabled(),true,'Known offline must block fresh save');await p.getByRole('status').filter({hasText:/offline/i}).waitFor();assert.equal(await field.isEnabled(),true);assert.equal(await p.getByRole('button',exact('Annulla')).isEnabled(),true);
 await field.fill('Revised offline draft '+f.name);await field.locator('xpath=ancestor::form').evaluate(form=>form.requestSubmit());await frame(p);assert.equal(posts.length,0);assert.equal(await journal(p,f.kind),false);
 await context.setOffline(false);await p.waitForFunction(()=>navigator.onLine===true);await frame(p);assert.equal(posts.length,0);assert.equal(await journal(p,f.kind),false);assert.equal(await field.inputValue(),'Revised offline draft '+f.name);await save.and(p.locator('button:enabled')).waitFor();
 // Actual explicit save, after reconnect, proves the original mounted draft remains valid.
 const receipt=p.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===f.path);await save.click();assert.equal((await receipt).status(),200);assert.equal(posts.length,1);
 }finally{await context.setOffline(false);await b.close();await s.close()}
});

test('Plan unresolved exact retry remains explicit, even after offline and missing authoritative data',async()=>{
 const s=await startAuthenticatedStage(),b=await chromium.launch({channel:'chrome',headless:true}),context=await b.newContext({viewport:{width:375,height:900}}),p=await context.newPage();
 try{
 await s.authorize(p);await p.goto(s.url+'/#plans');
 await p.getByRole('button',exact('Nuovo piano')).click();await p.getByLabel('Nome piano',{exact:true}).fill('Synthetic exact retry plan');await p.getByLabel('Importo piano',{exact:true}).fill('12,34');
 const posts=[];p.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/v2/finance/plans')posts.push(r.postDataJSON())});
 const intercept=async r=>r.abort('failed');await p.route('**/api/v2/finance/plans',intercept);
 await p.getByRole('button',exact('Crea piano')).click();await p.getByText('Risposta non ricevuta. Riprova lo stesso salvataggio senza duplicarlo.',{exact:true}).waitFor();await p.unroute('**/api/v2/finance/plans',intercept);
 const retry=p.getByRole('button',exact('Riprova'));await retry.and(p.locator('button:enabled')).waitFor();assert.equal(posts.length,1);assert.equal(await journal(p,'plans'),true);
 await context.setOffline(true);await p.waitForFunction(()=>navigator.onLine===false);await frame(p);assert.equal(await retry.isEnabled(),true,'Exact pending retry is not a fresh command');
 await context.setOffline(false);await p.waitForFunction(()=>navigator.onLine===true);await frame(p);assert.equal(posts.length,1);
 const failRead=async r=>r.fulfill({status:503,body:'Unavailable'});await p.route('**/api/v2/finance/plans?*',failRead);await p.getByRole('button',exact('Aggiorna')).click();await p.getByText('Dati non disponibili. Riprova.',{exact:true}).waitFor();assert.equal(await retry.isDisabled(),true);await p.getByText('Aggiorna i piani per verificare la configurazione prima di riprovare il salvataggio.',{exact:true}).waitFor();assert.equal(posts.length,1);assert.equal(await journal(p,'plans'),true);
 await p.unroute('**/api/v2/finance/plans?*',failRead);await p.getByRole('button',exact('Aggiorna')).click();await retry.and(p.locator('button:enabled')).waitFor();assert.equal(posts.length,1);
 const receipt=p.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/v2/finance/plans');await retry.click();assert.equal((await receipt).status(),200);assert.equal(posts.length,2);assert.deepEqual(posts[1],posts[0]);await p.getByRole('heading',exact('Synthetic exact retry plan')).waitFor();assert.equal(await journal(p,'plans'),false);
 }finally{await context.setOffline(false);await b.close();await s.close()}
});
