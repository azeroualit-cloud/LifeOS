const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const days=vm.runInNewContext(fs.readFileSync("web/report-payday.js","utf8")+"\nsalaryDays");
const salary={description:"Test",category:"Stipendio",status:"Eseguito",amount:100};
const rows=["2025-08-09","2025-09-11","2026-02-02","2026-03-10"].map(actual_date=>({...salary,actual_date}));
const current=rows[2];
rows.push({...current,status:"Previsto"},{...current,amount:-10},{...current,category:"Altro"},{...current,description:""},{...current,category:"Altro",resolved_category:"Stipendio"});
assert.deepEqual([...days(rows,2026,2)],[2,2,11]);
assert.deepEqual([...days([],2026,2)],[]);
async function run(path){
  const html=fs.readFileSync(path,"utf8");
  const start=html.indexOf("async function dc97Run()"),end=html.indexOf("dc97.loading = false;",start);
  assert(start>0&&end>start);
  let calls=0;
  const dc97={};
  const workerRequest=async(method,args)=>{
    if(method!=="getFinanceData")return {};
    calls++;
    return {salaryDays:args[2]?[2,9,10]:undefined,lifetime:{salaryHistory:[]},transactions:[2,9,10].map(d=>({date:"2026-01-"+String(d).padStart(2,"0"),amount:100,category:"Stipendio"}))};
  };
  await vm.runInNewContext(html.slice(start,end)+"}\ndc97Run()",{workerRequest,dc97,window:{},dc97Render(){}});
  assert.equal(dc97.error,"");
  assert.equal(dc97.payDay,9);
  return calls;
}
(async()=>{
  assert.equal(await run(process.argv[2]),6);
  assert.equal(await run(process.argv[3]),1);
  const html=fs.readFileSync(process.argv[3],"utf8");
  const filters=html.split("\n").filter(l=>l.includes('startsWith(month) && t.type === "Spesa"')||l.includes('t.date <= todayIso() && t.type === "Spesa"'));
  assert.equal(filters.length,3);
  assert(!html.includes('t.amount < 0 && t.type !== "Entrata"'));
  console.log("Salary month limits, classification and data check OK. Finance calls: 6 to 1.");
})();

function evaluateWeeks(path,n){
  const html=fs.readFileSync(path,"utf8");
  const block=html.slice(html.indexOf("const days = stDayList(p), wk = stWeeks(p),"),html.indexOf("const work = [",html.indexOf("const days = stDayList(p), wk = stWeeks(p),")));
  assert(block.length>0&&block.length<500);
  let calls=0;
  const keys=Array.from({length:Math.ceil(n/7)},(_,i)=>i*7).slice(-12);
  const c={p:{},stDayList:()=>Array.from({length:n},(_,i)=>i),stWeeks:()=>({keys,of:d=>{calls++;return d-d%7}})};
  const result=vm.runInNewContext(block+";JSON.stringify([per(a=>a.length),per(a=>a[0]),per(a=>a.at(-1))])",c);
  return {calls,result};
}
for(const n of [1,6,7,8,90,365,731]){
  const old=evaluateWeeks(process.argv[2],n),now=evaluateWeeks(process.argv[3],n);
  assert.equal(now.result,old.result);
  assert(now.calls<=84);
  if(n===365)console.log("Weekly grouping calls, before/after",old.calls,now.calls);
}
