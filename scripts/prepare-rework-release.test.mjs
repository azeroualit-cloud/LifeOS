import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync,rmSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname,basename} from 'node:path';
const shell='pwsh';
const copyScripts=['prepare-rework-release.ps1','verify-rework-package.ps1','rework-runtime-inputs.ps1'];
function write(root,path,text){const file=join(root,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,text);}
function run(cwd,command,args,env=process.env){return spawnSync(command,args,{cwd,env,encoding:'utf8'});}
function git(root,...args){const result=run(root,'git',args);assert.equal(result.status,0,result.stderr);return result.stdout.trim();}
// Harmless local fixture: real npm build, Git guards, manifest/hashes, and exact dry-run argument/config check.
// Wrangler/bundle gateway are stubbed ONLY here; actual Wrangler and gateway are exercised in the local dry-run receipt.
function fixture(){
 const tempRoot=realpathSync(tmpdir()),root=mkdtempSync(join(tempRoot,'lifeos-prepare-package-')),repo=join(root,'repo'),out=join(root,'out');mkdirSync(out);
 for(const name of copyScripts)write(repo,'scripts/'+name,readFileSync(new URL('./'+name,import.meta.url)));
 write(repo,'web-next/package.json',JSON.stringify({name:'fixture',private:true,scripts:{build:'node src/build.mjs'}}));
 write(repo,'web-next/src/core/release-manifest.json',JSON.stringify({id:'fixture-design-release'}));
 write(repo,'web-next/src/index.html','<html><head><meta name="fixture" content="fresh-source"></head><body></body></html>');
 write(repo,'web-next/src/build.mjs',`import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';import {join} from 'node:path';import {execFileSync} from 'node:child_process';const out=process.argv[process.argv.indexOf('--outDir')+1]||'dist';mkdirSync(out,{recursive:true});writeFileSync(join(out,'index.html'),readFileSync('src/index.html'));if(process.env.FIXTURE_MUTATE==='dirty')writeFileSync('src/index.html','changed');if(process.env.FIXTURE_MUTATE==='head'){writeFileSync('../docs/notes.md','changed');execFileSync('git',['add','../docs/notes.md']);execFileSync('git',['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Concurrent docs commit']);}`);
 write(repo,'web-next/dist/index.html','<html><head><meta name="fixture" content="stale-dist"></head><body></body></html>');
 write(repo,'.gitignore','web-next/dist/\n');write(repo,'docs/notes.md','baseline');write(repo,'backend/production/worker.mjs','export default {};');
 write(repo,'backend/finance-catalog/tests/production-adapter-d1.test.mjs',`import {test} from 'node:test';import assert from 'node:assert/strict';test('fixture bundle exists',()=>assert.ok(process.env.LIFEOS_PRODUCTION_SHAPE_BUNDLE));`);
 const wrangler=join(root,'wrangler-fixture.ps1');writeFileSync(wrangler,`$ErrorActionPreference='Stop'\nif($args[0] -ne 'deploy' -or $args[1] -ne '--dry-run' -or $args[2] -ne '--no-autoconfig'){throw 'Only local dry run allowed'}\n$c=Get-Content -LiteralPath $args[4] -Raw|ConvertFrom-Json\nif($c.d1_databases[0].database_id -ne '00000000-0000-0000-0000-000000000000' -or $c.workers_dev -or $c.preview_urls){throw 'Expected offline placeholder'}\nNew-Item -ItemType Directory -Path $args[6]|Out-Null\nSet-Content -LiteralPath (Join-Path $args[6] 'worker.js') -Value 'export default {};' -Encoding utf8\nexit 0\n`);
 git(repo,'init','-q');git(repo,'add','.');git(repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Baseline');return {root,tempRoot,repo,out,wrangler};
}
function prepare(f,extra={}){return run(f.repo,shell,['-NoProfile','-ExecutionPolicy','Bypass','-File',join(f.repo,'scripts/prepare-rework-release.ps1'),'-Wrangler',f.wrangler],{...process.env,TEMP:f.out,TMP:f.out,...extra});}
function cleanup(f){const resolved=realpathSync(f.root);assert.equal(dirname(resolved),f.tempRoot);assert.match(basename(resolved),/^lifeos-prepare-package-/);rmSync(resolved,{recursive:true,force:true});}
test('preparation ignores stale dist, rebuilds fresh runtime, stamps frozen commit and allows later docs changes',()=>{
 const f=fixture();try{const commit=git(f.repo,'rev-parse','HEAD');const r=prepare(f);assert.equal(r.status,0,r.stderr+'\n'+r.stdout);const pkg=r.stdout.match(/Local verified package: ([^\r\n]+)/)?.[1];assert.ok(pkg);const html=readFileSync(join(pkg,'assets/index.html'),'utf8');assert.match(html,/fresh-source/);assert.doesNotMatch(html,/stale-dist/);assert.match(readFileSync(join(f.repo,'web-next/dist/index.html'),'utf8'),/stale-dist/);const manifest=JSON.parse(readFileSync(join(pkg,'package-manifest.json'),'utf8').replace(/^\uFEFF/,''));assert.equal(manifest.commit,commit);assert.equal(manifest.version,'fixture-design-release');assert.match(html,/lifeos-published-release" content="fixture-design-release"/);assert.equal(manifest.build_provenance,'fresh-source-v1');write(f.repo,'docs/notes.md','later');git(f.repo,'add','docs');git(f.repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Docs only');const check=run(f.repo,shell,['-NoProfile','-ExecutionPolicy','Bypass','-File',join(f.repo,'scripts/verify-rework-package.ps1'),'-Package',pkg]);assert.equal(check.status,0,check.stderr);}finally{cleanup(f)}
});
test('preparation rejects untracked Vite public asset before build',()=>{const f=fixture();try{write(f.repo,'web-next/public/injected.txt','dirty');const r=prepare(f);assert.notEqual(r.status,0);assert.match(r.stderr+r.stdout,/Runtime source has changed/);assert.doesNotMatch(r.stdout,/Local verified package:/)}finally{cleanup(f)}});
 test('preparation rejects dirty runtime before build',()=>{const f=fixture();try{write(f.repo,'web-next/src/index.html','dirty');const r=prepare(f);assert.notEqual(r.status,0);assert.match(r.stderr+r.stdout,/Runtime source has changed/);assert.doesNotMatch(r.stdout,/Local verified package:/)}finally{cleanup(f)}});
for(const [mutation,error] of [['dirty',/Runtime source has changed/],['head',/Source commit changed during packaging/]])test('preparation rejects '+mutation+' mutation during build',()=>{const f=fixture();try{const r=prepare(f,{FIXTURE_MUTATE:mutation});assert.notEqual(r.status,0);assert.match(r.stderr+r.stdout,error);assert.doesNotMatch(r.stdout,/Local verified package:/)}finally{cleanup(f)}});
