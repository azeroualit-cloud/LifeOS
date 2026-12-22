import {chromium} from 'playwright';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
 for(const width of [390,1366]){
  const page=await browser.newPage({viewport:{width,height:940}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(3800);
  await page.goto(pathToFileURL(process.argv[2]).href);
  await page.waitForSelector('.loSummary button');
  await page.waitForTimeout(3200);
  const style=()=>page.evaluate(()=>{
    const css=s=>getComputedStyle(document.querySelector(s));
    return [css('.d-sub').color,css('.loSummary button').backgroundImage,css('.d-todo').backgroundImage,
      css('.sidebar .nav').backdropFilter,document.querySelectorAll('.loSummary .preview-art').length];
  });
  const active=await style();
  console.log(width,active,await page.evaluate(()=>[document.querySelector('.w9-ban b')?.textContent,document.documentElement.scrollWidth,document.querySelectorAll('.top .lo-tool-control').length]));
  await page.screenshot({path:'web/local-preview/scelte-'+width+'.png'});
  await page.click('#preview-tools [data-side=before]');
  const base=await style();
  await page.screenshot({path:'web/local-preview/prima-'+width+'.png'});
  console.log('before',base);
  assert.equal(base[4],0);
  for(let i=0;i<5;i++)assert.notEqual(active[i],base[i],String(i));
  await page.click('#preview-tools [data-side=after]');
  await page.waitForSelector('tegaki-renderer');
  assert.equal(await page.getAttribute('tegaki-renderer','speed'),'1.6');
  await page.click('#pv-replay');
  await page.locator('#pv-color input').evaluate(el=>{el.value='#ff0000';el.dispatchEvent(new Event('input'))});
  assert.notEqual((await style())[1],active[1]);
  await page.click('#pv-auto');
  assert.equal((await style())[1],active[1]);
  if(width===390){
    await page.selectOption('#preview-tools select','7');
    await page.click('#pv-jump');
    await page.locator('#preview-compare').waitFor();
    await page.click('#preview-compare [data-side=before]');
    assert.equal((await style())[2],base[2]);
    await page.click('#preview-compare [data-side=after]');
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.d-todo')).backgroundImage.includes('repeating'));
    await page.evaluate(()=>document.querySelector('#preview-tools').scrollIntoView({block:'start',behavior:'instant'}));
    await page.selectOption('#preview-tools select','20');
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForSelector('tegaki-renderer',{state:'detached'});
  assert.equal(await page.locator('#pv-replay').isVisible(),false);
  for(let i=1;i<=19;i++){
    await page.selectOption('#preview-tools select',String(i));
    assert.ok((await page.locator('#preview-tools p').textContent()).length>25);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  assert.deepEqual(errors,[]);
  await page.close();
 }
}finally{await browser.close()}
