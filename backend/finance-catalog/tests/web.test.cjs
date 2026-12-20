const assert=require("node:assert/strict");
const fs=require("node:fs");
const {DatabaseSync}=require("node:sqlite");
const { chromium }=require(process.env.LIFEOS_PLAYWRIGHT || "playwright");
const html=fs.readFileSync(process.argv[2]||"lifeos-finance-catalog/web-qa.html","utf8");
(async()=>{
  const {seedCatalog}=await import("../compat.mjs");
  const {createCatalogStore}=await import("../store.mjs");
  const seed=seedCatalog([
    {id:"food",kind:"expense",label:"Cibo",items:[{id:"grocery",label:"Alimentari",legacy:"Alimentari"}]},
    {id:"other",kind:"expense",label:"Altro",items:[{id:"alt",label:"Altro",legacy:"Altro"},{id:"people",label:"Persone",legacy:"Persone"}]},
    {id:"income",kind:"income",label:"Entrate",items:[{id:"salary",label:"Stipendio",legacy:"Stipendio",role:"salary"}]},
  ],[{id:"conad",phrase:"Conad",categoryId:"grocery"},{id:"gift",phrase:"regalo",categoryId:"people"}]);
  const browser=await chromium.launch({executablePath:process.env.LIFEOS_CHROMIUM,args:["--no-sandbox"]});
  try {
    for(const width of [1440,375]){
      const page=await browser.newPage({viewport:{width,height:900}});
      const errors=[];const intercepted=[];
      page.setDefaultTimeout(5000);
      page.on("pageerror",error=>errors.push(error.message));
      await page.addInitScript(()=>{
        localStorage.setItem("lifeos:release-notes:web-ui-2026-12-20","1");
        const now = new Date(), d = new Date(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()));
        d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7));
        const first=Date.UTC(d.getUTCFullYear(),0,1);
        localStorage.setItem("lo-weekly-seen",d.getUTCFullYear()+"-W"+String(Math.ceil(((d-first)/864e5+1)/7)).padStart(2,"0"));
      });
      await page.route("**/*",route=>{
        const url=new URL(route.request().url()),p=url.pathname;
        if(url.hostname!=="lifeos.test"){intercepted.push(url.hostname);return route.abort();}
        if(route.request().isNavigationRequest())return route.fulfill({body:html,contentType:"text/html"});
        if(p.endsWith("getLifeData"))return route.fulfill({json:{today:"2026-12-20",shifts:[],events:[],tasks:[],categories:[],routines:[]}});
        if(p.endsWith("getSettings"))return route.fulfill({json:{doc:{version:2,weekly:{enabled:false}}}});
        return route.fulfill({json:{}});
      });
      const sql=new DatabaseSync(":memory:");
      sql.exec("CREATE TABLE web_settings(key TEXT PRIMARY KEY,doc TEXT NOT NULL,modified INTEGER NOT NULL); CREATE TABLE movements(category TEXT); INSERT INTO movements VALUES ('Alimentari'),('Persone');");
      const db={prepare(q){return {bind(...args){const stmt=sql.prepare(q);return {first:async()=>stmt.get(...args),run:async()=>stmt.run(...args)};}};}};
      const store=createCatalogStore(db,seed);
      await page.exposeBinding("financeStageRPC",(_,method,...args)=>store[method](...args));
      await page.goto("http://lifeos.test/");
      await page.evaluate(()=>{
        const io=Object.fromEntries(["read","preview","commit","undo"].map(key=>[key,(...args)=>window.financeStageRPC(key,...args)]));
        window.lifeOSSharedFinancePreview.mount(io);
        setView("admin");
      });
      const stage=page.locator("#finance-catalog-stage"),st=stage.getByRole("status");
      await st.getByText("Catalogo caricato.",{exact:true}).waitFor();
      const select=key=>stage.locator("select[name="+key+"]");
      const set=async(entry,action)=>{
        await select("entry").selectOption(entry);
        await select("action").selectOption(action);
      };
      const save=async revision=>{
        await stage.getByRole("button",{name:"Verifica impatto"}).click();
        await st.getByText(/Movimenti riscritti: 0/).waitFor();
        assert.equal((await store.read()).revision,revision);
        await stage.getByRole("button",{name:"Conferma modifica"}).click();
        await st.getByText(/Catalogo aggiornato/).waitFor();
        assert.equal((await store.read()).revision,revision+1);
      };
      await set("grocery","rename");await stage.locator('input[name=label]').fill("Spesa");await save(0);
      await set("grocery","move");await select("group").selectOption("other");await save(1);
      await set("people","archive");await save(2);
      await stage.getByRole("button",{name:"Annulla ultima modifica"}).click();
      await st.getByText(/Versione precedente ripristinata/).waitFor();
      assert.equal((await store.read()).doc.categories.find(x=>x.id==="people").active,true);
      await set("people","archive");await save(4);
      assert.deepEqual(sql.prepare("SELECT category FROM movements ORDER BY rowid").all().map(row=>row.category),["Alimentari","Persone"]);
      await page.evaluate(seed=>{
        if(window.lifeOSSharedFinancePreview.use({revision:1,doc:seed}))throw Error("Stale response applied.");
        setView("overview");
      },seed);
      await page.getByRole("button",{name:"Nuova spesa",exact:true}).click();
      const f=page.locator("#entry-form"),sel=f.locator('select[name="category"]'), merchant=f.locator('input[name="name"]');
      await f.waitFor();
      assert.equal(await sel.inputValue(),"");
      assert.equal(await sel.locator('option[value="Persone"]').count(),0);
      await merchant.fill("Conad");
      assert.equal(await sel.inputValue(),"Alimentari");
      assert.equal(await sel.locator('option[value="Alimentari"]').innerText(),"Spesa");
      assert.equal(await sel.locator('option[value="Alimentari"]').evaluate(o=>o.parentElement.label),"Altro");
      await merchant.fill("regalo");
      assert.equal(await sel.inputValue(),"");
      assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('select[name=category] option')].map(o=>o.value)),["","Alimentari","Altro"]);
      assert.deepEqual(await page.evaluate(()=>{const h=document.createElement("select");h.innerHTML=shortCategoryOptionsHtml("Persone");return [h.value,h.selectedOptions[0].parentElement===h,h.selectedOptions[0].dataset.area];}),["Persone",true,"Storico"]);
      await merchant.fill("Conad");
      assert.equal(await sel.inputValue(),"Alimentari");
      const manual=f.locator('.lo-subpills .ff-pill[data-v="Altro"]');
      await manual.click();
      await merchant.fill("Conad supermercato");
      assert.equal(await sel.inputValue(),"Altro");
      assert.deepEqual(errors,[]);
      assert(intercepted.every(host=>host==="api.open-meteo.com"));
      await page.close();
    }
    console.log("Admin preview/commit/undo + actual Nuova spesa modal at 1440/375 CSS px: stable key, historical option, stale snapshot and manual override. No production requests.");
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1)});
