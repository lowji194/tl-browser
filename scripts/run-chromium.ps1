param(
  [Parameter(Mandatory = $true)]
  [string]$ExePath,
  [string]$ProfileName = "dev-isolated",
  [string]$Url = "about:blank",
  [int]$CdpPort = 0
)

$ErrorActionPreference = 'Stop'
if (-not (Test-Path $ExePath)) { throw "Không tìm thấy binary tại $ExePath." }

$runtimeRoot = Join-Path $PSScriptRoot "..\.runtime\user-data"
$userDataDir = Join-Path $runtimeRoot $ProfileName
if (-not (Test-Path $userDataDir)) { New-Item -ItemType Directory -Path $userDataDir -Force | Out-Null }

# Bảo vệ an toàn: đảm bảo user-data-dir nằm trong .runtime của dự án
$resolved = (Resolve-Path $userDataDir).Path
$resolvedRoot = (Resolve-Path $runtimeRoot).Path
if (-not $resolved.StartsWith($resolvedRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "user-data-dir không nằm trong thư mục cách ly của dự án: $resolved"
}

$args = @(
  "--user-data-dir=$resolved",
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-sync",
  "--window-size=1280,900"
)
if ($CdpPort -gt 0) {
  $args += "--remote-debugging-port=$CdpPort"
  $args += "--remote-debugging-address=127.0.0.1"
}
$args += $Url

Write-Host "Khởi chạy cách ly: $ExePath"
Write-Host "User data dir: $resolved"
$proc = Start-Process -FilePath $ExePath -ArgumentList $args -PassThru
Write-Host "PID: $($proc.Id) | Created: $($proc.StartTime.ToString('o'))"
