import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {applyCatalogOps,catalogChoices,historicalCategory,previewCatalogOps,suggestCategory} from "../catalog.mjs";
import {legacyChoices,legacyDisplay,seedCatalog,suggestLegacy} from "../compat.mjs";
import {createCatalogStore} from "../store.mjs";

const seed=()=>seedCatalog([
  {id:"food",kind:"expense",label:"Cibo",items:[{id:"grocery",label:"Alimentari",legacy:"Alimentari"},{id:"restaurant",label:"Ristorazione",legacy:"Ristorazione"}]},
  {id:"other",kind:"expense",label:"Altro",items:[{id:"people",label:"Persone",legacy:"Persone"},{id:"shopping",label:"Shopping",legacy:"Shopping"}]},
  {id:"house",kind:"expense",label:"Casa",items:[{id:"electricity",label:"Luce",legacy:"Elettricità",role:"utility-electricity"}]},
  {id:"income",kind:"income",label:"Entrate",items:[{id:"salary",label:"Stipendio",legacy:"Stipendio",role:"salary"}]},
],[
  {id:"rule-conad",phrase:"Conad",categoryId:"grocery"},
  {id:"rule-regalo",phrase:"regalo",categoryId:"people"},
  {id:"rule-amazon",phrase:"amazon",categoryId:"shopping"},
  {id:"rule-amazon-prime",phrase:"amazon prime",categoryId:"restaurant"},
]);
const op=(op,id,extra={})=>({op,id,...extra});
const rename=op("rename","grocery",{label:"Spesa"});
const move=op("move","grocery",{groupId:"other"});
const archive=target=>op("archive","people",{redirectTo:target});
const dbFixture=()=>{
  const sql=new DatabaseSync(":memory:");
  sql.exec("CREATE TABLE web_settings(key TEXT PRIMARY KEY,doc TEXT NOT NULL,modified INTEGER NOT NULL); CREATE TABLE movements(id INTEGER PRIMARY KEY,category TEXT NOT NULL,amount INTEGER NOT NULL); INSERT INTO movements(category,amount) VALUES ('Alimentari',3800),('Persone',2200),('Stipendio',150000); INSERT INTO web_settings VALUES ('finance-categories','{\"legacy\":true}',10);");
  const db={prepare(query){return {bind(...args){const stmt=sql.prepare(query);return {first:async()=>stmt.get(...args),run:async()=>({meta:{changes:stmt.run(...args).changes}})};}};}};
  return {sql,db,store:createCatalogStore(db,seed()),movements:()=>JSON.stringify(sql.prepare("SELECT * FROM movements ORDER BY id").all())};
};

test("rename + move preserves exact legacy movement key, ID, manual choice and Conad rule",()=>{
  const old=seed(),next=applyCatalogOps(old,[rename,move]);
  assert.equal(legacyDisplay(next,"Alimentari","expense"),"Spesa");
  assert.equal(historicalCategory(next,"Alimentari","expense").groupId,"other");
  assert.equal(historicalCategory(next,"Alimentari","expense").id,"grocery");
  assert.deepEqual(suggestLegacy(next,"CONAD supermercato"),{status:"suggest",categoryId:"grocery",value:"Alimentari",displayLabel:"Spesa"});
  assert.deepEqual(suggestLegacy(next,"Conad",true),{status:"manual"});
  assert.equal(legacyDisplay(old,"Alimentari","expense"),"Alimentari");
});
test("archiving removes the picker option, keeps history, and routes only future suggestions",()=>{
  const archived=applyCatalogOps(seed(),[archive()]);
  assert.equal(catalogChoices(archived,"expense").flatMap(g=>g.items).some(c=>c.id==="people"),false);
  assert.equal(historicalCategory(archived,"Persone","expense").id,"people");
  assert.deepEqual(suggestCategory(archived,"regalo"),{status:"review"});
  const redirected=applyCatalogOps(archived,[archive("shopping")]);
  assert.equal(suggestLegacy(redirected,"regalo").value,"Shopping");
  assert.equal(legacyDisplay(redirected,"Persone","expense"),"Persone");
});
test("unknown history stays verbatim; salary and utility roles survive rename but cannot be archived",()=>{
  const doc=applyCatalogOps(seed(),[op("rename","salary",{label:"Paga"}),op("rename","electricity",{label:"Corrente"})]);
  assert.equal(legacyDisplay(doc,"Voce storica ignota","expense"),"Voce storica ignota");
  assert.equal(historicalCategory(doc,"Stipendio","income").role,"salary");
  assert.equal(historicalCategory(doc,"ELETTRICITÀ","expense").role,"utility-electricity");
  assert.deepEqual(legacyChoices(doc).income,["Stipendio"]);
  for(const id of ["salary","electricity"]) assert.throws(()=>applyCatalogOps(doc,[op("archive",id)]),{code:"invalid_catalog"});
});
test("ambiguous equal matches do not silently assign; longer explicit phrase wins",()=>{
  assert.equal(suggestLegacy(seed()," AMAZON PRIME/italia").value,"Ristorazione");
  assert.deepEqual(suggestCategory(seed(),"Conad regalo"),{status:"review"});
  assert.deepEqual(suggestCategory(seed(),"Conadissimo"),{status:"review"});
});
test("invalid identity, aliases, group direction and cyclic redirects fail atomically",()=>{
  const old=seed();
  for(const ops of [
    [op("rename",null,{label:"x"})],
    [op("move","grocery",{groupId:"income"})],
    [op("add","duplicate",{groupId:"other",label:"  alimentari  "})],
    [op("add","duplicate",{groupId:"other",label:"X\u200e"})],
    [archive("salary")],
    [archive("people")],
    [archive("shopping"),op("archive","shopping",{redirectTo:"people"})],
    [op("setRule","dup",{phrase:"Amazon-prime",categoryId:"grocery"})],
  ]) assert.throws(()=>applyCatalogOps(old,[rename,...ops]),{code:"invalid_catalog"});
  assert.deepEqual(old,seed());
});
test("SQLite: preview and commit never touch movements or legacy config; previous revision restored",async()=>{
  const {store,sql,movements}=dbFixture();const before=movements();
  assert.equal((await store.read()).revision,0);
  const p=await store.preview(0,[rename,move]);assert.equal(p.changes[0].ruleCount,1);assert.equal(p.rewrittenMovements,0);
  assert.equal((await store.read()).revision,0);
  const first=await store.commit(0,[rename,move,archive()]);assert.equal(first.revision,1);assert.equal(first.canUndo,true);
  assert.equal(movements(),before);
  assert.deepEqual(JSON.parse(sql.prepare("SELECT doc FROM web_settings WHERE key='finance-categories'").get().doc),{legacy:true});
  await assert.rejects(store.commit(0,[move]),{code:"stale_revision"});
  await assert.rejects(store.preview(0,[move]),{code:"stale_revision"});
  const undone=await store.undo(first.revision);assert.equal(undone.revision,2);assert.deepEqual(undone.doc,seed());
  assert.equal(movements(),before);
});
test("SQLite: simultaneous saves have exactly one winner for insert and update",async()=>{
  const {store}=dbFixture();
  for(const rev of [0,1]){
    const results=await Promise.allSettled([store.commit(rev,[rename]),store.commit(rev,[move])]);
    assert.equal(results.filter(x=>x.status==="fulfilled").length,1);
    assert.deepEqual(results.filter(x=>x.status==="rejected").map(x=>x.reason.code),["stale_revision"]);
    assert.equal((await store.read()).revision,rev+1);
  }
});
test("undoing a new category archives it rather than orphaning an already-saved movement",async()=>{
  const {store,sql,movements}=dbFixture();
  const added=await store.commit(0,[op("addGroup","travel",{kind:"expense",label:"Viaggi"}),op("add","train",{groupId:"travel",label:"Treno"})]);
  sql.prepare("INSERT INTO movements(category,amount) VALUES (?,?)").run("Treno",1950);
  const before=movements(),u=await store.undo(added.revision);
  assert.equal(historicalCategory(u.doc,"Treno","expense").id,"train");
  assert.equal(historicalCategory(u.doc,"Treno","expense").active,false);
  assert.equal(legacyChoices(u.doc).groups.some(g=>g.name==="Viaggi"),false);
  assert.equal(movements(),before);
});
