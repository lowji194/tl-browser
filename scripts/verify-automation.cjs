const cp = require("child_process");
const fs = require("fs");
const path = require("path");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const runtimeDir = path.join(root, ".runtime", "m3-automation");
const evidenceDir = path.join(root, "evidence");
const reportOut = path.join(evidenceDir, "m3-automation-tests.json");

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

function captureNative(pidMain, outBubblePng, outStudioPng) {
  const ps = `
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class CrbAutoCap {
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
      if (p == target && IsWindowVisible(h)) list.Add(h);
      return true;
    }, IntPtr.Zero);
    return list;
  }
  public static string Title(IntPtr h) { var sb = new StringBuilder(256); GetWindowTextW(h, sb, 256); return sb.ToString(); }
}
"@
Add-Type -AssemblyName System.Drawing
$wins = [CrbAutoCap]::Wins([uint32]${pidMain})
$h = $wins | Where-Object { ([CrbAutoCap]::Title($_)) -like "*Chromium*" } | Select-Object -First 1
if ($h) {
  [CrbAutoCap]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 300
  $r = New-Object CrbAutoCap+RECT
  [CrbAutoCap]::GetWindowRect($h, [ref]$r) | Out-Null
  $bmp = New-Object System.Drawing.Bitmap(($r.Right-$r.Left), ($r.Bottom-$r.Top))
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $hdc = $g.GetHdc()
  [CrbAutoCap]::PrintWindow($h, $hdc, 2) | Out-Null
  $g.ReleaseHdc($hdc)
  $bmp.Save("${(outStudioPng || outBubblePng).replace(/\\/g, "\\\\")}", [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}
`;
  cp.execFileSync("pwsh", ["-NoProfile", "-Command", ps], { encoding: "utf8", windowsHide: true });
}

(async () => {
  fs.rmSync(runtimeDir, { recursive: true, force: true });
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.mkdirSync(evidenceDir, { recursive: true });

  const fixtureSrv = cp.spawn("node", [path.join(root, "tests", "fixtures", "server.mjs")], {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let srvReady = false;
  fixtureSrv.stdout.on("data", (d) => {
    if (d.toString().includes("FIXTURE_READY")) srvReady = true;
  });
  for (let i = 0; i < 30 && !srvReady; i++) await sleep(200);
  if (!srvReady) throw new Error("Fixture server không khởi động được.");

  const cdpPort = 19474;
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

    const ctx = browser.contexts()[0];
    const uiPage = await ctx.newPage();
    await uiPage.goto("chrome://crb-sessions/", { waitUntil: "domcontentloaded" });
    await sleep(600);

    // 1. Verify 4 separate tabs in exact requested order on chrome://crb-sessions/ (NO Proxy, NO Sao lưu)
    const tabs = await uiPage.evaluate(() =>
      Array.from(document.querySelectorAll(".tab-btn")).map((b) => b.innerText.trim())
    );
    results.tests.fourSeparateTabsOrder = {
      ok:
        tabs.length === 4 &&
        tabs[0] === "Phiên" &&
        tabs[1] === "Kịch bản" &&
        tabs[2] === "Quy tắc" &&
        tabs[3] === "Cài đặt",
      tabs,
    };

    // 1b. Verify unified Proxy policy in dedicated chrome://crb-proxy/ page
    const proxyPage = await ctx.newPage();
    await proxyPage.goto("chrome://crb-proxy/", { waitUntil: "domcontentloaded" });
    await sleep(500);
    await proxyPage.evaluate(() => {
      chrome.send("crbProxyAction", [
        "save_proxy_policy",
        JSON.stringify({
          mode: "auto_switch",
          proxy: "http://127.0.0.1:19489",
          update_proxy: true,
          direct_exceptions: ["vnexpress.net", "*.local"],
          proxy_exceptions: ["chatgpt.com", "x.com"],
        }),
      ]);
      chrome.send("crbProxyAction", [
        "set_session_proxy",
        JSON.stringify({ id: "shop2", proxy: "socks5://u:SecretPx@127.0.0.1:19498" }),
      ]);
    });
    await sleep(500);
    const storeFileCheck = path.join(userDataDir, "Default", "crb_containers.json");
    const rawCheck = fs.existsSync(storeFileCheck) ? fs.readFileSync(storeFileCheck, "utf8") : "";
    const jsonCheck = rawCheck ? JSON.parse(rawCheck) : {};
    const prefsFile = path.join(userDataDir, "Default", "Preferences");
    const prefsRaw = fs.existsSync(prefsFile) ? fs.readFileSync(prefsFile, "utf8") : "";
    results.tests.unifiedProxyPolicyAndPac = {
      ok:
        jsonCheck.proxy_policy?.mode === "auto_switch" &&
        (jsonCheck.proxy_policy?.direct_exceptions || []).includes("vnexpress.net") &&
        (jsonCheck.proxy_policy?.proxy_exceptions || []).includes("chatgpt.com") &&
        !rawCheck.includes("SecretPx") &&
        (jsonCheck.containers || []).some((c) => c.id === "shop2" && c.proxy_server === "socks5://127.0.0.1:19498"),
      mode: jsonCheck.proxy_policy?.mode || null,
      directCount: (jsonCheck.proxy_policy?.direct_exceptions || []).length,
      proxyCount: (jsonCheck.proxy_policy?.proxy_exceptions || []).length,
      secretLeaked: rawCheck.includes("SecretPx"),
      prefsPresent: prefsRaw.length > 0,
    };

    // 2. Open Studio full-page & create a REAL multi-step workflow targeting shop1
    await uiPage.goto("chrome://crb-sessions/?view=studio", { waitUntil: "domcontentloaded" });
    await sleep(600);
    const studioVisible = await uiPage.locator("#studio-shell").isVisible();
    results.tests.studioPageLoaded = { ok: studioVisible };

    // Save workflow via chrome.send directly to build a deterministic 5-step workflow
    await uiPage.evaluate(() => {
      chrome.send("crbAction", [
        "save_workflow",
        JSON.stringify({
          id: "wf-auto-test",
          name: "Ghi nhãn tự động Shop 1",
          container_id: "shop1",
          enabled: true,
          steps: [
            { id: "s1", type: "variable", label: "Đặt biến", selector: "tag", value: "auto-shop1" },
            { id: "s2", type: "navigate", label: "Mở trang test", url: "http://127.0.0.1:19401/storage-isolation.html" },
            { id: "s3", type: "wait", label: "Chờ DOM", ms: 400 },
            { id: "s4", type: "type", label: "Nhập nhãn", selector: "#profile-label", value: "{{tag}}" },
            { id: "s5", type: "click", label: "Bấm ghi dữ liệu", selector: "#btn-write" },
            { id: "s6", type: "wait", label: "Chờ lưu", ms: 300 },
          ],
        }),
      ]);
    });
    await sleep(600);
    await uiPage.reload({ waitUntil: "domcontentloaded" });
    await sleep(600);
    captureNative(mainPid, null, path.join(evidenceDir, "m3-studio-full.png"));

    // 3. Run the workflow!
    await uiPage.click("#st-btn-run");
    const storeFile = path.join(userDataDir, "Default", "crb_containers.json");
    let finalWf = null;
    for (let i = 0; i < 40; i++) {
      await sleep(300);
      if (fs.existsSync(storeFile)) {
        const j = JSON.parse(fs.readFileSync(storeFile, "utf8"));
        const wf = (j.workflows || []).find((w) => w.id === "wf-auto-test");
        if (wf && (wf.last_status === "ok" || wf.last_status === "error" || wf.last_status === "stopped")) {
          finalWf = wf;
          break;
        }
      }
    }
    results.tests.workflowExecutedEndToEnd = {
      ok: Boolean(finalWf && finalWf.last_status === "ok"),
      status: finalWf?.last_status || "timeout",
      log: finalWf?.last_log || "",
    };

    // 4. Verify real DOM side-effect in the shop1 tab!
    await sleep(500);
    const pages = ctx.pages();
    const shopPage = pages.find((p) => p.url().includes("19401/storage-isolation.html"));
    if (shopPage) {
      const ls = await shopPage.evaluate(() => localStorage.getItem("crb_owner"));
      results.tests.workflowMutatedRealSessionDom = {
        ok: ls === "auto-shop1",
        localStorageOwner: ls,
      };
    } else {
      results.tests.workflowMutatedRealSessionDom = { ok: false, reason: "shop1 page not found" };
    }

    // Bring Studio back to capture final OK log!
    await uiPage.bringToFront().catch(() => {});
    await sleep(400);
    captureNative(mainPid, null, path.join(evidenceDir, "m3-studio-run-ok.png"));
  } catch (e) {
    results.errors.push(String(e && e.stack ? e.stack : e));
  } finally {
    if (browser) await browser.close().catch(() => {});
    closePid(mainPid);
    await sleep(400);
    try { child.kill(); } catch {}
    try { fixtureSrv.kill(); } catch {}
    results.finished_at = new Date().toISOString();
    results.all_ok =
      results.errors.length === 0 &&
      Object.values(results.tests).every((t) => t && t.ok === true);
    fs.writeFileSync(reportOut, JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
    process.exit(results.all_ok ? 0 : 1);
  }
})();
