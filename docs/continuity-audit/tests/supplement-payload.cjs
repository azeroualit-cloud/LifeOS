const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),crypto=require("node:crypto");
const before=fs.readFileSync(process.argv[2],"utf8");
const after=fs.readFileSync(process.argv[3],"utf8");
const extract=(html,name)=>{
  const hit=html.match(new RegExp("(?:async )?function "+name+"\\([^\\n]*\\) \\{[\\s\\S]*?\\n\\}"));
  assert(hit,name);return hit[0];
};
const names=["fdAppEntry","n98Amount","n98SaveEntry","n98LogStack","n98Rescale"];
const compare=names.map(name=>({name,unchanged:extract(before,name)===extract(after,name)}));
console.log(JSON.stringify(compare));
const synthetic={fd:{day:"2026-03-11"},fdRomeDay:()=>"2026-03-11",fdRomeIso:(d,t)=>d+"T"+t+":00+01:00",
  n98IsSup:f=>f.family==="supplement",pieces110:()=>[],crypto,workerRequest:async(method,args)=>{
    assert.equal(method,"saveFoodDiaryEntry");return {saved:true,entry:args[0]};
  }};
vm.createContext(synthetic);
vm.runInContext(names.slice(0,3).map(n=>extract(after,n)).join("\n")+";this.save=n98SaveEntry",synthetic);
(async()=>{
 const common={id:"fake-catalog-item",name:"Synthetic Magnesium",basis:"g",kcal:0,protein:0,carbs:0,fat:0,fibre:0,micro:{magnesium:3500}};
 const entries=[];
 for(const f of [{...common,family:"supplement"},{...common,family:"pantry"}]){
   const {entry}=await synthetic.save(f,2,"capsule","12:00");
   assert.equal(entry.app.nutrientValues.magnesium.amount,70);
   assert.equal(entry.app.supplementQuantity,f.family==="supplement"?2:undefined);
   entries.push(entry);
 }
 fs.writeFileSync(process.argv[4],JSON.stringify(entries));
 console.log("The current web save sends typed supplement quantity/unit when catalog family is supplement; a non-supplement catalog family preserves nutrients but removes that type.");
})().catch(e=>{console.error(e);process.exit(1)});
