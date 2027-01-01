const cp = require("child_process");
const fs = require("fs");
const path = require("path");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const runtimeDir = path.join(root, ".runtime", "m3-default-logo");
const evidenceDir = path.join(root, "evidence");
const reportOut = path.join(evidenceDir, "m3-default-logo-tests.json");

function closePid(pid) {
  if (!pid) return;
  try {
    cp.execFileSync(
      "pwsh",
      ["-NoProfile", "-Command", `Stop-Process -Id ${pid} -ErrorAction SilentlyContinue`],
      { windowsHide: true }
    );
  } catch {}
}

function getMainPid(cdpPort) {
  const out = cp.execFileSync(
    "pwsh",
    [
      "-NoProfile",
      "-Command",
      `$p = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*--remote-debugging-port=${cdpPort}*' -and $_.CommandLine -notlike '*--type=*' } | Select-Object -First 1; if ($p) { "$($p.ProcessId)" }`,
    ],
    { encoding: "utf8", windowsHide: true }
  ).trim();
  return Number(out) || null;
}

function captureWindow(pidMain, outPng) {
  const ps = `
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class CrbLogoCap {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int c);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public static List<IntPtr> Wins(uint target) {
    var list = new List<IntPtr>();
    EnumWindows((h, _) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == target && IsWindowVisible(h)) {
        var sb = new StringBuilder(256); GetWindowTextW(h, sb, 256);
        if (sb.Length > 0) list.Add(h);
      }
      return true;
    }, IntPtr.Zero);
    return list;
  }
  public static string Title(IntPtr h) { var sb = new StringBuilder(256); GetWindowTextW(h, sb, 256); return sb.ToString(); }
}
"@
Add-Type -AssemblyName System.Drawing
$wins = [CrbLogoCap]::Wins([uint32]${pidMain})
$h = $wins | Where-Object { ([CrbLogoCap]::Title($_)) -like "*Chromium*" } | Select-Object -First 1
if (-not $h -and $wins.Count -gt 0) { $h = $wins[0] }
if ($h) {
  [CrbLogoCap]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 350
  $r = New-Object CrbLogoCap+RECT
  [CrbLogoCap]::GetWindowRect($h, [ref]$r) | Out-Null
  $w = $r.Right - $r.Left; $ht = $r.Bottom - $r.Top
  if ($w -gt 100 -and $ht -gt 100) {
    $bmp = New-Object System.Drawing.Bitmap($w, $ht)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $hdc = $g.GetHdc()
    [CrbLogoCap]::PrintWindow($h, $hdc, 2) | Out-Null
    $g.ReleaseHdc($hdc)
    $bmp.Save("${outPng.replace(/\\/g, "\\\\")}", [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    "SAVED"
  } else { "TINY_${pidMain}_$w x $ht" }
} else { "NO_WINDOW" }
`;
  return cp.execFileSync("pwsh", ["-NoProfile", "-Command", ps], { encoding: "utf8", windowsHide: true }).trim();
}

function clickToolbarButtonAndCapture(pidMain, outPng) {
  // Click near the top-right toolbar Sessions button (rightmost custom circle before 3-dot menu)
  const ps = `
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class CrbWin2 {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int c);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public static List<IntPtr> Wins(uint target) {
    var list = new List<IntPtr>();
    EnumWindows((h, _) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == target && IsWindowVisible(h)) list.Add(h);
      return true;
    }, IntPtr.Zero);
    return list;
  }
  public static string Title(IntPtr h) { var sb = new StringBuilder(256); GetWindowTextW(h, sb, 256); return sb.ToString(); }
}
"@
Add-Type -AssemblyName System.Drawing
$wins = [CrbWin2]::Wins([uint32]${pidMain})
$h = $wins | Where-Object { ([CrbWin2]::Title($_)) -like "*Chromium*" } | Select-Object -First 1
if (-not $h -and $wins.Count -gt 0) { $h = $wins[0] }
if ($h) {
  [CrbWin2]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 300
  $r = New-Object CrbWin2+RECT
  [CrbWin2]::GetWindowRect($h, [ref]$r) | Out-Null
  # Click Sessions button (~70px from right edge, ~62px from top)
  $bx = $r.Right - 66
  $by = $r.Top + 62
  [CrbWin2]::SetCursorPos($bx, $by) | Out-Null
  Start-Sleep -Milliseconds 150
  [CrbWin2]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
  [CrbWin2]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 900
  $wins2 = [CrbWin2]::Wins([uint32]${pidMain})
  $bmp = New-Object System.Drawing.Bitmap(($r.Right-$r.Left), ($r.Bottom-$r.Top))
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $hdc = $g.GetHdc()
  [CrbWin2]::PrintWindow($h, $hdc, 2) | Out-Null
  $g.ReleaseHdc($hdc)
  # Also composite any bubble popup window if present
  foreach ($w in $wins2) {
    if ($w -ne $h) {
      $rb = New-Object CrbWin2+RECT
      [CrbWin2]::GetWindowRect($w, [ref]$rb) | Out-Null
      $bw = $rb.Right - $rb.Left; $bh = $rb.Bottom - $rb.Top
      if ($bw -gt 100 -and $bh -gt 100) {
        $pb = New-Object System.Drawing.Bitmap($bw, $bh)
        $pg = [System.Drawing.Graphics]::FromImage($pb)
        $phdc = $pg.GetHdc()
        [CrbWin2]::PrintWindow($w, $phdc, 2) | Out-Null
        $pg.ReleaseHdc($phdc)
        $g.DrawImage($pb, $rb.Left - $r.Left, $rb.Top - $r.Top)
        $pg.Dispose(); $pb.Dispose()
      }
    }
  }
  $bmp.Save("${outPng.replace(/\\/g, "\\\\")}", [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  "SAVED"
} else { "NO_WINDOW" }
`;
  return cp.execFileSync("pwsh", ["-NoProfile", "-Command", ps], { encoding: "utf8", windowsHide: true }).trim();
}

(async () => {
  fs.rmSync(runtimeDir, { recursive: true, force: true });
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.mkdirSync(evidenceDir, { recursive: true });

  const cdpPort = 19479;
  const userDataDir = path.join(runtimeDir, "profile");
  fs.mkdirSync(userDataDir, { recursive: true });
  const results = { started_at: new Date().toISOString(), tests: {}, errors: [] };

  const child = cp.spawn(
    exePath,
    [
      `--user-data-dir=${userDataDir}`,
      `--remote-debugging-port=${cdpPort}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--window-size=1280,820",
      "about:blank",
    ],
    { stdio: "ignore", windowsHide: false }
  );

  let browser;
  let mainPid;
  try {
    for (let i = 0; i < 40; i++) {
      mainPid = getMainPid(cdpPort);
      if (mainPid) break;
      await sleep(250);
    }
    if (!mainPid) throw new Error("Không tìm thấy tiến trình chính Chromium.");

    for (let i = 0; i < 40; i++) {
      try {
        browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
        break;
      } catch {
        await sleep(250);
      }
    }
    if (!browser) throw new Error("Không kết nối được CDP.");
    await sleep(1800);

    // 1. Default tab logo capture (retry up to 10 times while window initializes)
    let capDefault = "NO_WINDOW";
    for (let i = 0; i < 10; i++) {
      capDefault = captureWindow(mainPid, path.join(evidenceDir, "m3-default-session-logo.png"));
      if (capDefault === "SAVED") break;
      await sleep(300);
    }
    results.tests.defaultTabLogoCapture = { ok: capDefault === "SAVED", result: capDefault, mainPid };

    // 2. Verify default containers list has NO "personal" / "Cá nhân"
    const ctx = browser.contexts()[0];
    const pSess = await ctx.newPage();
    await pSess.goto("chrome://crb-sessions/", { waitUntil: "domcontentloaded" });
    await sleep(700);
    const sessionInfo = await pSess.evaluate(() => {
      const names = Array.from(document.querySelectorAll(".session-name")).map((el) => el.textContent.trim());
      const emojis = Array.from(document.querySelectorAll(".row-emoji")).map((el) => el.textContent.trim());
      const hasDeleteDisabled = Array.from(document.querySelectorAll(".act-del")).map((el) => el.disabled);
      return { names, emojis, hasDeleteDisabled };
    });
    results.tests.noDefaultPersonalSession = {
      ok:
        sessionInfo.names.length === 4 &&
        !sessionInfo.names.includes("Cá nhân") &&
        sessionInfo.names[0] === "Shop 1" &&
        sessionInfo.names[3] === "Ẩn danh" &&
        sessionInfo.hasDeleteDisabled[0] === false &&
        sessionInfo.hasDeleteDisabled[3] === true,
      sessionInfo,
    };

    captureWindow(mainPid, path.join(evidenceDir, "m3-no-personal-popup.png"));

    // 3. Open a Shop 1 tab and verify toolbar switches to green emoji ring
    await pSess.evaluate(() => {
      chrome.send("crbAction", ["open_tab", JSON.stringify({ id: "shop1" })]);
    });
    await sleep(900);
    // Also capture toolbar crop of both default logo and active Shop 1 emoji
    await sleep(400);
    const capShop = captureWindow(mainPid, path.join(evidenceDir, "m3-active-session-emoji.png"));
    results.tests.activeSessionEmojiCapture = { ok: capShop === "SAVED", result: capShop };
  } catch (e) {
    results.errors.push(String(e && e.stack ? e.stack : e));
  } finally {
    if (browser) await browser.close().catch(() => {});
    closePid(mainPid);
    await sleep(400);
    try { child.kill(); } catch {}
    results.finished_at = new Date().toISOString();
    results.all_ok =
      results.errors.length === 0 &&
      Object.values(results.tests).every((t) => t && t.ok === true);
    fs.writeFileSync(reportOut, JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
    process.exit(results.all_ok ? 0 : 1);
  }
})();
