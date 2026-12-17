const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict");
const html=fs.readFileSync(process.argv[2],"utf8");
const start=html.indexOf("let tx = 0;",html.indexOf("async function load(from, to, withBloom)"));
const code=html.slice(start,html.indexOf("for (const m of life)",start));
assert(start>0&&code.length<1000);
const run=vm.runInNewContext("(function(fin,D,cats){"+code+";return tx;})");
for(const demo of [true,false]){
 const D={"2026-03-01":{spend:0}},cats=new Map();
 const transactions=["Spesa","Investimento","Trasferimento","Entrata","Spesa","Spesa"].map((type,i)=>({type,date:i===5?"2026-03-02":"2026-03-01",amount:[-12,-250,-100,-10,10,-20][i],[demo?"category":"displayCategory"]:type}));
 const tx=run([{transactions}],D,cats);

 {assert.equal(tx,1);assert.equal(D["2026-03-01"].spend,12);assert.deepEqual([...cats],[["Spesa",12]])}
}
assert(html.includes('await load(add(mon, -28), add(mon, 6), false)'));
assert(html.includes('await load(`${Y}-01-01`, end, true)'));
console.log("Wrapped shared filter, counts, categories and totals OK");
