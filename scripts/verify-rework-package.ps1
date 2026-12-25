# Read-only verification of the frozen local artifact. Does not upload or deploy.
param([Parameter(Mandatory=$true)][string]$Package)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$directory=(Resolve-Path -LiteralPath $Package).Path
$manifest=Get-Content -LiteralPath (Join-Path $directory 'package-manifest.json') -Raw | ConvertFrom-Json
if($manifest.commit -notmatch '^[a-f0-9]{40}$' -or $manifest.worker_sha256 -notmatch '^[a-fA-F0-9]{64}$'){throw 'Invalid package manifest'}
$worker=Join-Path $directory 'bundle/worker.js'
if((Get-FileHash -LiteralPath $worker -Algorithm SHA256).Hash -ne $manifest.worker_sha256){throw 'Worker hash mismatch'}
$assets=Join-Path $directory 'assets'
$files=@(Get-ChildItem -LiteralPath $assets -File -Recurse)
if($files.Count -ne @($manifest.assets).Count){throw 'Asset count mismatch'}
$seen=@{}
foreach($asset in $manifest.assets){
 if($asset.path -notmatch '^(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9._-]+$' -or $asset.path -match '(^|/)\.\.?(/|$)' -or $seen.ContainsKey($asset.path)){throw 'Invalid asset path'}
 $seen[$asset.path]=$true
 $file=Join-Path $assets $asset.path
 if((Get-Item -LiteralPath $file).Length -ne $asset.bytes -or (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $asset.sha256){throw 'Asset hash mismatch'}
}
$index=Get-Content -LiteralPath (Join-Path $assets 'index.html') -Raw
if(!$index.Contains('content="'+$manifest.version+'"')){throw 'Release marker mismatch'}
# Include neutral source and generators as build inputs, not only generated copies.
$inputs=@('backend','contracts','scripts/sync-web-layout-contract.mjs','web-next/src','web-next/package.json','web-next/package-lock.json','web-next/index.html','web-next/vite.config.ts','web-next/tsconfig.json')
$changed=@(& git -C $root diff --name-only $manifest.commit HEAD -- @inputs)
if($LASTEXITCODE -ne 0){throw 'Git check failed: source commit or diff unavailable'}
$dirty=@(& git -C $root status --porcelain --untracked-files=all -- @inputs)
if($LASTEXITCODE -ne 0){throw 'Git check failed: status unavailable'}
$runtimeChanges=@($changed | Where-Object {$_ -notmatch '^backend/finance-catalog/(tests|local)/'})
$runtimeDirty=@($dirty | Where-Object {$_ -notmatch '^.{3}backend/finance-catalog/(tests|local)/'})
if($runtimeChanges.Count -or $runtimeDirty.Count){throw 'Runtime source has changed since packaging: rebuild and reverify'}
[ordered]@{packageVerified=$true;sourceCommit=$manifest.commit;assets=$files.Count;workerSha256=$manifest.worker_sha256;readOnly=$true}|ConvertTo-Json
