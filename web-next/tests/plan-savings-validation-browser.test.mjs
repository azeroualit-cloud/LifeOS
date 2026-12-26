import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedPlans, names } from '../../backend/finance-catalog/tests/plans-layout-fixture.mjs';

test('Finance payment preserves malformed savings rather than silently saving zero', async () => {
 const s=await startAuthenticatedStage();let browser;
 try {
  await seedPlans(s.DB);
  const row=await s.DB.prepare('SELECT document FROM finance_plans_v2_state WHERE id=1').first();
  const doc=JSON.parse(row.document);Object.assign(doc.plans['fixture-plan-0'],{category:'Acqua',categoryId:'water'});
  await s.DB.prepare('UPDATE finance_plans_v2_state SET document=? WHERE id=1').bind(JSON.stringify(doc)).run();
  browser=await chromium.launch({channel:'chrome',headless:true});const p=await browser.newPage({viewport:{width:375,height:812}});
  await p.clock.setFixedTime(new Date('2026-10-15T12:00:00Z'));await s.authorize(p);await p.goto(s.url+'/#plans');
  const card=p.locator('.panel').filter({has:p.getByRole('heading',{name:names[0],exact:true})});
  await card.getByRole('button',{name:'Registra pagamento',exact:true}).click();
  await p.getByLabel('Importo pagamento',{exact:true}).fill('12,34');
  await p.getByLabel('Bolletta con periodo di competenza',{exact:true}).check();
  const savings=p.getByLabel('Parte dai risparmi',{exact:true});const pay=p.getByRole('button',{name:'Conferma pagamento',exact:true});
  const writes=[];p.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/v2/finance/plans')writes.push(r.postDataJSON())});
  for(const value of ['abc','1,234','-1','0,000']){
   await savings.fill(value);assert.equal(await savings.inputValue(),value);assert.equal(await savings.getAttribute('aria-invalid'),'true');
   assert.ok(await savings.evaluate(e=>{const desc=document.getElementById(e.getAttribute('aria-describedby'));return desc&&desc.parentElement===e.parentElement&&desc.getBoundingClientRect().height>0}));
   assert.equal(await pay.isDisabled(),true);await savings.locator('xpath=ancestor::form').evaluate(f=>f.requestSubmit());assert.equal(writes.length,0);
  }
  for(const value of ['0','0,00','12,34','']){await savings.fill(value);assert.equal(await savings.getAttribute('aria-invalid'),null);assert.equal(await pay.isEnabled(),true)}
  assert.equal(await savings.getAttribute('inputmode'),'decimal');assert.equal(await p.getByLabel('Importo pagamento',{exact:true}).inputValue(),'12,34');assert.equal(writes.length,0);
 }finally{await browser?.close();await s.close()}
});
