import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync(process.argv[2],'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
  for(const width of [320,375,1440,1792]){
    const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
    page.setDefaultTimeout(5000);
    await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());
    await page.goto('https://lifeos.invalid/');
    await page.waitForSelector('.loSummary button');
    await page.evaluate(()=>{
      window.lifeosApplyFinanceCategories({groups:[{name:'Auto e trasporti',items:['Benzina','Assicurazione','Bollo']},{name:'Casa',items:['Affitto','Utenze']}],income:[]});
      const current=todayIso().slice(0,7);
      const month=(n)=>({month:finPrev(current,n),categories:[{name:'Benzina',amount:n===1?300:200},{name:'Assicurazione',amount:50},{name:'Affitto',amount:450},{name:'Vecchia categoria auto',amount:20}]});
      window.groupFixture=[month(1),month(2),month(3),month(4)];
      const old=workerRequest;
      workerRequest=(method,args,...rest)=>method==='getFinanceCategoryPeriod'?Promise.resolve({months:window.groupFixture}):old(method,args,...rest);
      finAvgCache.clear();loTrendLoads.clear();
      setView('overview');
    });
    const card=page.locator('#overview .lo-trend-card');
    const group=card.getByRole('combobox',{name:'Gruppo di spesa'});
    const category=card.getByRole('combobox',{name:'Categoria di spesa'});
    await group.waitFor();
    await group.selectOption({label:'Auto e trasporti'});
    let names=await category.locator('option').allTextContents();
    assert.deepEqual(names,['Scegli una categoria','Assicurazione','Benzina','Bollo']);
    await category.selectOption({label:'Benzina'});
    await card.locator('.lo-trend-chart h3').waitFor();
    assert.match(await card.locator('.lo-trend-chart h3').textContent(),/Benzina/);
    const summary=await card.locator('.lo-trend-context').textContent();
    assert.match(summary,/300/);assert.match(summary,/200/);
    assert.equal(await card.locator('.lo-trend-values').getAttribute('open'),null);
    const dimensions=await card.locator('.lo-trend-filters').evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth,heights:[...el.querySelectorAll('select')].map(s=>s.getBoundingClientRect().height)}));
    assert.ok(dimensions.scroll<=dimensions.width+1,JSON.stringify(dimensions));
    assert.ok(dimensions.heights.every(h=>h>=44),JSON.stringify(dimensions));
    await group.selectOption({label:'Storico non classificato'});
    names=await category.locator('option').allTextContents();
    assert.ok(names.includes('Vecchia categoria auto'));
    await category.selectOption({label:'Vecchia categoria auto'});
    assert.match(await card.locator('.lo-trend-chart h3').textContent(),/Vecchia categoria auto/);
    await group.selectOption({label:'Tutti i gruppi'});
    assert.ok((await category.locator('option').allTextContents()).includes('Affitto'));
    for(const theme of ['dark','light']){
      await page.evaluate(v=>document.documentElement.dataset.theme=v,theme);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    }
    await group.selectOption({label:'Casa'});
    const notice=card.locator('[data-lo-trend-pick="benzina"]');
    await notice.click();
    assert.equal(await group.locator('option:checked').textContent(),'Auto e trasporti');
    assert.equal(await category.inputValue(),'benzina');
    assert.equal(await card.locator('.lo-trend-chart h3').evaluate(el=>document.activeElement===el),true);
    console.log(width,'group drilldown/summary/historical categories, dimensions',dimensions);
    await page.close();
  }
}finally{await browser.close();}
