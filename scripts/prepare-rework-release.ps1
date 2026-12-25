# Offline release package only: placeholder bindings, no secret, no network deployment.
param([string]$Wrangler)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
. (Join-Path $PSScriptRoot 'rework-runtime-inputs.ps1')
$sourceCommit = Get-ReworkHead $root
$release = (Get-Content -LiteralPath (Join-Path $root 'web-next/src/core/release-manifest.json') -Raw | ConvertFrom-Json).id
if ($release -notmatch '^[a-z0-9-]+$') { throw 'Invalid release identifier' }
Assert-ReworkRuntime $root $sourceCommit -ExactHead
if (-not $Wrangler) { $Wrangler = Join-Path (Split-Path $root -Parent) 'node_modules/.bin/wrangler.cmd' }
$Wrangler = (Resolve-Path -LiteralPath $Wrangler).Path
$out = Join-Path $env:TEMP ('lifeos-rework-production-package-' + [guid]::NewGuid().ToString('N'))
$assets = Join-Path $out 'assets'
New-Item -ItemType Directory -Path $assets | Out-Null
# Build directly into this unique directory. Never use a previous web-next/dist.
Push-Location (Join-Path $root 'web-next')
try {
  & npm run build -- --outDir $assets
  if($LASTEXITCODE -ne 0){throw 'Fresh web build failed'}
} finally { Pop-Location }
Assert-ReworkRuntime $root $sourceCommit -ExactHead
$index = Join-Path $assets 'index.html'
$html = [IO.File]::ReadAllText($index)
if($html.Contains('lifeos-published-release') -or -not $html.Contains('</head>')){throw 'Unexpected HTML artifact'}
$html = $html.Replace('</head>', ('<meta name="lifeos-published-release" content="'+$release+'"></head>'))
[IO.File]::WriteAllText($index,$html,(New-Object System.Text.UTF8Encoding($false)))
$dataset = [guid]::NewGuid().ToString()
$config = [ordered]@{
  name = 'lifeos-production-package-dry-run-never-prod'
  main = Join-Path $root 'backend/production/worker.mjs'
  compatibility_date = '2026-12-01'
  workers_dev = $false
  preview_urls = $false
  assets = @{ directory = $assets; binding = 'ASSETS'; run_worker_first = $true }
  vars = @{ LIFEOS_RELEASE_MODE = 'production'; LIFEOS_DATASET_ID = $dataset; DATASET_PRINCIPAL = "nas:$dataset"; LIFEOS_ALLOWED_ORIGINS = '["https://production-shaped.invalid"]'; LIFEOS_RELEASE_ACCESS = 'normal' }
  d1_databases = @(@{ binding = 'DB'; database_name = 'lifeos-placeholder-not-created'; database_id = '00000000-0000-0000-0000-000000000000' })
  ratelimits = @(@{name='AUTH_LIMITER';namespace_id='9999999';simple=@{limit=5;period=60}})
}
$configPath = Join-Path $out 'wrangler.json'
$config | ConvertTo-Json -Depth 10 | Set-Content -Encoding utf8 -LiteralPath $configPath
$env:WRANGLER_SEND_METRICS = 'false'
$bundle=Join-Path $out 'bundle'
& $Wrangler deploy --dry-run --no-autoconfig --config $configPath --outdir $bundle
if($LASTEXITCODE -ne 0){throw 'Dry run failed'}
$worker=Join-Path $bundle 'worker.js'
$env:LIFEOS_PRODUCTION_SHAPE_BUNDLE=$worker
try{ & node --test (Join-Path $root 'backend/finance-catalog/tests/production-adapter-d1.test.mjs'); if($LASTEXITCODE -ne 0){throw 'Bundled gateway test failed'} }
finally{Remove-Item Env:LIFEOS_PRODUCTION_SHAPE_BUNDLE -ErrorAction SilentlyContinue}
# Guard the same commit and clean runtime inputs after bundle/test, before freezing hashes.
Assert-ReworkRuntime $root $sourceCommit -ExactHead
$manifest=[ordered]@{
 version=$release
 commit=$sourceCommit
 build_provenance='fresh-source-v1'
 worker_sha256=(Get-FileHash -LiteralPath $worker -Algorithm SHA256).Hash
 assets=@(Get-ChildItem -LiteralPath $assets -File -Recurse | Sort-Object FullName | ForEach-Object {[ordered]@{path=$_.FullName.Substring($assets.Length+1).Replace('\','/');bytes=$_.Length;sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash}})
}
Assert-ReworkRuntime $root $sourceCommit -ExactHead
$manifest|ConvertTo-Json -Depth 5|Set-Content -Encoding utf8 -LiteralPath (Join-Path $out 'package-manifest.json')
Write-Output ("Local verified package: " + $out)
Write-Output ("Worker SHA256: " + $manifest.worker_sha256 + "; assets: " + $manifest.assets.Count)
