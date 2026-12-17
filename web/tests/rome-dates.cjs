const assert=require("node:assert/strict");
const vm=require("node:vm"),fs=require("node:fs");
function load(path){
  const html=fs.readFileSync(path,"utf8");
  const start=html.includes("const romeDate =")?"const romeDate =":"const fdRomeDay =";
  const code=html.slice(html.indexOf(start),html.indexOf("\n}",html.indexOf("function fdRomeIso("))+2);
  return vm.runInNewContext(code+"\n([fdRomeDay,fdRomeTime,fdRomeIso])",{Date,Intl});
}
const old=load(process.argv[2]),current=load(process.argv[3]);
const dates=Array.from({length:3000},(_,i)=>new Date(Date.UTC(2026,0,1,i*3,45)));
for(const day of ["2024-02-29","2026-03-29","2026-10-25","2026-12-31","2027-01-01"]){
  for(const time of ["00:30","02:10","23:55"])assert.equal(old[2](day,time),current[2](day,time));
}
function measure([day,time]){
  const t=performance.now();
  const data=dates.map(d=>day(d)+" "+time(d));
  return {data,ms:Math.round(performance.now()-t)};
}
const a=measure(old),b=measure(current);
assert.deepEqual(a.data,b.data);
console.log("3000 identical Rome date/time pairs, ms before/after",a.ms,b.ms);
