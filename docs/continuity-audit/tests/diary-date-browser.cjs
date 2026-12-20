const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const [beforePath, afterPath] = process.argv.slice(2);
const payload = path => fs.readFileSync(path, "utf8");

async function scenario(browser, html, outdatedResponse, viewport) {
  const page = await browser.newPage({ viewport, locale: "it-IT", reducedMotion: "reduce" });
  page.setDefaultTimeout(4500);
  try {
    await page.addInitScript(() => localStorage.setItem("lifeos:release-notes:web-ui-2026-12-20","1"));
    await page.route("**/*", route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: "text/html", body: html })
      : route.fulfill({ status: 503, body: "Offline test" }));
    await page.goto("http://lifeos.test/");
    await page.evaluate(() => {
      lifeOSLocalMode.demo();
      const today = fdRomeDay(), yesterday = fdShift(today, -1), prior = fdShift(today, -2);
      const test = globalThis.testDiary = { today, yesterday, prior, waiting: [] };
      const entry = day => ({id: day, name: "Sintetico " + day, grams: 100, kcal: 250,
        at: day + "T12:00:00+01:00", app: { nutrientValues: { magnesium: 95 } }});
      test.resolve = (day, error) => {
        const slot = test.waiting.findLast(request => request.day === day && !request.done);
        if (!slot) return false;
        slot.done = true;
        if (error) slot.reject(new Error("Errore di rete simulato"));
        else slot.resolve({ entries: [entry(day)] });
        return true;
      };
      nb.foods = [];
      nb.bloom = {items:[], collections:[], groups:[], tags:[], types:[]};
      Object.assign(fd, {day:today, entries:[entry(today)], loading:false,
        week:{from:fdMonday(today),totals:{}}});
      Object.assign(n98, {view:"oggi", usage:{}, stacks:[]});
      workerRequest = async (method, args) => {
        if (method === "listFoodDiaryDays" && args[0] === args[1]) {
          return new Promise((resolve, reject) => test.waiting.push({day:args[0],resolve,reject}));
        }
        if (method === "listFoods") return { foods:[] };
        if (method === "getBloom") return nb.bloom;
        return { entries:[] };
      };
      setView("nutrition");
    });
    const nut = page.locator("#nutrition");
    const previous = nut.getByRole("button", {name:"Giorno precedente",exact:true});
    const diary = nut.getByRole("region", {name:"Diario alimentare"});
    const dates = await page.evaluate(() => {
      const { today, yesterday, prior } = testDiary;
      return { today, yesterday, prior };
    });
    await diary.getByText("Sintetico " + dates.today).waitFor();
    await page.evaluate(() => {
      testDiary.resolve(testDiary.today, false);
    });
    await page.waitForFunction(() => !fd.loading);
    await page.evaluate(() => { testDiary.waiting.length = 0; });
    await previous.click();
    assert.equal(await nut.locator(".n98-date b").innerText(), "Ieri");
    await previous.click();
    assert.notEqual(await nut.locator(".n98-date b").innerText(), "Ieri");
    const requests = await page.evaluate(() => testDiary.waiting.map(request => request.day));
    if (outdatedResponse === "baseline") {
      assert.deepEqual(requests,[dates.yesterday]);
      await page.evaluate(() => testDiary.resolve(testDiary.yesterday, false));
      await diary.getByText("Sintetico " + dates.yesterday).waitFor();
      console.log("RED: the unpatched browser shows yesterday's entry under the earlier date");
      return;
    }
    assert.deepEqual(requests,[dates.yesterday,dates.prior]);
    const resolve = (date,error) => page.evaluate(([day,fails]) => testDiary.resolve(day,fails),[date,error]);
    if (outdatedResponse === "first") {
      assert(await resolve(dates.yesterday, false));
      await nut.getByText("Caricamento del diario…").waitFor();
      assert.equal(await diary.getByText("Sintetico " + dates.yesterday).count(),0);
    }
    assert(await resolve(dates.prior, false));
    await diary.getByText("Sintetico " + dates.prior).waitFor();
    if (outdatedResponse !== "first") assert(await resolve(dates.yesterday, outdatedResponse === "error"));
    assert.deepEqual(await page.evaluate(() => ({day:fd.day, id:fd.entries[0].id, error:fd.error, loading:fd.loading})),
      {day:dates.prior,id:dates.prior,error:"",loading:false});
    assert.equal(await diary.getByText("Sintetico " + dates.yesterday).count(),0);
    // A real click must reload the intermediate date after the two in-flight requests.
    await nut.getByRole("button",{name:"Giorno successivo",exact:true}).click();
    assert(await resolve(dates.yesterday, false));
    await diary.getByText("Sintetico " + dates.yesterday).waitFor();
    assert.equal(await nut.locator(".n98-date b").innerText(),"Ieri");
    console.log("GREEN: browser " + viewport.width + "px, stale response " + outdatedResponse + ", return navigation");
  } finally { await page.close(); }
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || undefined, args:["--no-sandbox"]});
  try {
    await scenario(browser,payload(beforePath),"baseline",{width:1440,height:940});
    for (const width of [375,1440]) {
      for (const mode of ["first","last","error"]) await scenario(browser,payload(afterPath),mode,{width,height:940});
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
