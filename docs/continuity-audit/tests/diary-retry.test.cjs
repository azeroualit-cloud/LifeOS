const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path=require("node:path");
const root=process.env.LIFEOS_NATIVE_111||path.resolve(__dirname,"../../../native-next/Sources");
const read=name=>fs.readFileSync(path.join(root,name),"utf8");
const sync=read("NativeFoodDiarySync.swift");
const store=read("NativeNutrition.swift");
const summary=read("NativeHealthSummary.swift");
const history=read("NativeNutritionHistory.swift");
const micro=read("NativeMicronutrients.swift");
function order(text,tokens){
  let at=0;
  for(const key of tokens){at=text.indexOf(key,at);assert.notEqual(at,-1,"Swift anchor: "+key);at+=key.length;}
}
const stamp=1797848400000, supplement={id:"S",stamp,amount:70,quantity:2};
const oldSkip=(remote,local)=>remote.stamp<=(local?.stamp??0);
// Candidate policy, tested as logic only, not a simulator/build result.
const nextSkip=(remote,local)=>!!local&&(remote.stamp<local.stamp||
  (remote.stamp===local.stamp&&(local.confirmed||local.deletionPending===true||remote.deleted===true)));
class Trace{
 constructor(skip){this.skip=skip;this.cursor=0;this.local=null;this.writes=0;this.healthMirror=[];}
 step(row, fail){
  if(row.stamp<=this.cursor)return;
  if(this.skip(row,this.local)){this.cursor=row.stamp;return;}
  if(row.deleted){this.local=null;this.cursor=row.stamp;return;}
  this.local={...row,confirmed:false};
  this.writes++;
  this.healthMirror=[{lifeOSID:row.id}];
  if(fail)return;
  this.local.confirmed=true;this.cursor=row.stamp;
 }
 visible(){
  const local=this.local&&(this.local.confirmed||this.local.deletionPending)?[this.local]:[];
  const items=this.healthMirror.filter(s=>!local.some(x=>x.id===s.lifeOSID)).map(s=>({id:s.lifeOSID,kind:"food (mirror)",amount:null}));
  return items.concat(local.map(l=>({id:l.id,kind:l.quantity!=null?"supplement":"food",amount:l.amount})));
 }
 micronutrients(){return this.local?.confirmed&&!this.local.deletionPending?this.local.amount:0;}
}
test("exact build-111 source persists pending record before HealthKit writes, then skips equal timestamp",()=>{
 assert.match(sync,/row\.amount\("modified"\) <= localModified[\s\S]{0,80}continue/);
 order(store.slice(store.indexOf("func applyRemote(_ value:")),["entry.confirmed = false","try await persist","try await writer.write","entry.confirmed = true","try await persist"]);
 const s=new Trace(oldSkip);s.step(supplement,true);s.step(supplement,false);
 assert.equal(s.writes,1);
 assert.equal(s.local.confirmed,false);
 assert.equal(s.cursor,stamp);
 assert.equal(s.micronutrients(),0);
});
test("HealthKit-only representation loses kind when the local pending row is absent from the diary",()=>{
 assert.match(history,/\(\$0\.confirmed \|\| \$0\.deletionPending == true\)/);
 assert.match(micro,/entries\.filter \{ \$0\.confirmed && \$0\.deletionPending != true \}/);
 order(summary,["var isSupplement = false","localIDs.contains(id)","source: sample.lifeOSID","isSupplement: $0.supplementQuantity != nil"]);
 const s=new Trace(oldSkip);s.step(supplement,true);
 assert.deepEqual(s.visible(),[{id:"S",kind:"food (mirror)",amount:null}]);
});
test("staged retry policy tries equal pending once again; same IDs dedupe and mg return",()=>{
 const s=new Trace(nextSkip);s.step(supplement,true);s.step(supplement,false);s.step(supplement,false);
 assert.equal(s.writes,2);
 assert.equal(s.micronutrients(),70);
 assert.deepEqual(s.visible(),[{id:"S",kind:"supplement",amount:70}]);
});
test("staged retry policy does not overwrite newer local state or replay an equal confirmed row",()=>{
 assert.equal(nextSkip(supplement,{...supplement,stamp:stamp+1,confirmed:false}),true);
 assert.equal(nextSkip(supplement,{...supplement,confirmed:true}),true);
 assert.equal(nextSkip(supplement,{...supplement,confirmed:false}),false);
 assert.equal(nextSkip(supplement,{...supplement,confirmed:false,deletionPending:true}),true);
 assert.equal(nextSkip({...supplement,deleted:true},{...supplement,confirmed:false}),true);
});
