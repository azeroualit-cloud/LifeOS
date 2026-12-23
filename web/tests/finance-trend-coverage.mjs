import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync(process.argv[2],'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
  for(const width of [375,1440]){
    const page=await browser.newPage({viewport:{width,height:900}});
    await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());
    await page.goto('https://lifeos.invalid/');
    await page.waitForSelector('.loSummary button');
    await page.evaluate(()=>{
      window.lifeosApplyFinanceCategories({groups:[{name:'Auto',items:['Benzina','Assicurazione']},{name:'Casa',items:['Affitto']}],income:[]});
      const current=todayIso().slice(0,7);
      const month=(n,categories)=>({month:finPrev(current,n),categories});
      // Every closed month has other recorded spending. No explicit fuel
      // value for month -2, and no known coverage for that category.
      window.fixture=[
        month(1,[{name:'Affitto',amount:450},{name:'Benzina',amount:220}]),
        month(2,[{name:'Affitto',amount:450}]),
        month(3,[{name:'Affitto',amount:450},{name:'Benzina',amount:210}]),
        month(4,[{name:'Affitto',amount:450},{name:'Benzina',amount:225}]),
        month(5,[{name:'Affitto',amount:450},{name:'Benzina',amount:0}]),
      ];
      window.fixtureMonths={missing:finPrev(current,2),zero:finPrev(current,5)};
      const old=workerRequest;
      workerRequest=(method,args,...rest)=>method==='getFinanceCategoryPeriod'?Promise.resolve({months:window.fixture}):old(method,args,...rest);
      finAvgCache.clear();loTrendLoads.clear();setView('overview');
    });
    const card=page.locator('#overview .lo-trend-card');
    const category=card.getByRole('combobox',{name:'Categoria di spesa'});
    await category.waitFor();
    assert.equal(await card.locator('[data-lo-trend-pick="benzina"]').count(),0,'No invented fuel anomaly from missing category');
    await category.selectOption({label:'Benzina'});
    const bars=await card.locator('.lo-trend-bar').evaluateAll(nodes=>nodes.map(el=>({kind:el.dataset.kind,label:el.getAttribute('aria-label')})));
    assert.equal(bars.at(-2).kind,'missing','Absent category must not be a known zero');
    assert.match(bars.at(-2).label,/Nessun dato/);
    assert.equal(bars.at(-5).kind,'closed','Explicit zero remains known');
    assert.match(bars.at(-5).label,/[0]/);
    assert.equal(await card.locator('.lo-trend-context').count(),0,'No comparison across missing category month');
    const decisions=await page.evaluate(()=>{
      const now='2026-07';
      const row=(month,amount)=>({month,categories:[{name:'Benzina',amount}]});
      const decision=amount=>loTrendModel([row('2026-06',amount),row('2026-05',210),row('2026-04',225)],now,now,['Benzina']).focused.map(r=>r.name);
      return [decision(220),decision(300)];
    });
    assert.deepEqual(decisions,[[],['benzina']]);
    await page.close();
  }
}finally{await browser.close();}
