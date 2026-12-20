import {catalogChoices,destination,historicalCategory,suggestCategory,validateCatalog} from "./catalog.mjs";
/** Schema understood by iPhone 111. Retain the immutable stored value, never send a renamed label as a movement key. */
export function legacyChoices(doc) {
  return {
    groups:catalogChoices(doc,"expense").map(g=>({name:g.label,items:g.items.map(c=>c.legacy)})),
    income:catalogChoices(doc,"income").flatMap(g=>g.items.map(c=>c.legacy)),
  };
}
/** API consumer helpers; legacy bags and movement records need not be reshaped. */
export function suggestLegacy(doc,text,manual=false) {
  const match=suggestCategory(doc,text,{manual});
  const c=match.status==="suggest"?destination(doc,match.categoryId):null;
  return c?{...match,value:c.legacy,displayLabel:c.label}:match;
}
export function legacyDisplay(doc,value,kind) {
  const c=historicalCategory(doc,value,kind);
  return c?c.label:value;
}
/** Bootstrap from reviewed, immutable keys (e.g. the shipped eight areas), not from account data. */
export function seedCatalog(groups,rules=[]){
  return validateCatalog({
    schema:1,
    groups:groups.map(({id,kind,label})=>({id,kind,label})),
    categories:groups.flatMap(g=>g.items.map(item=>({...item,kind:g.kind,groupId:g.id,active:true}))),
    rules:structuredClone(rules),
  });
}
