import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync(process.argv[2],'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());
  await page.goto('https://lifeos.invalid/');
  await page.waitForSelector('.loSummary button');
  await page.evaluate(()=>{
    hub.alerts={doc:{version:2,rules:[{id:'legacy-recurring',type:'recurringOver',name:'Ricorrenti',enabled:true,params:{percent:25,euro:15,frequency:1}}],weekly:{enabled:false}},modified:Date.now()};
    hub.log=[];setView('alerts');
  });
  const button=page.locator('[data-al9-edit="legacy-recurring"]');
  await button.click();
  const preview=page.locator('[data-al9-pv-body]');
  assert.match(await preview.textContent(),/stima configurata/i);
  assert.match(await preview.textContent(),/25%/);
  assert.match(await preview.textContent(),/15/);
  assert.doesNotMatch(await preview.textContent(),/Luce:|96|70|33%/);
  assert.match(await preview.textContent(),/non.*storico|non.*adattiv/i);
  await page.locator('#al9-form [name="p_percent"]').fill('40');
  assert.match(await preview.textContent(),/40%/);
  assert.equal(await page.evaluate(()=>hub.alerts.doc.rules[0].params.percent),25);
  console.log('Legacy recurring preview labels configured estimate and current parameters, no invented amount, no preference write.');
}finally{await browser.close();}
