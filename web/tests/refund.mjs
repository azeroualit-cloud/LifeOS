import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ui = vm.runInNewContext(readFileSync(new URL("../refund.js", import.meta.url), "utf8") + "\n;({submitRefund,isRefund})");
for (const path of process.argv.slice(2).length ? process.argv.slice(2) : [new URL("../worker.mjs", import.meta.url)]) {
  const source = readFileSync(path, "utf8");
  function fn(name) {
    const start = source.indexOf("function " + name + "(");
    assert.ok(start >= 0);
    return source.slice(start,source.indexOf("\n}",start)+2);
  }
  const scope = {__name:f=>f, SAVINGS_CATEGORIES:["Dentista"],hasUtilityBill:()=>false};
  const {validate,budget} = vm.runInNewContext(["validatedBudgetPolicy","monthlyBudgetAmounts","octoberAdvanceReconciliation"].map(fn).join("\n")+
    "\n;({validate:validatedBudgetPolicy,budget:monthlyBudgetAmounts})",scope);
  const day = "2026-03-10";
  const calc = (type,category,treatment) => {
    const row = [,day,"Esempio",70,"Trade Republic",category,type==="Rimborso"?"Spesa":type,"Eseguito"];
    row[19]=1;
    return budget({salary:1000, rent:0, recurring:[],movements:[row],month:"2026-03",todayDay:day,
      extraPlan:{budgetPolicies:[{movement_source_row:1,treatment}]}}).monthlyRemaining;
  };
  for (const [type,category] of [["Rimborso","Dentista"],["Entrata","Rimborsi"]]) {
    for (const value of ["ordinary","savings"]) {
      const data={type,category,budgetTreatment:"auto",refundDestination:value};
      ui.submitRefund({elements:{refundDestination:{value}}},data);
      assert.equal(data.budgetTreatment,value);
      assert.equal(validate(data,70,day,type).treatment,value);
      assert.equal(calc(type,category,value),value==="ordinary"?1070:1000);
    }
    for (const budgetTreatment of ["planned","recovery"]) assert.throws(()=>validate({category,budgetTreatment},70,day,type));
  }
  assert.equal(calc("Entrata","Rimborsi","auto"),1070);
  assert.equal(ui.isRefund("Entrata","Stipendio"),false);
  assert.throws(()=>validate({category:"Stipendio",budgetTreatment:"savings"},70,day,"Entrata"));
  assert.throws(()=>validate({budgetTreatment:"ordinary"},70,day,"Trasferimento"));
  console.log("OK refund routing and monthly totals");
}
