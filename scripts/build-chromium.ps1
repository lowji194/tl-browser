param(
  [string]$ChromiumRoot = "D:\cr\src",
  [string]$DepotTools = "D:\cr\depot_tools",
  [ValidateSet("debug", "release")]
  [string]$Config = "release",
  [string]$Target = "chrome",
  [switch]$Incremental
)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path $ChromiumRoot)) { throw "Không tìm thấy CHROMIUM_ROOT tại $ChromiumRoot." }
if (-not (Test-Path (Join-Path $DepotTools "gn.bat"))) { throw "Không tìm thấy gn.bat trong $DepotTools." }

$outSub = if ($Config -eq "debug") { "out\Debug" } else { "out\Release" }
$outDir = Join-Path $ChromiumRoot $outSub
$gnArgsTemplate = Join-Path $PSScriptRoot "..\configs\gn-args\$Config.gn"
$evidenceDir = Join-Path $PSScriptRoot "..\evidence"
if (-not (Test-Path $evidenceDir)) { New-Item -ItemType Directory -Path $evidenceDir -Force | Out-Null }

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$kind = if ($Incremental) { "incremental" } else { "full" }
$logFile = Join-Path $evidenceDir "m1-build-$Config-$kind-$stamp.log"
$metaFile = Join-Path $evidenceDir "m1-build-$Config-$kind-$stamp.json"

$env:PATH = "$DepotTools;$env:PATH"
$env:DEPOT_TOOLS_WIN_TOOLCHAIN = "0"
$env:DEPOT_TOOLS_UPDATE = "0"
$env:vs2026_install = "C:\Program Files\Microsoft Visual Studio\18\Community"

$commit = (git -C $ChromiumRoot rev-parse HEAD).Trim()
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
Copy-Item -Path $gnArgsTemplate -Destination (Join-Path $outDir "args.gn") -Force

$sw = [System.Diagnostics.Stopwatch]::StartNew()
Push-Location $ChromiumRoot
try {
  "=== GN GEN ($Config / $commit) ===" | Tee-Object -FilePath $logFile
  & (Join-Path $DepotTools "gn.bat") gen $outSub 2>&1 | Tee-Object -FilePath $logFile -Append
  if ($LASTEXITCODE -ne 0) { throw "gn gen thất bại (exit $LASTEXITCODE)." }

  "=== AUTONINJA $Target ($Config / $kind) ===" | Tee-Object -FilePath $logFile -Append
  & (Join-Path $DepotTools "autoninja.bat") -C $outSub $Target 2>&1 | Tee-Object -FilePath $logFile -Append
  if ($LASTEXITCODE -ne 0) { throw "autoninja thất bại (exit $LASTEXITCODE)." }
} finally {
  Pop-Location
  $sw.Stop()
}

$exePath = Join-Path $outDir "chrome.exe"
$meta = [PSCustomObject]@{
  completed_at     = (Get-Date).ToString("o")
  config           = $Config
  kind             = $kind
  target           = $Target
  chromium_root    = $ChromiumRoot
  chromium_commit  = $commit
  elapsed_seconds  = [math]::Round($sw.Elapsed.TotalSeconds, 2)
  exe_path         = $exePath
  exe_exists       = (Test-Path $exePath)
  exe_sha256       = if (Test-Path $exePath) { (Get-FileHash $exePath -Algorithm SHA256).Hash } else { $null }
  log_file         = $logFile
}
$meta | ConvertTo-Json -Depth 4 | Set-Content -Path $metaFile -Encoding UTF8
Write-Host "Build $Config ($kind) xong trong $($meta.elapsed_seconds)s -> $exePath"
