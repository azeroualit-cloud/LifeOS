const assert=require("node:assert/strict");
const fs=require("node:fs");
const { chromium }=require(process.env.LIFEOS_PLAYWRIGHT || "playwright");
const mode=process.env.BASELINE?"prima":"pilot";
if (!process.argv[2]) throw Error("Pass the authorized baseline or generated pilot HTML path.");
const html=fs.readFileSync(process.argv[2],"utf8");
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.LIFEOS_CHROMIUM,args:["--no-sandbox"]});
  try {
    const today=new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Rome"});
    const current=today.slice(0,7);
    function prev(key,n=1) {
      const [y,m]=key.split("-").map(Number);
      return new Date(Date.UTC(y,m-1-n,1)).toISOString().slice(0,7);
    }
    const previous=prev(current);
    const sample={today,shifts:[],events:[],tasks:[],categories:[{key:"action",label:"Attività"}],routines:[]};
    const categories=(since,values)=>({month:prev(current,since),categories:values.map(([name,amount])=>({name,amount}))});
    const monthly=[
      categories(0,[["Alimentari",9999],["Auto",12],["Casa",70]]),
      categories(1,[["Alimentari",325],["Auto",12],["Casa",70],["Progetto artigianale",55],["Caffè",15]]),
      ...[2,3,4].map(n=>categories(n,[["Alimentari",100],["Auto",95],["Casa",70],["Caffè",2]])),
      categories(5,[]),
    ];
    for(const width of [1792,375,320]) {
      const narrow=width<500;
      const page=await browser.newPage({viewport:{width,height:900},hasTouch:narrow,isMobile:narrow});
      const errors=[];
      let categoryRequests=0,writes=0;
      page.setDefaultTimeout(4500);
      page.on("pageerror",error=>errors.push(error.message));
      await page.route("**/*",route=>{
        const url=new URL(route.request().url()), p=url.pathname;
        if(url.hostname!=="lifeos.test")return route.abort();
        if(route.request().isNavigationRequest())return route.fulfill({body:html,contentType:"text/html"});
        if(/saveTransaction|editMovement|classifyMovement|deleteMovement/.test(p)){writes++;return route.fulfill({status:403,body:"Synthetic fixture is read only"});}
        if(p.endsWith("getFinanceCategoryOptions"))return route.fulfill({json:["Alimentari","Auto","Casa","Altro"]});
        if(p.endsWith("getLifeData"))return route.fulfill({json:sample});
        if(p.endsWith("getFinanceCategoryPeriod")){
          categoryRequests++;
          const [key,count]=route.request().postDataJSON()||[];
          assert.equal(count,12);
          const slots=Array.from({length:12},(_,i)=>prev(key,11-i));
          return route.fulfill({json:{months:slots.map(m=>monthly.find(r=>r.month===m)||{month:m,categories:[]})}});
        }
        if(/getFinance(Overview|Data)$/.test(p)){
          const [year,month]=route.request().postDataJSON()||[];
          return route.fulfill({json:{year,month,key:year+"-"+String(month).padStart(2,"0"),summary:{monthlyRemaining:124.50,budget:600,monthlyCommitted:140,monthlySalary:1000,monthlySpent:200},transactions:[],months:[],annual:[]}});
        }
        if(p.endsWith("getSettings"))return route.fulfill({json:{doc:{version:2,weekly:{enabled:false}}}});
        if(p.endsWith("listFoodDiaryDays"))return route.fulfill({json:{entries:[]}});
        if(/list|search/.test(p))return route.fulfill({json:[]});
        return route.fulfill({json:{}});
      });
      await page.goto("http://lifeos.test/");
      const notes=page.getByRole("dialog",{name:"Novità di LifeOS"});
      await notes.waitFor();
      await page.keyboard.press("Escape");
      await notes.waitFor({state:"hidden"});
      await page.evaluate(()=>setView("overview"));
      const card=page.locator(".lo-trend-card");
      await card.getByRole("heading",{name:mode==="prima"?"Spese da tenere d’occhio":"Andamento per categoria"}).waitFor();
      if(mode==="pilot") { const heading=await card.getByRole("heading",{name:"Andamento per categoria"}).evaluate(el=>[parseFloat(getComputedStyle(el).fontSize),parseFloat(getComputedStyle(el).fontWeight)]); assert(heading[0]>=16 && heading[1]>=600, JSON.stringify(heading)); }
      const names=await card.locator(".lo-trend-notice strong").allTextContents();
      assert.deepEqual(names,["Alimentari","Auto","Progetto artigianale"]);
      assert.match(await card.locator("[data-lo-trend-summary]").textContent(),/\+225,00\s*€/);
      assert.match(await card.locator("[data-lo-trend-summary]").textContent(),/−83,00\s*€/);
      assert.doesNotMatch(await card.locator("[data-lo-trend-summary]").textContent(),/9999|9\.999|Caffè|Casa/);
      const monthName=new Date(previous+"-15T12:00:00Z").toLocaleDateString("it-IT",{month:"long",year:"numeric",timeZone:"UTC"});
      assert.match(await card.locator("[data-lo-trend-summary]").textContent(),new RegExp(monthName));
      assert.equal(await card.locator(".lo-trend-legacy").evaluate(el=>el.open),false);
      await page.getByRole("heading",{name:"Piani e messo da parte"}).waitFor();
      if(mode==="prima"){
        assert.equal(await card.locator("figure").count(),0);
        await card.getByRole("button",{name:/^Alimentari/}).click();
      }else{
        assert.equal(await card.locator(".lo-pilot-changes").evaluate(el=>el.open),false);
        await card.getByText("+225,00 €",{exact:true}).filter({visible:true}).waitFor();
        assert.equal(await card.getByRole("button",{name:"Nuova spesa",exact:true}).count(),1);
      }
      await card.getByRole("heading",{name:"Alimentari: andamento mensile"}).waitFor();
      assert.equal(await card.locator(".lo-trend-bar").count(),6);
      assert.equal(await card.locator(".lo-trend-bar[data-kind=partial]").count(),0);
      if(process.env.SCREENS && width!==320){
        await page.mouse.move(0,0); await card.screenshot({path:`${__dirname}/${mode}-trend-${width}.png`});
      }
      if(mode==="prima")await card.getByText("Escluso dal grafico e dal confronto.",{exact:false}).waitFor();
      assert.ok(await card.locator(".lo-trend-bar[data-kind=missing]").count()>=1);
      await card.getByText("Importi per mese · 12 mesi",{exact:true}).click();
      assert.match(await card.locator(".lo-trend-values dl").textContent(),/9\.999,00/);
      await card.getByText("Escluso dal grafico e dal confronto.",{exact:false}).waitFor();
      const picker=card.getByRole("combobox",{name:"Categoria di spesa"});
      await picker.selectOption("caffè");
      await card.getByRole("heading",{name:"Caffè: andamento mensile"}).waitFor();
      await picker.selectOption("dentista");
      await card.getByRole("heading",{name:"Dentista: andamento mensile"}).waitFor();
      await card.getByText("Dettaglio spese e medie",{exact:true}).click();
      await card.getByRole("heading",{name:"Spese per categoria, media mensile"}).waitFor();
      assert.equal(categoryRequests,1);
      await card.getByText("Dettaglio spese e medie",{exact:true}).click();
      await picker.selectOption("alimentari");
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      if(mode==="pilot"){
        const cta=card.getByRole("button",{name:"Nuova spesa",exact:true});
        assert(await cta.evaluate(el=>el.clientHeight>=44));
        await cta.click();
      }else{
        // Invoke the exact existing editor for comparison; only Pilot adds a local action.
        await page.evaluate(()=>openTransaction("Spesa"));
      }
      const form=page.locator("#entry-form");
      await form.waitFor();
      const amount=form.locator('input[name="amount"]');
      const name=form.locator('input[name="name"]');
      assert.equal(await form.locator('select[name="type"]').inputValue(),"Spesa");
      assert.equal(await amount.getAttribute("inputmode"),"decimal");
      await form.getByRole("button",{name:"Salva",exact:true}).click();
      await form.getByText("Inserisci l’importo.",{exact:true}).waitFor();
      assert.equal(await amount.getAttribute("aria-invalid"),"true");
      await amount.fill("24.90"); await name.fill("Quaderno per il lavoro");
      await form.getByText("Inserisci l’importo.",{exact:true}).waitFor({state:"detached"});
      if(process.env.SCREENS && width!==320){
        const dialog=page.locator("#dialog .modal");
        await dialog.screenshot({path:`${__dirname}/${mode}-spesa-${width}.png`});
      }
      await page.locator('#dialog [data-close][aria-label="Chiudi"]').click();
      await form.waitFor({state:"hidden"});
      assert.equal(writes,0);
      assert.equal(await page.evaluate(()=>state.data.summary.monthlyRemaining),124.50);
      await page.evaluate(()=>{state.assetsVisible=false;render();});
      await card.getByText("Mostra gli importi per vedere variazioni e grafici.",{exact:true}).waitFor();
      assert.equal(await card.getByRole("combobox").count(),0);
      assert.doesNotMatch(await card.textContent(),/225|9\.999|Alimentari/);
      const outOfRange=await page.evaluate(()=>{
        const sparse=loTrendModel([{month:"2026-03",categories:[]}],"2026-03","2026-04",["Auto"]);
        return [sparse.reference,sparse.focused.length,sparse.history.size];
      });
      assert.deepEqual(outOfRange,[null,0,0]);
      assert.deepEqual(errors,[]);
      await page.close();
    }
    console.log("Finance expense trends: one shared report, ranking in € using closed months, free category selection, explicit partial/missing data, expandable detail, privacy, 1792/375/320, expense form and read-only fixture passed");
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exit(1)});
