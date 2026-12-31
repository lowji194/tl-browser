param(
  [string]$ChromiumRoot = "D:\cr\src",
  [string]$DepotTools = "D:\cr\depot_tools",
  [switch]$WithHistory,
  [switch]$Apply
)

$ErrorActionPreference = 'Stop'
$pins = Get-Content (Join-Path $PSScriptRoot "..\configs\pins.json") -Raw | ConvertFrom-Json
$tag = $pins.chromium.tag
$commit = $pins.chromium.commit
$rootDir = Split-Path -Parent $ChromiumRoot

Write-Host "=== CRBrowser M1 Fetch Chromium ==="
Write-Host "Mode: $(if ($Apply) { 'APPLY' } else { 'DRY-RUN' })"
Write-Host "Root dir: $rootDir | CHROMIUM_ROOT: $ChromiumRoot | DepotTools: $DepotTools"
Write-Host "Target: refs/tags/$tag ($commit)"
Write-Host "History: $(if ($WithHistory) { 'FULL' } else { 'NO_HISTORY (gọn dung lượng cho SSD)' })"

$drive = (Split-Path -Qualifier $rootDir)
$vol = Get-Volume -DriveLetter $drive.TrimEnd(':') -ErrorAction SilentlyContinue
if ($vol) {
  $freeGb = [math]::Round($vol.SizeRemaining / 1GB, 2)
  Write-Host "Drive $drive ($($vol.FileSystem)) free: $freeGb GB"
  if ($vol.FileSystem -ne 'NTFS') { throw "Ổ $drive không phải NTFS." }
  if ($freeGb -lt 120) { throw "Ổ $drive chỉ còn $freeGb GB trống (< 120 GB khuyến nghị tối thiểu)." }
}

if (-not $Apply) {
  Write-Host "`nDRY-RUN hoàn tất. Truyền -Apply sau khi đã duyệt ổ đĩa và cài đủ prerequisites."
  exit 0
}

if (-not (Test-Path (Join-Path $DepotTools "gclient.bat"))) {
  throw "Không tìm thấy depot_tools tại $DepotTools. Chạy install-prereqs.ps1 trước."
}

$env:PATH = "$DepotTools;$env:PATH"
$env:DEPOT_TOOLS_WIN_TOOLCHAIN = "0"
$env:vs2026_install = "C:\Program Files\Microsoft Visual Studio\18\Community"

if (-not (Test-Path $rootDir)) { New-Item -ItemType Directory -Path $rootDir -Force | Out-Null }
Push-Location $rootDir
try {
  $gclientFile = Join-Path $rootDir ".gclient"
  if (-not (Test-Path $gclientFile)) {
    $spec = @"
solutions = [
  {
    "name": "src",
    "url": "$($pins.chromium.repo_url)",
    "managed": False,
    "custom_deps": {},
    "custom_vars": {
      "checkout_pgo_profiles": False,
    },
  },
]
"@
    Set-Content -Path $gclientFile -Value $spec -Encoding ASCII
  }

  $syncArgs = @("sync", "--revision", "src@$commit", "--with_branch_heads", "--with_tags")
  if (-not $WithHistory) { $syncArgs += "--no-history" }
  $syncArgs += "--nohooks"

  Write-Host "Running: gclient $($syncArgs -join ' ')"
  & (Join-Path $DepotTools "gclient.bat") @syncArgs
  if ($LASTEXITCODE -ne 0) { throw "gclient sync thất bại (exit $LASTEXITCODE)." }

  git -C $ChromiumRoot config core.longpaths true
  Write-Host "Running: gclient runhooks"
  & (Join-Path $DepotTools "gclient.bat") runhooks
  if ($LASTEXITCODE -ne 0) { throw "gclient runhooks thất bại (exit $LASTEXITCODE)." }

  $actual = (git -C $ChromiumRoot rev-parse HEAD).Trim()
  Write-Host "Checked out chromium/src HEAD: $actual"
  if ($actual -ne $commit) { throw "HEAD không khớp commit ghim ($commit)." }
} finally {
  Pop-Location
}
