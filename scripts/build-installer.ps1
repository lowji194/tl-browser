param(
  [switch]$SelfContained = $false
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$ProjPath = Join-Path $RepoRoot "installer\TLBrowserSetup.csproj"
$OutDir = Join-Path $RepoRoot "dist\installer"

New-Item -ItemType Directory -Path $OutDir -Force | Out-Null

$scFlag = if ($SelfContained) { "true" } else { "false" }
dotnet publish $ProjPath -c Release -r win-x64 --self-contained $scFlag -p:PublishSingleFile=true -o $OutDir

$exe = Join-Path $OutDir "TLBrowserSetup.exe"
if (-not (Test-Path $exe)) {
  throw "Build finished but TLBrowserSetup.exe was not produced at $exe"
}
$mb = [math]::Round((Get-Item $exe).Length / 1MB, 2)
"INSTALLER_READY=$exe SIZE_MB=$mb SELF_CONTAINED=$scFlag"
