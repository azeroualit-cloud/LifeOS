import {historicalCategory,validateCatalog} from "./catalog.mjs";
const KIND={Spesa:"expense",Entrata:"income"};
const clean=x=>typeof x==="string"?x.normalize("NFC").trim():"";
const folded=x=>clean(x).toLocaleLowerCase("it-IT");
/** Read-only, produces review rows, never merges, edits, or guesses an unidentified movement type. */
export function reconcileCategories(catalog,input){
  validateCatalog(catalog);
  const rows=[];
  const classify=(source,legacy,kind,count,shown=null)=>{
    const value=clean(legacy); const candidate=kind&&value?historicalCategory(catalog,value,kind):null;
    const other=folded(shown)&&folded(shown)!==folded(value)?historicalCategory(catalog,shown,kind):null;
    if(candidate && other && other.id!==candidate.id)
      return {source,legacy:value,shown,kind,count,status:"review",reason:"stored_display_disagree",candidateIds:[candidate.id,other.id]};
    if(candidate)return {source,legacy:value,shown,kind,count,status:"linked",categoryId:candidate.id,active:candidate.active};
    const labels=catalog.categories.filter(c=>c.kind===kind&&value&&folded(c.label)===folded(value)).map(c=>c.id);
    const candidateIds=[...new Set([...labels,...(other?[other.id]:[])])];
    return {source,legacy:value,shown,kind,count,status:"review",
      reason:!value?"missing_value":!kind?"unknown_kind":candidateIds.length?"candidate_not_exact":"unmapped",
      candidateIds};
  };
  for(const g of input.admin?.groups??[])for(const v of g.items??[])rows.push(classify("admin",v,"expense",null));
  for(const v of input.admin?.income??[])rows.push(classify("admin",v,"income",null));
  for(const r of input.usage??[]){
    if(!Number.isSafeInteger(r.n)||r.n<0) throw Error("Conteggio non valido.");
    rows.push(classify("movements",r.raw,Object.hasOwn(KIND,r.type)?KIND[r.type]:null,r.n,clean(r.shown)));
  }
  for(const r of input.ruleTargets??[])rows.push(classify("rule",r.legacy,r.kind==="income"?"income":r.kind==="expense"?"expense":null,null));
  const summary={movementCount:0,reviewMovementCount:0,reviewRuleCount:0,reviewAdminCount:0,rewrittenMovements:0};
  for(const row of rows){
    if(row.source==="movements"){summary.movementCount+=row.count;if(row.status==="review")summary.reviewMovementCount+=row.count;}
    if(row.source==="rule"&&row.status==="review")summary.reviewRuleCount++;
    if(row.source==="admin"&&row.status==="review")summary.reviewAdminCount++;
  }
  return {summary,rows};
}
