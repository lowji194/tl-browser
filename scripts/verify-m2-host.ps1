param(
  [string]$ExePath = "D:\cr\src\out\Release\chrome.exe",
  [string]$RunName = "m2-proto-run1"
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$evidenceDir = Join-Path $root "evidence"
$runtimeDir = Join-Path $root ".runtime\m2-profiles\$RunName"
$stateFile = Join-Path $runtimeDir "crb-host-state.json"
$outJson = Join-Path $evidenceDir "m2-host-verification.json"

if (Test-Path $runtimeDir) { Remove-Item $runtimeDir -Recurse -Force }
New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null
New-Item -ItemType Directory -Path $evidenceDir -Force | Out-Null

Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public static class CrbWin32 {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr hDlg, int nIDDlgItem);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessageW(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool PostMessageW(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }

  public static List<IntPtr> GetTopLevelVisibleWindowsForPid(uint targetPid) {
    var result = new List<IntPtr>();
    EnumWindows((hwnd, _) => {
      uint pid;
      GetWindowThreadProcessId(hwnd, out pid);
      if (pid == targetPid && IsWindowVisible(hwnd)) {
        var sb = new StringBuilder(256);
        GetWindowTextW(hwnd, sb, sb.Capacity);
        if (sb.Length > 0) result.Add(hwnd);
      }
      return true;
    }, IntPtr.Zero);
    return result;
  }

  public static string GetTitle(IntPtr hwnd) {
    var sb = new StringBuilder(512);
    GetWindowTextW(hwnd, sb, sb.Capacity);
    return sb.ToString();
  }
}
"@

$srv = Start-Process -FilePath "node" -ArgumentList (Join-Path $root "tests\fixtures\server.mjs") -PassThru -WindowStyle Hidden
$proc = $null
try {
  Start-Sleep -Milliseconds 1000
  $argList = @(
    "--user-data-dir=$runtimeDir",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-sync",
    "--crb-multi-profile-host",
    "--crb-start-url=http://127.0.0.1:19401/storage-isolation.html",
    "--crb-proxy-ai=http://127.0.0.1:19499",
    "--crb-host-state-file=$stateFile"
  )
  Write-Host "Khởi chạy M2 host: $ExePath"
  $proc = Start-Process -FilePath $ExePath -ArgumentList $argList -PassThru

  $state = $null
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-Path $stateFile) {
      try {
        $cand = Get-Content $stateFile -Raw | ConvertFrom-Json
        $readyCount = @($cand.profiles | Where-Object { $_.ready }).Count
        if ($readyCount -eq 3) { $state = $cand; break }
      } catch {}
    }
  }
  if (-not $state) { throw "Hết thời gian chờ cả 3 profile sẵn sàng trong host window." }

  $realPid = (Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" |
    Where-Object { $_.CommandLine -like "*--crb-multi-profile-host*" -and $_.CommandLine -notlike "*--type=*" } |
    Select-Object -First 1).ProcessId
  if (-not $realPid) { $realPid = $proc.Id }

  $topWins = [CrbWin32]::GetTopLevelVisibleWindowsForPid([uint32]$realPid)
  $topWinInfo = @($topWins | ForEach-Object {
    [PSCustomObject]@{ hwnd = "$($_)"; title = [CrbWin32]::GetTitle($_) }
  })

  $hostHwnd = [IntPtr][long]$state.host_hwnd
  $switches = @()
  foreach ($target in @(
    @{ id = "work"; btn = 1002 },
    @{ id = "ai"; btn = 1003 },
    @{ id = "personal"; btn = 1001 }
  )) {
    $btnHwnd = [CrbWin32]::GetDlgItem($hostHwnd, $target.btn)
    $null = [CrbWin32]::SendMessageW($btnHwnd, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero) # BM_CLICK
    Start-Sleep -Milliseconds 400
    $cur = Get-Content $stateFile -Raw | ConvertFrom-Json
    $visCount = @($cur.profiles | Where-Object { [CrbWin32]::IsWindowVisible([IntPtr][long]$_.child_hwnd) }).Count
    $switches += [PSCustomObject]@{
      clicked        = $target.id
      active_after   = $cur.active_profile
      visible_count  = $visCount
      ok             = ($cur.active_profile -eq $target.id -and $visCount -eq 1)
    }
  }

  # Wait briefly for page render and bring host to front, then capture via PrintWindow (PW_RENDERFULLCONTENT=2)
  Start-Sleep -Milliseconds 1800
  $null = [CrbWin32]::SetForegroundWindow($hostHwnd)
  Start-Sleep -Milliseconds 300
  Add-Type -AssemblyName System.Drawing
  $rect = New-Object CrbWin32+RECT
  $null = [CrbWin32]::GetWindowRect($hostHwnd, [ref]$rect)
  $w = $rect.Right - $rect.Left
  $h = $rect.Bottom - $rect.Top
  $shotPath = Join-Path $evidenceDir "m2-host-window.png"
  if ($w -gt 100 -and $h -gt 100) {
    $bmp = New-Object System.Drawing.Bitmap($w, $h)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $hdc = $g.GetHdc()
    $pwOk = [CrbWin32]::PrintWindow($hostHwnd, $hdc, 2)
    $g.ReleaseHdc($hdc)
    if (-not $pwOk) {
      $g.CopyFromScreen($rect.Left, $rect.Top, 0, 0, $bmp.Size)
    }
    $bmp.Save($shotPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
  }

  # Close cleanly via WM_CLOSE (flushes Preferences to disk)
  $null = [CrbWin32]::PostMessageW($hostHwnd, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero)
  $exitedCleanly = $false
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 300
    if (-not (Get-Process -Id $realPid -ErrorAction SilentlyContinue)) {
      $exitedCleanly = $true
      break
    }
  }
  Start-Sleep -Milliseconds 500

  # Verify profile dirs and proxy isolation in Preferences AFTER clean flush
  $prefChecks = @()
  foreach ($spec in @(
    @{ id = "personal"; dir = "CRB_Personal"; expectProxy = $false },
    @{ id = "work"; dir = "CRB_Work"; expectProxy = $false },
    @{ id = "ai"; dir = "CRB_AI"; expectProxy = $true }
  )) {
    $pFile = Join-Path $runtimeDir "$($spec.dir)\Preferences"
    $hasFixed = $false
    $proxyServer = $null
    if (Test-Path $pFile) {
      $prefs = Get-Content $pFile -Raw | ConvertFrom-Json
      if ($prefs.proxy -and $prefs.proxy.mode -eq "fixed_servers") {
        $hasFixed = $true
        $proxyServer = $prefs.proxy.server
      }
    }
    $prefChecks += [PSCustomObject]@{
      id           = $spec.id
      prefs_exists = (Test-Path $pFile)
      has_fixed    = $hasFixed
      proxy_server = $proxyServer
      ok           = ($hasFixed -eq $spec.expectProxy)
    }
  }

  $finalState = Get-Content $stateFile -Raw | ConvertFrom-Json
  $uniqueSessions = @($state.profiles | Select-Object -ExpandProperty session_id -Unique).Count
  $allChildrenParented = (@($state.profiles | Where-Object { $_.child_parent_matches_host }).Count -eq 3)

  $report = [PSCustomObject]@{
    verified_at             = (Get-Date).ToString("o")
    exe_path                = $ExePath
    host_pid                = $realPid
    single_top_level_window = ($topWins.Count -eq 1)
    top_level_windows       = $topWinInfo
    all_3_children_parented = $allChildrenParented
    unique_session_ids      = $uniqueSessions
    profile_state           = $state.profiles
    switch_checks           = $switches
    proxy_pref_checks       = $prefChecks
    screenshot_path         = $shotPath
    exited_cleanly_wm_close = $exitedCleanly
    all_ok                  = (
      $topWins.Count -eq 1 -and
      $allChildrenParented -and
      $uniqueSessions -eq 3 -and
      (@($switches | Where-Object { -not $_.ok }).Count -eq 0) -and
      (@($prefChecks | Where-Object { -not $_.ok }).Count -eq 0) -and
      $exitedCleanly
    )
  }
  $report | ConvertTo-Json -Depth 6 | Set-Content -Path $outJson -Encoding UTF8
  Write-Host ($report | ConvertTo-Json -Depth 5)
  if (-not $report.all_ok) { exit 1 }
} finally {
  if (-not $srv.HasExited) { Stop-Process -Id $srv.Id -Force -ErrorAction SilentlyContinue }
}
