# Shared runtime-input policy for offline package preparation and verification.
# Build products, dependencies, docs and test/local fixtures are not source inputs.
$ReworkRuntimeInputs = @('backend','contracts','scripts/sync-web-layout-contract.mjs','scripts/prepare-rework-release.ps1','scripts/rework-runtime-inputs.ps1','web-next/src','web-next/public','web-next/.env*','web-next/package.json','web-next/package-lock.json','web-next/index.html','web-next/vite.config.ts','web-next/tsconfig.json')
function Get-ReworkHead([string]$Root) {
    $head = (& git -C $Root rev-parse --verify HEAD)
    if($LASTEXITCODE -ne 0 -or $head -notmatch '^[a-f0-9]{40}$'){throw 'Git check failed: source commit unavailable'}
    return $head
}
function Assert-ReworkRuntime([string]$Root,[string]$SourceCommit,[switch]$ExactHead) {
    $head=Get-ReworkHead $Root
    if($ExactHead -and $head -ne $SourceCommit){throw 'Source commit changed during packaging: rebuild and reverify'}
    $changed=@(& git -C $Root diff --no-renames --name-only $SourceCommit $head -- @ReworkRuntimeInputs)
    if($LASTEXITCODE -ne 0){throw 'Git check failed: source commit or diff unavailable'}
    $dirty=@(& git -C $Root status --porcelain --no-renames --untracked-files=all -- @ReworkRuntimeInputs)
    if($LASTEXITCODE -ne 0){throw 'Git check failed: status unavailable'}
    $runtimeChanges=@($changed | Where-Object {$_ -notmatch '^backend/finance-catalog/(tests|local)/'})
    $runtimeDirty=@($dirty | Where-Object {$_ -notmatch '^.{3}backend/finance-catalog/(tests|local)/'})
    if($runtimeChanges.Count -or $runtimeDirty.Count){throw 'Runtime source has changed since packaging: rebuild and reverify'}
}
