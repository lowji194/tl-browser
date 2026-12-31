param(
  [string]$OutFile = "$PSScriptRoot\..\evidence\m1-env-survey.json",
  [string]$DepotTools = "D:\cr\depot_tools"
)

$ErrorActionPreference = 'Continue'
$pinsPath = Join-Path $PSScriptRoot "..\configs\pins.json"
$pins = Get-Content $pinsPath -Raw | ConvertFrom-Json

$os = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor

$disks = Get-PhysicalDisk | ForEach-Object {
  [PSCustomObject]@{
    device_id = $_.DeviceId
    model     = $_.FriendlyName
    media     = $_.MediaType
    bus       = $_.BusType
    size_gb   = [math]::Round($_.Size / 1GB, 2)
  }
}

$partToDisk = @{}
Get-Partition | Where-Object { $_.DriveLetter } | ForEach-Object {
  $partToDisk["$($_.DriveLetter):"] = $_.DiskNumber
}

$volumes = Get-Volume | Where-Object { $_.DriveLetter } | Sort-Object DriveLetter | ForEach-Object {
  $letter = "$($_.DriveLetter):"
  $dn = $partToDisk[$letter]
  $pd = $disks | Where-Object { $_.device_id -eq "$dn" } | Select-Object -First 1
  [PSCustomObject]@{
    drive   = $letter
    label   = $_.FileSystemLabel
    fs      = $_.FileSystem
    size_gb = [math]::Round($_.Size / 1GB, 2)
    free_gb = [math]::Round($_.SizeRemaining / 1GB, 2)
    media   = if ($pd) { $pd.media } else { "Unknown" }
    bus     = if ($pd) { $pd.bus } else { "Unknown" }
  }
}

$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$vsInfo = $null
$vsSelected = @()
if (Test-Path $vswhere) {
  $rawVs = & $vswhere -all -products * -format json 2>$null | ConvertFrom-Json
  $vs2026 = $rawVs | Where-Object { $_.installationVersion -match '^18\.' } | Select-Object -First 1
  if ($vs2026) {
    $vsInfo = [PSCustomObject]@{
      display_name = $vs2026.displayName
      version      = $vs2026.installationVersion
      path         = $vs2026.installationPath
      instance_id  = $vs2026.instanceId
    }
    $statePath = Join-Path $env:ProgramData "Microsoft\VisualStudio\Packages\_Instances\$($vs2026.instanceId)\state.json"
    if (Test-Path $statePath) {
      $st = Get-Content $statePath -Raw | ConvertFrom-Json
      $vsSelected = @($st.selectedPackages | ForEach-Object { $_.id })
    }
  }
}

$sdkRoot = "${env:ProgramFiles(x86)}\Windows Kits\10"
$sdkVersions = @()
if (Test-Path "$sdkRoot\Include") {
  $sdkVersions = @(Get-ChildItem "$sdkRoot\Include" -Directory | Select-Object -ExpandProperty Name)
}
$hasDebuggersX64 = Test-Path "$sdkRoot\Debuggers\x64\cdb.exe"

$longPaths = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem' -Name 'LongPathsEnabled' -ErrorAction SilentlyContinue).LongPathsEnabled

$tools = @{}
foreach ($name in @('git','python','node','npm','ninja','gclient','gn','clang-cl','cl','pwsh')) {
  $c = Get-Command $name -ErrorAction SilentlyContinue
  $tools[$name] = if ($c) { $c.Source } else { $null }
}
$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
$tools['rustc'] = if (Test-Path "$cargoBin\rustc.exe") { "$cargoBin\rustc.exe" } else { $tools['rustc'] }
$tools['cargo'] = if (Test-Path "$cargoBin\cargo.exe") { "$cargoBin\cargo.exe" } else { $tools['cargo'] }
$tools['depot_tools_dir'] = if (Test-Path $DepotTools) { $DepotTools } else { $null }

$hasNativeDesktop = $vsSelected -contains 'Microsoft.VisualStudio.Workload.NativeDesktop'
$hasAtlMfc = $vsSelected -contains 'Microsoft.VisualStudio.Component.VC.ATLMFC'
$hasSdk28000 = ($sdkVersions | Where-Object { $_ -like '10.0.28000*' }).Count -gt 0

$runningBrowsers = @(Get-Process -ErrorAction SilentlyContinue |
  Where-Object { $_.ProcessName -match '^(chrome|msedge|browser|BananaBrowser-Portable-x64|msedgewebview2)$' } |
  Group-Object ProcessName |
  ForEach-Object { [PSCustomObject]@{ name = $_.Name; count = $_.Count } })

$bananaRef = $pins.banana_browser.local_reference_path
$bananaHead = if (Test-Path $bananaRef) { (git -C $bananaRef rev-parse HEAD 2>$null).Trim() } else { $null }
$bananaExe = "E:\Download\BananaBrowser-Portable-x64.exe"
$bananaSha = if (Test-Path $bananaExe) { (Get-FileHash $bananaExe -Algorithm SHA256).Hash } else { $null }

$checks = [PSCustomObject]@{
  vs2026_installed          = [bool]$vsInfo
  vs_native_desktop         = [bool]$hasNativeDesktop
  vs_atl_mfc                = [bool]$hasAtlMfc
  windows_sdk_10_0_28000    = [bool]$hasSdk28000
  debugging_tools_x64       = [bool]$hasDebuggersX64
  depot_tools_present       = [bool]($tools['gclient'] -or (Test-Path (Join-Path $DepotTools 'gclient.bat')))
  ntfs_long_paths_enabled   = ($longPaths -eq 1)
  git_present               = [bool]$tools['git']
  python_present            = [bool]$tools['python']
  node_present              = [bool]$tools['node']
  banana_commit_matches     = ($bananaHead -eq $pins.banana_browser.commit)
  banana_exe_sha256_matches = ($bananaSha -eq $pins.banana_browser.portable_exe_sha256)
}

$readyForChromiumBuild = (
  $checks.vs2026_installed -and
  $checks.vs_native_desktop -and
  $checks.vs_atl_mfc -and
  $checks.windows_sdk_10_0_28000 -and
  $checks.debugging_tools_x64 -and
  $checks.depot_tools_present -and
  $checks.git_present
)

$report = [PSCustomObject]@{
  captured_at               = (Get-Date).ToString("o")
  pinned_chromium_tag       = $pins.chromium.tag
  pinned_chromium_commit    = $pins.chromium.commit
  os                        = [PSCustomObject]@{ caption = $os.Caption; build = $os.BuildNumber; version = $os.Version }
  cpu                       = [PSCustomObject]@{ name = $cpu.Name; cores = $cpu.NumberOfCores; logical = $cpu.NumberOfLogicalProcessors }
  ram_total_gib             = [math]::Round($os.TotalVisibleMemorySize / 1MB, 2)
  ram_free_gib              = [math]::Round($os.FreePhysicalMemory / 1MB, 2)
  volumes                   = $volumes
  visual_studio_2026        = $vsInfo
  windows_sdk_versions      = $sdkVersions
  long_paths_enabled        = $longPaths
  tools                     = $tools
  running_browsers_untouched = $runningBrowsers
  banana_head               = $bananaHead
  banana_exe_sha256         = $bananaSha
  checks                    = $checks
  ready_for_chromium_build  = $readyForChromiumBuild
}

$outDir = Split-Path -Parent $OutFile
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
$report | ConvertTo-Json -Depth 6 | Set-Content -Path $OutFile -Encoding UTF8
Write-Host "Saved environment survey to: $OutFile"
$checks | Format-List
Write-Host "READY_FOR_CHROMIUM_BUILD: $readyForChromiumBuild"
