# Chạy script này trong PowerShell với quyền Administrator:
#   pwsh -NoProfile -ExecutionPolicy Bypass -File "C:\Users\Admin\.gemini\antigravity\scratch\cr-browser\scripts\setup-admin-prereqs.ps1"
$ErrorActionPreference = 'Stop'

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator
)
if (-not $isAdmin) {
  Write-Error "Script này cần chạy bằng quyền Administrator (Run as Administrator)."
  exit 1
}

$evidenceDir = Join-Path $PSScriptRoot "..\evidence"
if (-not (Test-Path $evidenceDir)) { New-Item -ItemType Directory -Path $evidenceDir -Force | Out-Null }
$logFile = Join-Path $evidenceDir "m1-admin-prereqs-$(Get-Date -Format 'yyyyMMdd-HHmmss').log"

"=== CRBrowser M1 Admin Prerequisites ($(Get-Date -Format 'o')) ===" | Tee-Object -FilePath $logFile

Write-Host "[1/3] Bật NTFS LongPathsEnabled = 1..."
Set-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name 'LongPathsEnabled' -Value 1
$lp = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name 'LongPathsEnabled').LongPathsEnabled
"LongPathsEnabled = $lp" | Tee-Object -FilePath $logFile -Append

Write-Host "[2/3] Cài Visual Studio 2026 C++ workloads + Windows 11 SDK 10.0.28000..."
$setupExe = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\setup.exe"
if (-not (Test-Path $setupExe)) {
  throw "Không tìm thấy Visual Studio Installer setup.exe tại $setupExe"
}
$vsArgString = 'modify --installPath "C:\Program Files\Microsoft Visual Studio\18\Community" --add Microsoft.VisualStudio.Workload.NativeDesktop --add Microsoft.VisualStudio.Component.VC.ATLMFC --add Microsoft.VisualStudio.Component.Windows11SDK.28000 --includeRecommended --quiet --norestart'
"Chạy: `"$setupExe`" $vsArgString" | Tee-Object -FilePath $logFile -Append
$p = Start-Process -FilePath $setupExe -ArgumentList $vsArgString -Wait -PassThru
$vsExit = $p.ExitCode
"VS setup.exe exit code: $vsExit" | Tee-Object -FilePath $logFile -Append
if ($vsExit -ne 0 -and $vsExit -ne 3010) {
  throw "VS setup.exe thất bại (exit code $vsExit)."
}

Write-Host "[3/3] Kiểm tra Debugging Tools for Windows (x64\cdb.exe)..."
$cdb = "${env:ProgramFiles(x86)}\Windows Kits\10\Debuggers\x64\cdb.exe"
if (Test-Path $cdb) {
  "Debugging Tools x64 OK: $cdb" | Tee-Object -FilePath $logFile -Append
} else {
  Write-Warning "Chưa thấy $cdb."
  Write-Warning "Hãy mở Control Panel / Installed apps -> Windows Software Development Kit -> Change -> tích chọn 'Debugging Tools for Windows'."
  "Debugging Tools x64 MISSING: $cdb" | Tee-Object -FilePath $logFile -Append
}

Write-Host "`nChạy lại kiểm tra môi trường:"
pwsh -NoProfile -File (Join-Path $PSScriptRoot "check-env.ps1") | Tee-Object -FilePath $logFile -Append
Write-Host "Hoàn tất. Log lưu tại: $logFile"
