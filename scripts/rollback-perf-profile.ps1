param(
  [string]$UserDataDir = "$env:LOCALAPPDATA\TL Browser\User Data",
  [string]$BackupDir = "$env:USERPROFILE\.crbrowser-perf-backup"
)
$ErrorActionPreference = "Stop"

$busy = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object {
  $_.ExecutablePath -like 'D:\cr\src*' -or $_.ExecutablePath -like '*cr-browser*'
}
if ($busy) {
  throw "Vui lòng đóng cửa sổ TL Browser trước khi khôi phục cấu hình."
}

$lsOrig = Join-Path $BackupDir "Local State.orig"
$pfOrig = Join-Path $BackupDir "Preferences.orig"
if (Test-Path $lsOrig) {
  Copy-Item $lsOrig (Join-Path $UserDataDir "Local State") -Force
  Write-Output "RESTORED=Local State"
}
if (Test-Path $pfOrig) {
  Copy-Item $pfOrig (Join-Path $UserDataDir "Default\Preferences") -Force
  Write-Output "RESTORED=Preferences"
}
