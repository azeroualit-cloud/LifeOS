import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const src = readFileSync(process.argv[2] || new URL("../worker.mjs", import.meta.url), "utf8").replaceAll("\r\n","\n");
const helper = readFileSync(new URL("../salary-analysis.js",import.meta.url),"utf8").replaceAll("\r\n","\n").trim();
assert.ok(src.includes(helper));
const calc = vm.runInNewContext(helper + "\nsalaryCompetence");
const pay = (date, value, id) => {
  const row = [,date,"",value,"Trade Republic","Stipendio","Entrata","Eseguito"];
  row[19] = id;
  return row;
};
const ordinary = pay("2029-12-10",1000,1), bonus = pay("2029-12-18",600,2), jan = pay("2030-01-10",1200,3);
const run = (today, history=[], rows=[ordinary,bonus,bonus,jan]) =>
  calc(history,rows,today,String,Number,r=>r[5]==="Stipendio");
const dec = run("2029-12-20",[{month:"2029-12",source:"movement",base:600}]);
assert.equal(dec[0].base,1000);
assert.equal(dec[1].base,0);
assert.equal(dec[1].additional,600);
assert.equal(dec[1].partial,true);
assert.equal(run("2029-12-20",[],[bonus,ordinary])[1].additional,600);
assert.equal(run("2029-12-20",[],[bonus])[0].additional,0);
const named = pay("2029-12-12",600,5);
named[2] = "Tredicesima";
assert.equal(run("2029-12-20",[],[named])[0].partial,true);
const full = run("2030-01-10");
assert.equal(full.length,2);
assert.equal(full[1].month,"2029-12");
assert.equal(full[1].base,1200);
assert.equal(full[1].additional,600);
assert.ok(!full[1].partial);
const slip = {month:"2029-12",base:1200,additional:600};
assert.equal(run("2030-01-10",[slip])[1],slip);
assert.equal(run("2029-06-30",[{month:"2029-05",base:900,additional:500}],[pay("2029-06-22",500,4)]).length,1);
const block = src.slice(src.indexOf("  function salaryByReceipt()"),src.indexOf("  const isAutoReserve"));
const extra = {month:"2029-12",competence:"dic 29",source:"Cedolino aggiuntivo",status:"Ricostruito",amount:600};
const reconcile = movements => vm.runInNewContext("let salary,salaryWindow;"+block+";reconciledIncome",{
  payroll:[extra,extra],movements,payslipRows:[["dic 29",1200,,,,600]],dateIso_:String,number_:Number,
  isSalaryMovement:()=>true,key:"2031-02",today:"2031-02",todayDay:"2031-02-01"
});
assert.equal(reconcile([ordinary])["2029-12"],600);
assert.equal(reconcile([ordinary,bonus])["2029-12"],undefined);
if (src.includes("const salPay =")) {
  const html = vm.runInNewContext(src.split("\n").find(l=>l.includes("const salPay =")) + "\nAPP_HTML");
  assert.ok(html.includes("parziale, manca lo stipendio"));
  assert.ok(html.includes("Object.entries(d.lifetime?.reconciledIncome"));
  for (const [,script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(script);
}
console.log("Salary analysis OK");
