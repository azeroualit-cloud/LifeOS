import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const folder=new URL('../local-preview/',import.meta.url);
try{
 for(const width of [1366,390]){
  const p=await browser.newPage({viewport:{width,height:844}});
  p.setDefaultTimeout(3000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('external request')});
  await p.goto(new URL('index.html',folder).href);
  await p.waitForSelector('.loSummary button');
  assert.equal(await p.evaluate(()=>lifeOSLocalMode.mode),'demo');
  const nav=await p.locator('.nav [data-view]').evaluateAll(nodes=>nodes.map(el=>el.dataset.view));
  for(let id=1;id<=19;id++){
   await p.selectOption('#preview-tools select',String(id));
   await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))); if(errors.length)console.log(id,errors);
   assert.equal(await p.getAttribute('html','data-preview'),String(id));
   if([11,12,14,15,16,17,19].includes(id))assert.equal(await p.locator('.loSummary .preview-art').count(),4,'style '+id);
  }
  await p.selectOption('#preview-tools select','0');
  await p.screenshot({path:'web/local-preview/dashboard-'+width+'.png'});
  const nutrition=p.locator('.nav [data-view=nutrition]');
  if(await nutrition.isVisible())await nutrition.click();
  else await p.evaluate(()=>setView('nutrition'));
  const dose=p.locator('[data-n98-qedit]');
  await dose.first().waitFor();
  const values=()=>p.locator('.n3-pill:is([data-n3-go=magnesium],[data-n3-go=potassium]) b').allTextContents();
  assert.deepEqual(await values(),['38%','41%']);
  await dose.first().click();
  await p.locator('[data-n98-qin]').fill('3');
  await p.locator('[data-n98-qin]').press('Enter');
  await p.waitForSelector('[data-n98-qedit]:has-text("3 capsule")');
  assert.equal(await dose.count(),1);
  assert.deepEqual(await values(),['57%','62%']);
  assert.deepEqual(await p.evaluate(()=>[fd.entries[0].grams,fd.entries[0].ml]),[null,null]);
  await p.screenshot({path:'web/local-preview/diario-'+width+'.png',fullPage:true});
  for(const name of nav){
    await p.evaluate(v=>setView(v),name);
    await p.waitForTimeout(120);
    const detail=await p.evaluate(()=>[state.view,document.documentElement.scrollWidth,document.querySelector('.view.active')?.innerText?.slice(0,40)]);
    assert.equal(detail[0],name);assert.equal(detail[1],width,name);assert.ok(detail[2],name);
  }
  await p.locator('#preview-tools a[href*="prova=capsule"]').click();
  await p.waitForURL(/prova=capsule/);
  await dose.first().waitFor();
  assert.deepEqual(await values(),['20%','15%']);
  const initialId=await p.evaluate(()=>fd.entries[0].id);
  const checkTarget=async locator=>{
    const box=await locator.boundingBox();
    console.log(width,'dose control',box.width,box.height);
    // Chromium can report 43.99994 for 44 CSS pixels during a translation.
    assert.ok(await locator.evaluate(el=>el.offsetHeight>=44 && el.offsetWidth>=44));
    assert.ok(box.height>=43.99 && box.width>=43.99);
    assert.ok(box.x>=0 && box.x+box.width<=width);
  };
  await checkTarget(dose.first());
  await dose.first().click();
  await checkTarget(p.locator('[data-n98-qin]'));
  await p.locator('[data-n98-qin]').fill('3');
  await p.locator('[data-n98-qin]').press('Enter');
  await p.waitForSelector('[data-n98-qedit]:has-text("3 capsule")');
  assert.deepEqual(await values(),['30%','23%']);
  assert.deepEqual(await p.evaluate(()=>fd.entries.map(({id,grams,ml,app})=>[
    id,grams,ml,app.nutrientValues.magnesium.amount,app.nutrientValues.potassium.amount
  ])),[[initialId,null,null,105,315]]);
  await p.evaluate(()=>document.querySelector('[data-n98-qedit]').scrollIntoView({block:'center',behavior:'instant'}));
  await p.waitForTimeout(550);
  await p.screenshot({path:'web/local-preview/capsule-'+width+'.png',animations:'disabled'});
  await p.goto(new URL('original.html',folder).href);
  await p.waitForSelector('.loSummary button');
  await p.screenshot({path:'web/local-preview/original-'+width+'.png'});
  await p.evaluate(()=>setView('nutrition'));
  await dose.first().waitFor();
  assert.deepEqual(await values(),['43%','35%']);
  assert.deepEqual(errors,[]);
  console.log(width,nav.length,'sections, 19 options, dose change and baseline OK');
  await p.close();
 }
} finally {await browser.close()}
