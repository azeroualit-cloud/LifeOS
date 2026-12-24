# Bundle validation only. Never uploads, creates a DB, binds production, or
# loads real data. The all-zero database id and absent password are deliberate.
param([string]$Wrangler)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (-not $Wrangler) {
    $Wrangler = Join-Path (Split-Path $root -Parent) 'node_modules/.bin/wrangler.cmd'
}
$Wrangler = (Resolve-Path -LiteralPath $Wrangler).Path
$dist = Join-Path $root 'web-next/dist'
if (-not (Test-Path -LiteralPath (Join-Path $dist 'index.html'))) { throw 'Build web-next first.' }
if (Select-String -LiteralPath (Join-Path $dist 'index.html') -Pattern 'lifeos-published-release' -Quiet) {
    throw 'Staging build must not advertise publication.'
}
$out = Join-Path $env:TEMP ('lifeos-rework-dryrun-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $out | Out-Null
$config = [ordered]@{
    name = 'lifeos-rework-dry-run-never-prod'
    main = Join-Path $root 'backend/stage/worker.mjs'
    compatibility_date = '2026-12-01'
    workers_dev = $false
    preview_urls = $false
    assets = @{ directory = $dist; binding = 'ASSETS'; run_worker_first = $true }
    vars = @{ LIFEOS_STAGE_MODE = 'synthetic'; DATASET_PRINCIPAL = 'synthetic' }
    d1_databases = @(@{
        binding = 'DB'
        database_name = 'lifeos-synthetic-placeholder-not-created'
        database_id = '00000000-0000-0000-0000-000000000000'
    })
}
$configPath = Join-Path $out 'wrangler.json'
$config | ConvertTo-Json -Depth 10 | Set-Content -Encoding utf8 -LiteralPath $configPath
$env:WRANGLER_SEND_METRICS = 'false'
$bundle = Join-Path $out 'bundle'
& $Wrangler deploy --dry-run --no-autoconfig --config $configPath --outdir $bundle
if ($LASTEXITCODE -ne 0) { throw 'Wrangler dry-run failed.' }
Write-Output 'Dry run only. Build hashes:'
Get-ChildItem -LiteralPath $bundle -File -Recurse | Get-FileHash -Algorithm SHA256 | Select-Object Algorithm,Hash,Path
Get-FileHash -LiteralPath (Join-Path $dist 'index.html') -Algorithm SHA256

& node (Join-Path $root 'backend/finance-catalog/local/check-bundle.mjs') (Join-Path $bundle 'worker.js')
if ($LASTEXITCODE -ne 0) { throw 'Bundled Worker synthetic smoke failed.' }
