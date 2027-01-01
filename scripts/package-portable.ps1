param(
  [string]$ReleaseDir = "D:\cr\src\out\Release",
  [string]$OutDir = ""
)

if (-not $OutDir) {
  $OutDir = Join-Path (Split-Path -Parent $PSScriptRoot) "dist\portable"
}
$ErrorActionPreference = "Stop"

if (-not (Test-Path "$ReleaseDir\chrome.exe")) {
  throw "Không tìm thấy $ReleaseDir\chrome.exe"
}

if (Test-Path $OutDir) {
  Remove-Item $OutDir -Recurse -Force
}
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null

# Required runtime files (no debug PDBs, no personal user-data).
$items = @(
  "chrome.exe",
  "chrome.dll",
  "chrome_elf.dll",
  "chrome_100_percent.pak",
  "chrome_200_percent.pak",
  "resources.pak",
  "icudtl.dat",
  "v8_context_snapshot.bin",
  "snapshot_blob.bin",
  "d3dcompiler_47.dll",
  "libEGL.dll",
  "libGLESv2.dll",
  "vk_swiftshader.dll",
  "vk_swiftshader_icd.json",
  "vulkan-1.dll",
  "dxil.dll",
  "dxcompiler.dll",
  "chrome_proxy.exe",
  "chrome_pwa_launcher.exe",
  "chrome_wer.dll",
  "elevation_service.exe",
  "elevated_tracing_service.exe",
  "eventlog_provider.dll",
  "notification_helper.exe",
  "dbgcore.dll",
  "dbghelp.dll",
  "msvcp140.dll",
  "msvcp140_atomic_wait.dll",
  "vccorlib140.dll",
  "vcruntime140.dll",
  "vcruntime140_1.dll",
  "First Run"
)

foreach ($name in $items) {
  $src = Join-Path $ReleaseDir $name
  if (Test-Path $src) {
    Copy-Item $src -Destination $OutDir -Force
  }
}

# Required Windows side-by-side version manifest (e.g. 159.0.8154.113.manifest).
Get-ChildItem $ReleaseDir -Filter "*.manifest" -File | ForEach-Object {
  Copy-Item $_.FullName -Destination $OutDir -Force
}

# Copy ONLY Vietnamese (vi) and English (en-US) locale packs (strips 220+ unused languages).
$localesSrc = Join-Path $ReleaseDir "locales"
$localesDst = Join-Path $OutDir "locales"
if (Test-Path $localesSrc) {
  New-Item -ItemType Directory -Path $localesDst -Force | Out-Null
  foreach ($loc in @("vi.pak", "vi.pak.info", "en-US.pak", "en-US.pak.info")) {
    $lf = Join-Path $localesSrc $loc
    if (Test-Path $lf) {
      Copy-Item $lf -Destination $localesDst -Force
    }
  }
}

foreach ($dirName in @("MEIPreload", "PrivacySandboxAttestationsPreloaded", "tl_extensions")) {
  $srcDir = Join-Path $ReleaseDir $dirName
  if (Test-Path $srcDir) {
    Copy-Item $srcDir -Destination (Join-Path $OutDir $dirName) -Recurse -Force
  }
}

# Strip any .git folders (read-only object files break File.Copy overwrite on updates).
Get-ChildItem -Path (Join-Path $OutDir "tl_extensions") -Directory -Recurse -Force -Filter ".git" -ErrorAction SilentlyContinue | ForEach-Object {
  Get-ChildItem $_.FullName -Recurse -Force -ErrorAction SilentlyContinue | ForEach-Object { $_.Attributes = 'Normal' }
  Remove-Item $_.FullName -Recurse -Force -ErrorAction SilentlyContinue
}

# Bundle standalone MCP server right beside TLBrowser.exe so config stays self-contained.
$mcpSrc = Join-Path (Split-Path -Parent $PSScriptRoot) "mcp\server.mjs"
if (Test-Path $mcpSrc) {
  $mcpDstDir = Join-Path $OutDir "mcp"
  New-Item -ItemType Directory -Path $mcpDstDir -Force | Out-Null
  Copy-Item $mcpSrc -Destination (Join-Path $mcpDstDir "server.mjs") -Force
}

# Bundle built-in Cloudflare WARP SOCKS5 helper (no separate 1.1.1.1 app or VPN driver).
$warpSrc = Join-Path (Split-Path -Parent $PSScriptRoot) "tools\warp\wireproxy.exe"
if (Test-Path $warpSrc) {
  $warpDstDir = Join-Path $OutDir "warp"
  New-Item -ItemType Directory -Path $warpDstDir -Force | Out-Null
  Copy-Item $warpSrc -Destination (Join-Path $warpDstDir "wireproxy.exe") -Force
}

# Portable copy named TLBrowser.exe (chrome.exe kept alongside for subprocess compatibility).
Copy-Item (Join-Path $ReleaseDir "chrome.exe") -Destination (Join-Path $OutDir "TLBrowser.exe") -Force
$brandIco = Join-Path (Split-Path -Parent $PSScriptRoot) "assets\branding\tl-browser.ico"
if (Test-Path $brandIco) {
  Copy-Item $brandIco -Destination (Join-Path $OutDir "tl-browser.ico") -Force
}

# Portable launcher strictly bound to its own local user-data folder.
$launcher = @'
@echo off
setlocal
set "APP_DIR=%~dp0"
set "DATA_DIR=%APP_DIR%user-data"
if not exist "%DATA_DIR%" mkdir "%DATA_DIR%"
start "" "%APP_DIR%TLBrowser.exe" --user-data-dir="%DATA_DIR%" --no-first-run --no-default-browser-check --no-pings --disk-cache-size=536870912 %*
'@
Set-Content -Path (Join-Path $OutDir "run-portable.cmd") -Value $launcher -Encoding ASCII

# Generate SHA-256 manifest for package integrity verification.
$manifest = @()
Get-ChildItem $OutDir -Recurse -File | ForEach-Object {
  $rel = $_.FullName.Substring($OutDir.Length + 1).Replace('\', '/')
  $hash = (Get-FileHash -Path $_.FullName -Algorithm SHA256).Hash.ToLower()
  $manifest += [PSCustomObject]@{ path = $rel; size = $_.Length; sha256 = $hash }
}
$meta = [PSCustomObject]@{
  created_at = (Get-Date).ToString("o")
  chromium_base = "159.0.8154.113"
  schema_version = 4
  file_count = $manifest.Count
  files = $manifest
}
$meta | ConvertTo-Json -Depth 4 | Set-Content -Path (Join-Path $OutDir "manifest-sha256.json") -Encoding UTF8

$totalMb = [math]::Round(((Get-ChildItem $OutDir -Recurse -File | Measure-Object Length -Sum).Sum / 1MB), 1)
Write-Output "PORTABLE_READY=$OutDir FILES=$($manifest.Count) SIZE_MB=$totalMb"
