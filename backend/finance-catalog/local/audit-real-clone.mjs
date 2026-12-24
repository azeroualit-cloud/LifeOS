import {DatabaseSync} from 'node:sqlite';
import {writeFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {readLegacyMigrationSource} from '../infrastructure/legacy-source.mjs';
import {planLegacyCatalog} from '../application/legacy-plan.mjs';
const filepath=process.argv[2];if(!filepath)throw Error('Local clone path required');
const db=new DatabaseSync(filepath,{readOnly:true});
const adapter={prepare(sql){return db.prepare(sql)},async batch(statements){return statements.map(s=>({results:s.all()}))}};
try{
 const source=await readLegacyMigrationSource(adapter);
 const plan=await planLegacyCatalog(source);
 const summarize=(xs,key)=>Object.entries(xs.reduce((m,x)=>(m[x[key]]=(m[x[key]]??0)+1,m),{}));
 const stats={ready:plan.ready,groups:plan.catalog.groups.length,categories:plan.catalog.categories.length,coverage:plan.reconciliation.coverage,issues:summarize(plan.issues,'type'),unresolved:summarize(plan.reconciliation.unresolved,'reason')};
 // Only store details in user's private local backup folder, never in the repo.
 await writeFile(join(dirname(filepath),'catalog-plan-private.json'),JSON.stringify(plan,null,2));
 console.log(JSON.stringify(stats,null,2));
 // Category labels are the relevant schema, not transaction descriptions or notes.
 console.log('group/rule issues',JSON.stringify(plan.issues.filter(i=>['group_conflict','inactive_rule_target','unknown_rule_target','orphan_mapping'].includes(i.type))));
 const unresolved=new Map();for(const r of plan.reconciliation.unresolved){const k=[r.reason,r.rawKey,r.detailKey].join('|');unresolved.set(k,(unresolved.get(k)||0)+1)}
 console.log('unresolved category keys/count',JSON.stringify([...unresolved.entries()].slice(0,40)));
}catch(e){console.error('Audit failed:',e.message);process.exitCode=1}finally{db.close()}
