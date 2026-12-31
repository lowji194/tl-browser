param(
  [string]$DepotTools = "D:\cr\depot_tools",
  [switch]$Apply
)

$ErrorActionPreference = 'Stop'
$pins = Get-Content (Join-Path $PSScriptRoot "..\configs\pins.json") -Raw | ConvertFrom-Json
$vsInstaller = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vs_installer.exe"

Write-Host "=== CRBrowser M1 Prerequisites ==="
Write-Host "Mode: $(if ($Apply) { 'APPLY' } else { 'DRY-RUN (no system changes)' })"
Write-Host "Target depot_tools: $DepotTools"
Write-Host "Pinned depot_tools commit: $($pins.depot_tools.commit)"
Write-Host ""
Write-Host "1) Visual Studio 2026 workloads + Windows 11 SDK 10.0.28000 (chạy bằng quyền Admin):"
Write-Host "   `"$vsInstaller`" modify --installPath `"C:\Program Files\Microsoft Visual Studio\18\Community`" --add Microsoft.VisualStudio.Workload.NativeDesktop --add Microsoft.VisualStudio.Component.VC.ATLMFC --add Microsoft.VisualStudio.Component.Windows11SDK.28000 --includeRecommended --norestart"
Write-Host "   (Hoặc chọn thủ công Windows 11 SDK 10.0.28000.2270 + Debugging Tools for Windows trong Apps & Features)"
Write-Host ""
Write-Host "2) Bật NTFS Long Paths (quyền Admin, khuyến nghị cho checkout Chromium):"
Write-Host "   Set-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name 'LongPathsEnabled' -Value 1"
Write-Host ""
Write-Host "3) Clone depot_tools:"
Write-Host "   git clone $($pins.depot_tools.repo_url) `"$DepotTools`""
Write-Host "   git -C `"$DepotTools`" checkout $($pins.depot_tools.commit)"
Write-Host ""
Write-Host "4) Biến môi trường dự án (chỉ thiết lập trong scripts/fetch-chromium.ps1 & build-chromium.ps1):"
Write-Host "   DEPOT_TOOLS_WIN_TOOLCHAIN=0"
Write-Host "   vs2026_install=C:\Program Files\Microsoft Visual Studio\18\Community"

if (-not $Apply) {
  Write-Host "`nDRY-RUN hoàn tất. Truyền -Apply để clone depot_tools (VS Installer và LongPathsEnabled vẫn cần Admin)."
  exit 0
}

$parent = Split-Path -Parent $DepotTools
if (-not (Test-Path $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }

if (-not (Test-Path (Join-Path $DepotTools ".git"))) {
  git clone $pins.depot_tools.repo_url $DepotTools
  git -C $DepotTools checkout $pins.depot_tools.commit
} else {
  Write-Host "depot_tools đã tồn tại tại $DepotTools (không ghi đè)."
}

$env:PATH = "$DepotTools;$env:PATH"
$env:DEPOT_TOOLS_WIN_TOOLCHAIN = "0"
$env:vs2026_install = "C:\Program Files\Microsoft Visual Studio\18\Community"
Write-Host "Bootstrapping gclient..."
& (Join-Path $DepotTools "gclient.bat") --version
Write-Host "Hoàn tất cài đặt depot_tools. Hãy chạy lại scripts/check-env.ps1 để xác minh."
