import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { createHash } from 'node:crypto';

const verification = readFileSync(new URL('./verify-rework-package.ps1', import.meta.url));
const inputPolicy=readFileSync(new URL('./rework-runtime-inputs.ps1',import.meta.url));
const sha = (data) => createHash('sha256').update(data).digest('hex');
const shell = 'pwsh';
function write(root, path, text) {
 const file = join(root, path);
 mkdirSync(dirname(file), { recursive: true });
 writeFileSync(file, text);
}
function command(cwd, executable, args) {
 return spawnSync(executable, args, { cwd, encoding: 'utf8' });
}
function git(root, ...args) {
 const result = command(root, 'git', args);
 assert.equal(result.status, 0, result.stderr);
 return result.stdout.trim();
}
function fixture() {
 const tempRoot = realpathSync(tmpdir());
 const root = mkdtempSync(join(tempRoot, 'lifeos-verify-package-'));
 const repo = join(root, 'repo'), pkg = join(root, 'package');
 write(repo, 'scripts/verify-rework-package.ps1', verification);
 write(repo,'scripts/rework-runtime-inputs.ps1',inputPolicy);
 for (const path of ['backend/worker.mjs','contracts/web-layout-spec.mjs','scripts/sync-web-layout-contract.mjs','web-next/tsconfig.json','web-next/src/main.tsx','docs/notes.md','web-next/tests/demo.test.mjs']) write(repo, path, 'baseline\n');
 git(repo, 'init', '-q'); git(repo,'add','.'); git(repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Baseline');
 const commit = git(repo, 'rev-parse', 'HEAD');
 const worker = 'export default {};', index = '<meta content="fixture-version">';
 write(pkg, 'bundle/worker.js', worker); write(pkg,'assets/index.html',index);
 write(pkg,'package-manifest.json',JSON.stringify({ version:'fixture-version',commit,build_provenance:'fresh-source-v1',worker_sha256:sha(worker),assets:[{path:'index.html',bytes:Buffer.byteLength(index),sha256:sha(index)}] }));
 return { repo, root, pkg, tempRoot };
}
function verify(f) {
 return command(f.repo, shell, ['-NoProfile','-ExecutionPolicy','Bypass','-File',join(f.repo,'scripts/verify-rework-package.ps1'),'-Package',f.pkg]);
}
function checked(mutator, expectPass) {
 const f=fixture();
 try {
  const clean=verify(f); assert.equal(clean.status,0,clean.stderr);
  mutator(f.repo);
  const check=verify(f);
  if (expectPass) assert.equal(check.status,0,check.stderr);
  else { assert.notEqual(check.status,0,'Stale package accepted'); assert.match(check.stderr + check.stdout,/Runtime source has changed/); }
 } finally {
  const resolved=realpathSync(f.root);
  assert.equal(dirname(resolved), f.tempRoot);
  assert.match(basename(resolved), /^lifeos-verify-package-/);
  rmSync(resolved,{recursive:true,force:true});
 }
}
for (const path of ['contracts/web-layout-spec.mjs','scripts/sync-web-layout-contract.mjs','web-next/tsconfig.json']) {
 test('reject dirty build input: '+path, () => checked(repo=>write(repo,path,'changed\n'),false));
}
test('reject committed neutral contract drift',()=>checked(repo=>{write(repo,'contracts/web-layout-spec.mjs','changed\n');git(repo,'add','contracts');git(repo,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','Drift');},false));
test('allow docs and test-only changes after package',()=>checked(repo=>{write(repo,'docs/notes.md','changed\n');write(repo,'web-next/tests/demo.test.mjs','changed\n');},true));


test('reject pre-provenance package even if asset hashes and source commit match',()=>{
 const f=fixture();try{const file=join(f.pkg,'package-manifest.json');const manifest=JSON.parse(readFileSync(file,'utf8'));delete manifest.build_provenance;writeFileSync(file,JSON.stringify(manifest));const r=verify(f);assert.notEqual(r.status,0);assert.match(r.stderr+r.stdout,/lacks fresh-build provenance/);}finally{const resolved=realpathSync(f.root);assert.equal(dirname(resolved),f.tempRoot);assert.match(basename(resolved),/^lifeos-verify-package-/);rmSync(resolved,{recursive:true,force:true});}
});
