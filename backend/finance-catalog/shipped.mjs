import {seedCatalog,legacyChoices} from "./compat.mjs";

/**
 * Bootstrap reference of the shipped expense picker, not the owner's current Admin settings.
 * Stable IDs below are independent of labels. Do not initialize a live catalog from this alone:
 * reconcile custom groups, legacy categories and rules first.
 */
const rows=[
  ["home","Casa",[
    ["rent","Affitto","Affitto","rent"],["electricity","Luce","Elettricità","utility-electricity"],
    ["gas","Gas","Gas","utility-gas"],["water","Acqua","Acqua","utility-water"],
    ["building","Condominio","Condominio","utility-building"],["housework","Lavori","Lavori casa"],
  ]],
  ["food","Cibo",[
    ["grocery","Spesa","Alimentari"],["eating-out","Fuori casa","Ristorazione"],
  ]],
  ["transport","Spostamenti",[
    ["fuel","Benzina","Benzina","vehicle-fuel"],["insurance","Assicurazione","Assicurazione"],
    ["vehicle-tax","Bollo","Bollo"],["vehicle-service","Manutenzione e lavaggi","Manutenzione auto"],
    ["tolls-parking","Pedaggi e parcheggi","Auto"],["transit","Trasporti","Mezzi"],
  ]],
  ["shopping","Shopping",[
    ["clothes","Vestiti","Vestiti"],["items-tech","Oggetti e tecnologia","Oggetti e tecnologia"],
  ]],
  ["subscriptions","Abbonamenti",[
    ["subscription","Abbonamenti","Abbonamenti"],
  ]],
  ["care","Salute e cura",[
    ["health","Salute","Salute"],["sport-care","Cura e sport","Cura personale"],
  ]],
  ["leisure","Tempo libero",[
    ["entertainment","Svago","Svago"],["hotels","Hotel e alloggi","Viaggi"],
  ]],
  ["other","Altro",[
    ["people","Persone","Persone"],["other-expense","Altro","Altro"],
  ]],
];
const incomes=[
  ["salary","Stipendio","Stipendio","salary"],["interest","Interessi","Interessi"],
  ["refund","Rimborsi","Rimborsi","income-refund"],["other-income","Altro","Altro"],
];
const items=rs=>rs.map(([id,label,legacy,role])=>({id,label,legacy,...(role?{role}:{})}));

export function shippedFinanceCatalog(){
  return seedCatalog([
    ...rows.map(([id,label,xs])=>({id,label,kind:"expense",items:items(xs)})),
    {id:"income",label:"Entrate",kind:"income",items:items(incomes)},
  ]);
}
/** Verify against lists extracted from the running build or 111 source before any bootstrap. */
export function assertShippedContract({expenseGroups,incomeKeys}){
  const legacy=legacyChoices(shippedFinanceCatalog());
  const shape=legacy.groups.map(g=>[g.name,g.items]);
  if(JSON.stringify(shape)!==JSON.stringify(expenseGroups)||JSON.stringify(legacy.income)!==JSON.stringify(incomeKeys))
    throw Error("Il catalogo di partenza non coincide con la versione verificata.");
  return true;
}
