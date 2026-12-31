param(
  [Parameter(Mandatory = $true)][ValidateSet("backup", "restore")][string]$Mode,
  [Parameter(Mandatory = $true)][string]$ProfileDir,
  [Parameter(Mandatory = $true)][string]$SnapshotDir,
  [int]$BinarySchemaVersion = 4
)
$ErrorActionPreference = "Stop"

function Read-SchemaVersion([string]$dir) {
  $f = Join-Path $dir "Default\crb_containers.json"
  if (-not (Test-Path $f)) { return 0 }
  try {
    $j = Get-Content $f -Raw | ConvertFrom-Json
    return [int]($j.schema_version)
  } catch { return -1 }
}

if ($Mode -eq "backup") {
  if (-not (Test-Path $ProfileDir)) { throw "Không tìm thấy profile: $ProfileDir" }
  if (Test-Path $SnapshotDir) { Remove-Item $SnapshotDir -Recurse -Force }
  New-Item -ItemType Directory -Path "$SnapshotDir\Default" -Force | Out-Null

  $targets = @("crb_containers.json", "crb_m5.json", "crb_session_tabs.json", "Bookmarks", "Preferences")
  $copied = @()
  foreach ($t in $targets) {
    $src = Join-Path "$ProfileDir\Default" $t
    if (Test-Path $src) {
      Copy-Item $src -Destination (Join-Path "$SnapshotDir\Default" $t) -Force
      $copied += $t
    }
  }
  $schema = Read-SchemaVersion $ProfileDir
  [PSCustomObject]@{
    created_at = (Get-Date).ToString("o")
    schema_version = $schema
    files = $copied
  } | ConvertTo-Json -Depth 3 | Set-Content -Path (Join-Path $SnapshotDir "snapshot-meta.json") -Encoding UTF8
  Write-Output "BACKUP_OK schema=$schema files=$($copied.Count) -> $SnapshotDir"
  exit 0
}

if ($Mode -eq "restore") {
  $metaPath = Join-Path $SnapshotDir "snapshot-meta.json"
  if (-not (Test-Path $metaPath)) { throw "Snapshot thiếu snapshot-meta.json" }
  $meta = Get-Content $metaPath -Raw | ConvertFrom-Json
  if ([int]$meta.schema_version -gt $BinarySchemaVersion) {
    throw "Từ chối khôi phục: snapshot schema $($meta.schema_version) mới hơn binary ($BinarySchemaVersion)."
  }
  # Ensure target profile is not locked by a running browser instance.
  $lock = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like "*$ProfileDir*" }
  if ($lock) { throw "Profile đang được tiến trình chrome.exe sử dụng; hãy đóng trước khi khôi phục." }
  New-Item -ItemType Directory -Path "$ProfileDir\Default" -Force | Out-Null
  foreach ($t in $meta.files) {
    $src = Join-Path "$SnapshotDir\Default" $t
    if (Test-Path $src) {
      Copy-Item $src -Destination (Join-Path "$ProfileDir\Default" $t) -Force
    }
  }
  Write-Output "RESTORE_OK schema=$($meta.schema_version) files=$($meta.files.Count) -> $ProfileDir"
}
