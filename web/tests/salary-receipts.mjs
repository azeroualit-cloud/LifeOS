import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function calculate(path) {
  const src = readFileSync(path, "utf8");
  const block = src.slice(src.indexOf("  function salaryByReceipt()"), src.indexOf("  const isAutoReserve"));
  assert.match(block, /salaryByReceipt\(\);/);
  const fn = vm.runInNewContext('({movements, payroll, payslipRows, key, todayDay}) => {' +
    'const number_=Number, dateIso_=String, isSalaryMovement=r=>r[5]==="Stipendio", today=todayDay.slice(0,7); let salary,salaryWindow;' +
    block + 'return {salary,...salaryWindow}}');
  return (movements, payroll=[], payslipRows=[], key="2030-01", todayDay="2030-01-20") =>
    fn({movements,payroll,payslipRows,key,todayDay});
}

const money = (day, amount, id) => {
  const r = [, day, "", amount, "Trade Republic", "Stipendio", "Entrata", "Eseguito"];
  r[19]=id;
  return r;
};
const main = money("2029-12-10", 1200, 1);
const bonus = money("2029-12-12", 700, 2);
const paid = {month:"2029-12", competence:"nov 29", amount:1200, status:"Verificato"};
const part = {month:"2029-12", competence:"dic 29", amount:700, status:"Ricostruito", source:"Cedolino aggiuntivo"};
const slips = [["dic 29",1300,0,100,200,700]];
for (const path of process.argv.slice(2).length ? process.argv.slice(2) : [new URL("../worker.mjs",import.meta.url)]) {
  const avg=calculate(path);
  assert.equal(avg([main], [], slips).salary,1200);
  assert.equal(avg([main],[part]).salary,1200);
  assert.equal(avg([main],[part,part],slips).salary,1900);
  assert.equal(avg([main,bonus,bonus.slice()],[paid,part],slips).salary,1900);
  assert.equal(avg([money("2029-12-10",1900,5)],[paid,part],slips).salary,1900);
  assert.equal(avg([bonus],[{...paid,status:"Ricostruito"},part],slips).salary,1900);
  assert.equal(avg([], [paid]).salary,0);
  assert.equal(avg([money("2029-12-10",300,3),money("2029-12-15",400,4)],[part],slips).salary,700);
  assert.equal(avg([main],[{...paid,status:"Ricostruito"}]).salary,1200);
  assert.equal(avg([main],[{...part,status:"Previsto"}],slips).salary,1200);
  assert.equal(avg([main],[{...part,amount:701}],slips).salary,1200);
  assert.equal(avg([money("2029-12-01",50.01,10),money("2030-01-02",50.02,11)]).salary,50.02);
  assert.equal(avg([], [part],slips).months,1);
  assert.equal(avg([bonus,money("2029-12-12",700,3)]).salary,1400);
  const year=Array.from({length:12},(_,i)=>money('2029-'+String(i+1).padStart(2,'0')+'-01',1000,i+10));
  const rows=[...year,bonus,money("2030-01-01",1600,25),money("2030-01-21",3000,26)];
  assert.equal(avg(rows,[],[],"2029-12").salary,1058.33);
  assert.equal(avg(rows).salary,1108.33);
  assert.equal(avg(rows).from,"2029-02");
  assert.equal(avg(rows).to,"2030-01");
  assert.equal(avg(rows,[],[],"2031-02").salary,1108.33);
  assert.equal(avg(year).missing.join(),"2030-01");
  assert.equal(avg(year).months,11);
  for (const [col,value] of [[4,"Revolut"],[5,"Interessi"],[7,"Previsto"],[6,"Trasferimento"],[3,-100]]) {
    const row=main.slice();row[col]=value;
    assert.equal(avg([row]).salary,0);
  }
  console.log("Salary receipt regression checks OK");
}
