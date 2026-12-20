/** Local reporting only. Input must contain aggregates, not descriptions, merchant names or individual movements. */
import {readFile} from "node:fs/promises";
import {shippedFinanceCatalog} from "./shipped.mjs";
import {reconcileCategories} from "./reconcile.mjs";

const [path,flag]=process.argv.slice(2);
if(!path||flag&&flag!=="--include-labels"||process.argv.length>4){
  console.error("Usage: node reconcile-cli.mjs /path/to/aggregate.json [--include-labels]");
  process.exitCode=2;
} else {
  try{
    const input=JSON.parse(await readFile(path,"utf8"));
    const {summary,rows}=reconcileCategories(shippedFinanceCatalog(),input);
    const reasons={};
    for(const row of rows.filter(r=>r.status==="review"))reasons[row.reason]=(reasons[row.reason]??0)+1;
    console.log(JSON.stringify({summary,reasons,...(flag?{rows}:{} )},null,2));
  }catch{
    console.error("Riconciliazione non riuscita: controlla formato e tipi dei dati aggregati.");
    process.exitCode=2;
  }
}
