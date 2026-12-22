import {chromium} from 'playwright';import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';
const html=readFileSync(process.argv[2],'utf8');const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{for(const width of [320,375,1440,1792]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
  await page.evaluate(()=>{const day='2026-12-12';life.selected=day;life.month='2026-12';life.data={...life.data,today:day,shifts:[{day,kind:Object.keys(osShift)[0]}],events:[{day,id:10,title:'Pranzo e note del calendario lunghe',occurrence_status:'open',start_time:'09:30'}],tasks:[]};osPrivate.doc={entries:[{day,time:'10:00',type:'incontro',people:[]},{day,time:'12:00',type:'incontro',people:[]}]};setView('calendar')});
  const cell=page.locator('#calendar .os-day.selected');await cell.waitFor();const paint=page.locator('#calendar .os-paint-personal .et-ic').first(),row=page.locator('#calendar .p99-row .et-ic').first(),month=cell.locator('.c1-pi .et-ic').first();
  for(const theme of ['dark','light']){
    await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    async function style(loc){return loc.evaluate(el=>{const c=getComputedStyle(el),path=getComputedStyle(el.querySelector('path')),r=el.getBoundingClientRect();return {background:c.backgroundColor,color:c.color,border:c.borderColor,radius:parseFloat(c.borderRadius),size:r.width,fill:path.fill,stroke:path.stroke};});}
    const a=await style(paint),b=await style(row),compare=x=>[x.background,x.color,x.border,x.fill,x.stroke];
    assert.deepEqual(compare(a),compare(b));assert.equal(a.fill,'none');assert.equal(a.stroke,a.color);assert.ok(a.radius<a.size/2&&b.radius<b.size/2);
    if(width>=1440){const c=await style(month);assert.deepEqual(compare(b),compare(c));assert.ok(c.radius<c.size/2);}
    assert.match(await cell.getAttribute('aria-label'),/2 eventi personali/);
    assert.equal(await page.locator('#calendar .p99-row').count(),2);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  }
  const color=loc=>loc.evaluate(el=>getComputedStyle(el).backgroundColor);const prior=await color(paint);
  await page.evaluate(()=>document.documentElement.style.setProperty('--lo-et-tint','25%'));
  assert.notEqual(await color(paint),prior);assert.equal(await color(paint),await color(row));if(width>=1440)assert.equal(await color(row),await color(month));
  console.log(width,'shared semantic badges in palette, day detail and desktop month; personal count accessible');await page.close();
}}finally{await browser.close()}
