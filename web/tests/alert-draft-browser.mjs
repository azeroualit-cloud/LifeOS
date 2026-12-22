import {chromium} from 'playwright';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const html=readFileSync(process.argv[2],'utf8');const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{for(const width of [320,375,1440,1792]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});page.setDefaultTimeout(4500);await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
  await page.evaluate(()=>{window.draftWrites=[];const old=workerRequest;workerRequest=(method,args,...rest)=>{if(method==='saveSettings'&&args[0]==='alerts')window.draftWrites.push(args);return old(method,args,...rest)};hub.alerts={doc:{version:2,rules:[],weekly:{enabled:false}},modified:1};hub.log=[];setView('alerts')});
  const panel=page.locator('[data-alert-draft]');await panel.waitFor();const summary=panel.locator('summary');await summary.focus();await summary.press('Enter');assert.notEqual(await panel.getAttribute('open'),null);
  assert.match(await panel.textContent(),/non.*salva|nessun.*notific/i);
  const rows=panel.locator('[data-draft-condition]'), result=panel.locator('[data-draft-result]');
  const first=rows.nth(0);await first.locator('[data-field=category]').fill('Benzina');await first.locator('[data-field=threshold]').fill('150');await first.locator('[data-field=sample]').fill('150,01');assert.match(await result.textContent(),/soddisfatta/i);
  const hourly=first.locator('option[value=hours]');assert.equal(await hourly.evaluate(el=>el.disabled),true);assert.match(await panel.textContent(),/ore.*non|non.*ore/i);
  await panel.getByRole('button',{name:'Aggiungi condizione'}).click();const second=rows.nth(1);await second.locator('[data-field=variable]').selectOption('magnesium');await second.locator('[data-field=comparison]').selectOption('lt');await second.locator('[data-field=threshold]').fill('50');assert.match(await result.textContent(),/non determinabile/i);
  await panel.locator('[data-draft-operator]').selectOption('any');assert.match(await result.textContent(),/soddisfatta/i);
  await first.locator('[data-field=sample]').fill('150');assert.match(await result.textContent(),/non determinabile/i);
  await second.locator('[data-field=sample]').fill('0');assert.match(await result.textContent(),/soddisfatta/i);
  await second.locator('[data-field=sample]').fill('50');assert.match(await result.textContent(),/non soddisfatta/i);
  await panel.getByRole('button',{name:'Aggiungi condizione'}).click();assert.equal(await rows.count(),3);assert.equal(await panel.getByRole('button',{name:'Aggiungi condizione'}).isDisabled(),true);
  const third=rows.nth(2);await third.locator('[data-field=variable]').selectOption('budget');await third.locator('[data-field=comparison]').selectOption('lt');await third.locator('[data-field=threshold]').fill('0');await third.locator('[data-field=sample]').fill('-0,01');assert.match(await result.textContent(),/soddisfatta/i);
  await third.getByRole('button',{name:'Rimuovi condizione'}).click();assert.equal(await rows.count(),2);assert.match(await result.textContent(),/non soddisfatta/i);
  for(const theme of ['dark','light']){await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));}
  await page.evaluate(()=>renderAlerts());assert.equal(await panel.locator('[data-field=threshold]').first().inputValue(),'150');assert.equal(await panel.getAttribute('open'),'');assert.equal(await page.evaluate(()=>draftWrites.length),0);assert.equal(await page.evaluate(()=>hub.alerts.doc.rules.length),0);
  await panel.getByRole('button',{name:'Azzera bozza'}).click();assert.equal(await rows.count(),1);assert.equal(await rows.first().locator('[data-field=threshold]').inputValue(),'');assert.equal(await page.evaluate(()=>draftWrites.length),0);
  console.log(width,'IF + AND/OR preview, explicit missing/zero, hours disabled, draft survives render without writes');await page.close();
}}finally{await browser.close()}

