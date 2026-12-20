const assert=require("node:assert/strict");
const fs=require("node:fs");
const {mkdtemp,rm}=require("node:fs/promises");
const {tmpdir}=require("node:os");
const {join}=require("node:path");
const { chromium }=require(process.env.LIFEOS_PLAYWRIGHT || "playwright");
const html=fs.readFileSync(process.argv[2]||"lifeos-finance-catalog/web-qa.html","utf8");
(async()=>{
  const {startStage}=await import("./stage-server.mjs");
  const {testSeed}=await import("./fixtures.mjs");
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
      const directory=await mkdtemp(join(tmpdir(),"lifeos-fc-browser-"));
      const server=await startStage({directory,html,seed:testSeed()});
      try{
      await page.context().addCookies([{name:"lifeos_stage",value:server.secret,url:server.origin,httpOnly:true,sameSite:"Strict"}]);
      await page.route("**/*",route=>{
        const url=new URL(route.request().url());
        if(url.origin!==server.origin){intercepted.push(url.hostname);return route.abort();}
        return route.continue();
      });
      const read=async()=>await (await fetch(server.origin+"/api/finance-catalog-stage",{
        method:"POST",headers:{origin:server.origin,cookie:server.session,"content-type":"application/json"},body:'["read"]'
      })).json().then(x=>x.data);
      const initial=(await read()).doc;
      await page.goto(server.origin+"/");
      await page.evaluate(()=>setView("admin"));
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
        assert.equal((await read()).revision,revision);
        await stage.getByRole("button",{name:"Conferma modifica"}).click();
        await st.getByText(/Catalogo aggiornato/).waitFor();
        assert.equal((await read()).revision,revision+1);
      };
      await set("grocery","rename");await stage.locator('input[name=label]').fill("Spesa");await save(0);
      await set("grocery","move");await select("group").selectOption("other");await save(1);
      await set("people","archive");await save(2);
      await stage.getByRole("button",{name:"Annulla ultima modifica"}).click();
      await st.getByText(/Versione precedente ripristinata/).waitFor();
      assert.equal((await read()).doc.categories.find(x=>x.id==="people").active,true);
      await set("people","archive");await save(4);
      await select("action").selectOption("addGroup");
      await stage.locator('input[name=label]').fill("Trasporti prova");await save(5);
      const newGroup=(await read()).doc.groups.find(g=>g.label==="Trasporti prova");
      await select("action").selectOption("add");await select("group").selectOption(newGroup.id);
      await stage.locator('input[name=label]').fill("Treno prova");await save(6);
      const newCategory=(await read()).doc.categories.find(c=>c.label==="Treno prova");
      await select("action").selectOption("setRule");
      await stage.locator('input[name=phrase]').fill("Trenitalia");
      await select("ruleCategory").selectOption(newCategory.id);await save(7);
      const rule=(await read()).doc.rules.find(r=>r.phrase==="Trenitalia");
      assert.equal(rule.categoryId,newCategory.id);
      await select("action").selectOption("removeRule");await select("rule").selectOption("gift");await save(8);
      assert.equal((await read()).doc.rules.some(r=>r.id==="gift"),false);
      assert.deepEqual(server.rows(),["Alimentari","Persone"]);
      await page.evaluate(seed=>{
        if(window.lifeOSSharedFinancePreview.use({revision:1,doc:seed}))throw Error("Stale response applied.");
        setView("overview");
      },initial);
      await page.getByRole("button",{name:"Nuova spesa",exact:true}).click();
      const f=page.locator("#entry-form"),sel=f.locator('select[name="category"]'), merchant=f.locator('input[name="name"]');
      await f.waitFor();
      await f.locator(".ff-cats").waitFor({state:"attached"});
      assert.equal(await sel.inputValue(),"");
      assert.equal(await sel.locator('option[value="Persone"]').count(),0);
      const typeAndWait=async(text,value)=>{
        await merchant.fill(text);
        await page.waitForFunction(expected=>document.querySelector('#entry-form select[name="category"]')?.value===expected,value);
      };
      await typeAndWait("Conad","Alimentari");
      assert.equal(await sel.locator('option[value="Alimentari"]').innerText(),"Spesa");
      assert.equal(await sel.locator('option[value="Alimentari"]').evaluate(o=>o.parentElement.label),"Altro");
      await typeAndWait("regalo","");
      assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('select[name=category] option')].map(o=>o.value)),["","Alimentari","Altro","Treno prova"]);
      assert.deepEqual(await page.evaluate(()=>{const h=document.createElement("select");h.innerHTML=shortCategoryOptionsHtml("Persone");return [h.value,h.selectedOptions[0].parentElement===h,h.selectedOptions[0].dataset.area];}),["Persone",true,"Storico"]);
      await typeAndWait("Coop","Alimentari");
      await typeAndWait("Trenitalia","Treno prova");
      await typeAndWait("Conad","Alimentari");
      const manual=f.locator('.lo-subpills .ff-pill[data-v="Altro"]');
      await manual.click();
      await typeAndWait("Conad supermercato","Altro");
      assert.deepEqual(errors,[]);
      assert(intercepted.every(host=>host==="api.open-meteo.com"));
      }finally{await page.close();await server.close();await rm(directory,{force:true,recursive:true});}
    }
    console.log("Admin groups, categories, rules, preview/commit/undo + actual Nuova spesa modal at 1440/375 CSS px: stable key, historical option, stale snapshot and manual override. Real localhost HTTP on isolated SQLite; no production requests.");
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1)});
