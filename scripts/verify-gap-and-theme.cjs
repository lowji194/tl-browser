const cp = require("child_process");
const fs = require("fs");
const path = require("path");
const http = require("http");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const runtimeDir = path.join(root, ".runtime", "gap-verify");
const evidenceDir = path.join(root, "evidence");
const reportOut = path.join(evidenceDir, "gap-and-theme-tests.json");

function psRun(script) {
  const out = cp.execFileSync("pwsh", ["-NoProfile", "-Command", script], {
    encoding: "utf8",
    windowsHide: true,
  });
  const lines = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines[lines.length - 1] || "";
}

function getMainPid(cdpPort) {
  const res = psRun(`$p = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*--remote-debugging-port=${cdpPort}*' -and $_.CommandLine -notlike '*--type=*' } | Select-Object -First 1; if ($p) { "$($p.ProcessId)" } else { "" }`);
  return Number(res) || null;
}

function captureWindow(pidMain, outPng) {
  const ps = `
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class CrbGapCap {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public static List<IntPtr> Wins(uint target) {
    var list = new List<IntPtr>();
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == target && IsWindowVisible(h)) list.Add(h);
      return true;
    }, IntPtr.Zero);
    return list;
  }
}
"@
Add-Type -AssemblyName System.Drawing
$best = [IntPtr]::Zero; $bestArea = 0
foreach ($h in [CrbGapCap]::Wins(${pidMain})) {
  $r = New-Object CrbGapCap+RECT
  [CrbGapCap]::GetWindowRect($h, [ref]$r) | Out-Null
  $a = ($r.Right - $r.Left) * ($r.Bottom - $r.Top)
  if ($a -gt $bestArea) { $bestArea = $a; $best = $h }
}
if ($best -ne [IntPtr]::Zero) {
  $r = New-Object CrbGapCap+RECT
  [CrbGapCap]::GetWindowRect($best, [ref]$r) | Out-Null
  $w = $r.Right - $r.Left; $ht = $r.Bottom - $r.Top
  $bmp = New-Object System.Drawing.Bitmap($w, $ht)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $hdc = $g.GetHdc()
  [CrbGapCap]::PrintWindow($best, $hdc, 2) | Out-Null
  $g.ReleaseHdc($hdc)
  $bmp.Save("${outPng.replace(/\\/g, "\\\\")}", [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  "SAVED"
} else { "NO_WINDOW" }
`;
  return psRun(ps);
}

function invokeThemeButton(pidMain) {
  const ps = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::RootElement
$pidCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, [int]${pidMain})
$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $pidCond)
$found = $null
foreach ($w in $wins) {
  $btnCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, "Chuyển chế độ Sáng / Tối")
  $el = $w.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $btnCond)
  if ($el) { $found = $el; break }
}
if (-not $found) { "NOT_FOUND"; exit 0 }
$pat = $found.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
$pat.Invoke()
"INVOKED"
`;
  return psRun(ps);
}

function sendAltTAndCheckMenu(pidMain) {
  const ps = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class CrbWin {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  public static IntPtr FirstMain(uint target) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == target && IsWindowVisible(h) && found == IntPtr.Zero) found = h;
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
"@
$h = [CrbWin]::FirstMain(${pidMain})
if ($h -eq [IntPtr]::Zero) { "NO_WINDOW"; exit 0 }
[CrbWin]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 300
$fg = [CrbWin]::GetForegroundWindow()
if ($fg -ne $h) { "FOCUS_BLOCKED"; exit 0 }
[System.Windows.Forms.SendKeys]::SendWait("%t")
Start-Sleep -Milliseconds 500
$root = [System.Windows.Automation.AutomationElement]::RootElement
$pidCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, [int]${pidMain})
$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $pidCond)
$menuCount = 0
foreach ($w in $wins) {
  if ($w.Current.Name -match "Phiên|Shop 1|Quản lý phiên" -or $w.Current.ControlType.ProgrammaticName -eq "ControlType.Window") {
    $all = $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, "Quản lý phiên")))
    if ($all.Count -gt 0) { $menuCount++ }
  }
}
if ($menuCount -gt 0) { "POPUP_OPENED" } else { "NO_POPUP" }
`;
  return psRun(ps);
}

function submitUrlInOmnibox(pidMain, url) {
  const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class CrbOmni {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  public static IntPtr FirstMain(uint target) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == target && IsWindowVisible(h) && found == IntPtr.Zero) found = h;
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
"@
$h = [CrbOmni]::FirstMain(${pidMain})
if ($h -eq [IntPtr]::Zero) { "NO_WINDOW"; exit 0 }
[CrbOmni]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 250
if ([CrbOmni]::GetForegroundWindow() -ne $h) { "FOCUS_BLOCKED"; exit 0 }
[System.Windows.Forms.SendKeys]::SendWait("^l")
Start-Sleep -Milliseconds 150
[System.Windows.Forms.SendKeys]::SendWait("${url}{ENTER}")
"SUBMITTED"
`;
  return psRun(ps);
}

(async () => {
  fs.rmSync(runtimeDir, { recursive: true, force: true });
  fs.mkdirSync(runtimeDir, { recursive: true });
  const userDataDir = path.join(runtimeDir, "profile");
  const defaultDir = path.join(userDataDir, "Default");
  fs.mkdirSync(defaultDir, { recursive: true });

  // Seed Light theme + a rule routing 127.0.0.1:19495 -> shop2
  fs.writeFileSync(path.join(defaultDir, "crb_m5.json"), JSON.stringify({ theme: "light" }, null, 2));
  fs.writeFileSync(
    path.join(defaultDir, "crb_containers.json"),
    JSON.stringify({
      schema_version: 4,
      containers: [
        { id: "shop1", name: "Shop 1", emoji: "🟢", color: "#10b981", ai_allowed: false },
        { id: "shop2", name: "Shop 2", emoji: "🔶", color: "#f59e0b", ai_allowed: false },
        { id: "work", name: "Công việc", emoji: "⭐", color: "#6366f1", ai_allowed: true },
        { id: "private", name: "Ẩn danh", emoji: "🔴", color: "#ef4444", ai_allowed: false, ephemeral: true }
      ],
      rules: [
        { id: "r1", pattern: "127.0.0.1", action: "open_in", container_id: "shop2", enabled: true }
      ]
    }, null, 2)
  );

  // Local test server for rule routing verification
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end("<!doctype html><html><head><title>Rule Target Page</title></head><body><h1>Rule Route OK</h1></body></html>");
  });
  await new Promise((resolve) => server.listen(19495, "127.0.0.1", resolve));

  const results = { started_at: new Date().toISOString(), tests: {}, errors: [] };
  let browser, pid;
  try {
    const proc = cp.spawn(
      exePath,
      [
        `--user-data-dir=${userDataDir}`,
        "--remote-debugging-port=19496",
        "--remote-debugging-address=127.0.0.1",
        "--no-first-run",
        "--no-default-browser-check",
        "--window-size=1280,820",
        "chrome://crb-home/",
      ],
      { stdio: "ignore", detached: true }
    );
    proc.unref();

    for (let i = 0; i < 40; i++) { pid = getMainPid(19496); if (pid) break; await sleep(250); }
    for (let i = 0; i < 40; i++) {
      try { browser = await chromium.connectOverCDP("http://127.0.0.1:19496", { timeout: 1000 }); break; } catch {}
      await sleep(250);
    }
    if (!browser || !pid) throw new Error("Không khởi động được Chromium.");
    const ctx = browser.contexts()[0];
    const homePage = ctx.pages()[0] || await ctx.newPage();
    await homePage.goto("chrome://crb-home/", { waitUntil: "domcontentloaded" });
    await sleep(1000);

    // 1. Light mode toolbar + home capture
    const capLight = captureWindow(pid, path.join(evidenceDir, "m5-toolbar-theme-home-light.png"));

    // Open a second custom page (shield) to verify multi-tab live broadcast
    const shieldPage = await ctx.newPage();
    await shieldPage.goto("chrome://crb-shield/", { waitUntil: "domcontentloaded" });
    await sleep(400);
    await homePage.bringToFront();
    await sleep(300);

    // 2. Click toolbar ThemeToolbarButton via UIA InvokePattern -> switch to Dark
    const clickToDark = invokeThemeButton(pid);
    await sleep(1000);
    const m5Dark = JSON.parse(fs.readFileSync(path.join(defaultDir, "crb_m5.json"), "utf8"));
    const capDark = captureWindow(pid, path.join(evidenceDir, "m5-toolbar-theme-home-dark.png"));

    const homeDarkState = await homePage.evaluate(() => ({
      attr: document.documentElement.getAttribute("data-theme"),
      mediaDark: window.matchMedia("(prefers-color-scheme: dark)").matches,
    })).catch(() => ({ attr: "ERR" }));
    const shieldDarkAttr = await shieldPage.evaluate(() => document.documentElement.getAttribute("data-theme")).catch(() => "ERR");

    // 3. Click again -> back to Light
    const clickToLight = invokeThemeButton(pid);
    await sleep(800);
    const m5Light = JSON.parse(fs.readFileSync(path.join(defaultDir, "crb_m5.json"), "utf8"));
    const homeLightState = await homePage.evaluate(() => ({
      attr: document.documentElement.getAttribute("data-theme"),
      mediaDark: window.matchMedia("(prefers-color-scheme: dark)").matches,
    })).catch(() => ({ attr: "ERR" }));
    const shieldLightAttr = await shieldPage.evaluate(() => document.documentElement.getAttribute("data-theme")).catch(() => "ERR");

    results.tests.toolbarThemeToggle = {
      ok:
        capLight === "SAVED" &&
        capDark === "SAVED" &&
        clickToDark === "INVOKED" &&
        m5Dark.theme === "dark" &&
        homeDarkState.attr === "dark" &&
        shieldDarkAttr === "dark" &&
        clickToLight === "INVOKED" &&
        m5Light.theme === "light" &&
        homeLightState.attr === "light" &&
        shieldLightAttr === "light",
      capLight,
      capDark,
      clickToDark,
      m5DarkTheme: m5Dark.theme,
      homeDarkState,
      shieldDarkAttr,
      clickToLight,
      m5LightTheme: m5Light.theme,
      homeLightState,
      shieldLightAttr,
    };

    // 4. Test Quy tắc auto-routing via opening link with target=_blank and via omnibox
    const snapPath = path.join(defaultDir, "crb_session_tabs.json");
    const omniStatus = submitUrlInOmnibox(pid, "http://127.0.0.1:19495/from-rule");
    await sleep(2000);
    // Fallback check via window.open from home page if OS focus blocked omnibox
    if (omniStatus === "FOCUS_BLOCKED") {
      const pTest = await ctx.newPage();
      await pTest.goto("about:blank");
      await pTest.evaluate(() => { window.open("http://127.0.0.1:19495/from-rule", "_blank"); });
      await sleep(1500);
    }
    const snapRaw = fs.existsSync(snapPath) ? JSON.parse(fs.readFileSync(snapPath, "utf8")) : null;
    const tabsArr = Array.isArray(snapRaw) ? snapRaw : (snapRaw && snapRaw.tabs) || [];
    const routedToShop2 = tabsArr.some((t) => t.container_id === "shop2" && String(t.url || "").includes("19495"));
    results.tests.ruleAutoRouting = {
      ok: routedToShop2,
      omniStatus,
      snapExists: fs.existsSync(snapPath),
      tabsCount: tabsArr.length,
      tabsSample: tabsArr,
    };

    // 5. Test Alt+T accelerator (note: may report FOCUS_BLOCKED in non-interactive background)
    const altTResult = sendAltTAndCheckMenu(pid);
    results.tests.altTAccelerator = {
      ok: altTResult === "POPUP_OPENED",
      status: altTResult,
    };
  } catch (e) {
    results.errors.push(String(e && e.stack ? e.stack : e));
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
    if (pid) {
      try { cp.execFileSync("pwsh", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*gap-verify*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { windowsHide: true }); } catch {}
      await sleep(800);
    }
    try { fs.rmSync(runtimeDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 }); } catch {}
    results.finished_at = new Date().toISOString();
    fs.writeFileSync(reportOut, JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
  }
})();
