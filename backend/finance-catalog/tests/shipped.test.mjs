import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {shippedFinanceCatalog,assertShippedContract} from "../shipped.mjs";
import {reconcileCategories} from "../reconcile.mjs";
import {applyCatalogOps,historicalCategory,suggestCategory} from "../catalog.mjs";

test("stock IDs distinguish homonymous income/expense and preserve protected behavior keys",()=>{
  const doc=shippedFinanceCatalog();
  assert.notEqual(historicalCategory(doc,"Altro","expense").id,historicalCategory(doc,"Altro","income").id);
  for(const [id,key,kind,role] of [
    ["salary","Stipendio","income","salary"],["refund","Rimborsi","income","income-refund"],
    ["electricity","Elettricità","expense","utility-electricity"],["rent","Affitto","expense","rent"]
  ]){
    const changed=applyCatalogOps(doc,[{op:"rename",id,label:"Nuovo nome di prova"}]);
    assert.equal(historicalCategory(changed,key,kind).role,role);
    assert.throws(()=>applyCatalogOps(doc,[{op:"archive",id}]),{code:"invalid_catalog"});
  }
});
test("shipped stock flags all unsafely inferred legacy/admin matches rather than reassigning",()=>{
  const doc=shippedFinanceCatalog();
  const report=reconcileCategories(doc,{admin:{groups:[{items:["Palestra","Cura personale","Persone","Cura e sport"]}],income:["Stipendio"]}});
  assert.equal(report.summary.reviewAdminCount,2);
  assert.equal(report.rows.find(x=>x.legacy==="Palestra").reason,"unmapped");
  assert.equal(report.rows.find(x=>x.legacy==="Cura e sport").reason,"candidate_not_exact");
  assert.equal(report.rows.find(x=>x.legacy==="Persone").categoryId,"people");
});
test("existing heuristic output uses the stable key as fallback, never overrides an archived custom match",()=>{
  const base=shippedFinanceCatalog();
  const next=applyCatalogOps(base,[
    {op:"rename",id:"grocery",label:"Spesa di prova"},{op:"archive",id:"people"},
    {op:"setRule",id:"gift",phrase:"regalo",categoryId:"people"},
  ]);
  assert.deepEqual(suggestCategory(next,"Coop",{legacySuggestion:"Alimentari"}),{status:"suggest",categoryId:"grocery"});
  assert.deepEqual(suggestCategory(next,"regalo",{legacySuggestion:"Alimentari"}),{status:"review"});
  assert.deepEqual(suggestCategory(next,"bonifico a",{legacySuggestion:"Persone"}),{status:"review"});
  assert.deepEqual(suggestCategory(next,"altro",{legacySuggestion:"unknown v1"}),{status:"review"});
});
const shell=process.env.LIFEOS_AUDITED_HTML;
test("bootstrap exactly matches approved static picker keys/areas and income keys", {skip:!shell},()=>{
  const source=readFileSync(shell,"utf8");
  const matrix=source.match(/const LO_LEAVES = (\[[\s\S]*?\n\s*\]);/);
  const contract=source.match(/const lifeOSContract = (\{[^\n]*?\});?<\/script>/);
  assert.ok(matrix&&contract,"audited markers");
  const expenseGroups=JSON.parse(matrix[1]).map(([label,leaves])=>[label,leaves.map(([,legacy])=>legacy)]);
  const incomeKeys=JSON.parse(contract[1]).incomeCategories;
  assert.equal(assertShippedContract({expenseGroups,incomeKeys}),true);
});
