import {seedCatalog} from "../compat.mjs";

export const testSeed=()=>seedCatalog([
  {id:"food",kind:"expense",label:"Cibo",items:[{id:"grocery",label:"Alimentari",legacy:"Alimentari"}]},
  {id:"other",kind:"expense",label:"Altro",items:[{id:"alt",label:"Altro",legacy:"Altro"},{id:"people",label:"Persone",legacy:"Persone"}]},
  {id:"income",kind:"income",label:"Entrate",items:[{id:"salary",label:"Stipendio",legacy:"Stipendio",role:"salary"}]},
],[
  {id:"conad",phrase:"Conad",categoryId:"grocery"},{id:"gift",phrase:"regalo",categoryId:"people"},
]);

export function dbAdapter(sql){
  return {prepare(query){return {bind(...args){
    const stmt=sql.prepare(query);
    return {first:async()=>stmt.get(...args),run:async()=>stmt.run(...args)};
  },run:async()=>sql.prepare(query).run()};}};
}
