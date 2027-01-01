const cp = require("child_process");
const fs = require("fs");
const http = require("http");
const net = require("net");
const path = require("path");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const runtimeDir = path.join(root, ".runtime", "m2-containers");
const evidenceOut = path.join(root, "evidence", "m2-containers-tests.json");
const shotPath = path.join(root, "evidence", "m2-containers-window.png");

function createCountingProxy(port) {
  const hits = [];
  const server = http.createServer((req, res) => {
    hits.push({ method: req.method, url: req.url, at: new Date().toISOString() });
    let targetUrl;
    try {
      targetUrl = new URL(req.url);
    } catch {
      res.writeHead(400);
      res.end("bad proxy url");
      return;
    }
    const upstream = http.request(
      {
        hostname: targetUrl.hostname,
        port: targetUrl.port || 80,
        path: targetUrl.pathname + targetUrl.search,
        method: req.method,
        headers: req.headers,
      },
      (upRes) => {
        res.writeHead(upRes.statusCode || 502, upRes.headers);
        upRes.pipe(res);
      }
    );
    upstream.on("error", (err) => {
      res.writeHead(502);
      res.end(String(err.message));
    });
    req.pipe(upstream);
  });
  return {
    hits,
    start: () => new Promise((r) => server.listen(port, "127.0.0.1", r)),
    close: () =>
      new Promise((r) => {
        if (typeof server.closeAllConnections === "function") server.closeAllConnections();
        if (!server.listening) return r();
        const t = setTimeout(r, 1500);
        server.close(() => { clearTimeout(t); r(); });
      }),
  };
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

function inspectWindowAndCapture(pid, outPng) {
  const ps = `
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class CrbCap {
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
$wins = [CrbCap]::Wins([uint32]${pid})
$info = @($wins | ForEach-Object { [PSCustomObject]@{ hwnd = "$($_)"; title = [CrbCap]::Title($_) } })
if ($wins.Count -gt 0) {
  $h = $wins[0]
  [CrbCap]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 300
  $r = New-Object CrbCap+RECT
  [CrbCap]::GetWindowRect($h, [ref]$r) | Out-Null
  $w = $r.Right - $r.Left; $ht = $r.Bottom - $r.Top
  if ($w -gt 100 -and $ht -gt 100) {
    $bmp = New-Object System.Drawing.Bitmap($w, $ht)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $hdc = $g.GetHdc()
    [CrbCap]::PrintWindow($h, $hdc, 2) | Out-Null
    $g.ReleaseHdc($hdc)
    $bmp.Save("${outPng.replace(/\\/g, "\\\\")}", [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
  }
}
$info | ConvertTo-Json -Compress
`;
  const raw = cp.execFileSync("pwsh", ["-NoProfile", "-Command", ps], { encoding: "utf8", windowsHide: true }).trim();
  const parsed = raw ? JSON.parse(raw) : [];
  return Array.isArray(parsed) ? parsed : [parsed];
}

function closePidGracefully(pid) {
  try {
    cp.execFileSync(
      "pwsh",
      ["-NoProfile", "-Command", `Stop-Process -Id ${pid} -ErrorAction SilentlyContinue`],
      { windowsHide: true }
    );
  } catch {}
}

(async () => {
  fs.rmSync(runtimeDir, { recursive: true, force: true });
  fs.mkdirSync(runtimeDir, { recursive: true });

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

  const proxyPort = 19489;
  const cdpPort = 19465;
  const stateFile = path.join(runtimeDir, "container-state.json");
  const proxy = createCountingProxy(proxyPort);
  const results = { started_at: new Date().toISOString(), exe_path: exePath, tests: {} };
  let pid = null;

  try {
    await proxy.start();
    const spec = [
      "personal=http://127.0.0.1:19401/storage-isolation.html",
      "shop1=http://127.0.0.1:19401/storage-isolation.html",
      "shop2=http://127.0.0.1:19401/storage-isolation.html",
      "private=http://127.0.0.1:19401/storage-isolation.html",
    ].join(",");

    const proc = cp.spawn(
      exePath,
      [
        `--user-data-dir=${path.join(runtimeDir, "user-data")}`,
        `--remote-debugging-port=${cdpPort}`,
        "--remote-debugging-address=127.0.0.1",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-sync",
        "--window-size=1280,820",
        "--proxy-bypass-list=<-loopback>",
        `--crb-open-containers=${spec}`,
        `--crb-container-proxy=shop1=http://127.0.0.1:${proxyPort}`,
        `--crb-container-state-file=${stateFile}`,
      ],
      { stdio: "ignore", detached: true }
    );
    proc.unref();

    let browser;
    for (let i = 0; i < 50; i++) {
      try {
        browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`, { timeout: 1000 });
        break;
      } catch {}
      await sleep(300);
    }
    if (!browser) throw new Error("Không kết nối được CDP.");
    await sleep(2500);
    pid = getMainPid(cdpPort);

    const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    const pages = browser.contexts()[0].pages().filter((p) => p.url().includes("19401"));
    const uniqueContextIds = new Set();
    for (const p of pages) {
      const cdp = await p.context().newCDPSession(p);
      const { targetInfo } = await cdp.send("Target.getTargetInfo");
      uniqueContextIds.add(targetInfo.browserContextId);
    }
    const uniquePartitions = new Set(state.tabs.map((t) => t.partition_path));

    results.tests.singleWindowSingleProfile = {
      browserContexts: uniqueContextIds.size,
      tabCount: state.tabs.length,
      uniquePartitions: uniquePartitions.size,
      stateTabs: state.tabs,
      ok: uniqueContextIds.size === 1 && state.tabs.length === 4 && uniquePartitions.size === 4,
    };

    // Write distinct values into cookie, localStorage, IndexedDB on SAME origin across all 4 tabs
    const labels = ["tab-personal", "tab-shop1", "tab-shop2", "tab-private"];
    for (let i = 0; i < pages.length; i++) {
      await pages[i].bringToFront();
      await pages[i].waitForLoadState("domcontentloaded");
      await pages[i].fill("#profile-label", labels[i]);
      await pages[i].click("#btn-write");
      await sleep(200);
    }
    const checks = [];
    for (let i = 0; i < pages.length; i++) {
      await pages[i].bringToFront();
      await pages[i].reload({ waitUntil: "domcontentloaded" });
      await pages[i].click("#btn-read");
      await sleep(200);
      const data = JSON.parse(await pages[i].textContent("#state-output"));
      checks.push({
        label: labels[i],
        data,
        domTitleUnmodified: (await pages[i].title()) === "Kiểm tra tách dữ liệu theo hồ sơ",
        ok:
          data.cookie === `crb_owner=${labels[i]}` &&
          data.localStorage === labels[i] &&
          data.indexedDB === labels[i],
      });
    }
    results.tests.sameProfileTabIsolation = {
      ok: checks.length === 4 && checks.every((c) => c.ok && c.domTitleUnmodified),
      details: checks,
    };

    // Map each page accurately to its container by probing which tab hits the counting proxy
    const pageContainers = [];
    for (let i = 0; i < pages.length; i++) {
      const beforeHits = proxy.hits.length;
      await pages[i].goto(`http://127.0.0.1:19401/health?probe=${i}-${Date.now()}`, {
        waitUntil: "domcontentloaded",
        timeout: 6000,
      });
      await sleep(100);
      const hitProxy = proxy.hits.length > beforeHits;
      pageContainers.push(hitProxy ? "shop1" : `non-proxy-${i}`);
    }

    // Also test popup/opener BEFORE closing proxy; find non-proxied tab
    const personalIdx = pageContainers.findIndex((c) => c !== "shop1");
    const shop1Idx = pageContainers.indexOf("shop1");

    // Capture screenshot showing active [S1] green tab + badge button!
    if (shop1Idx >= 0) await pages[shop1Idx].bringToFront();
    await sleep(600);
    const wins = inspectWindowAndCapture(pid, shotPath);
    results.tests.singleTopLevelWindow = {
      count: wins.length,
      windows: wins,
      screenshot: shotPath,
      ok: wins.length === 1,
    };

    // Navigate back to storage-isolation or keep health check; verify per-container proxy hit on shop1
    results.tests.perContainerProxyOnline = {
      hitsTo19401: proxy.hits.filter((h) => h.url.includes("19401")).length,
      detectedShop1Index: shop1Idx,
      ok: proxy.hits.filter((h) => h.url.includes("19401")).length > 0 && shop1Idx >= 0,
    };

    // Test ServiceWorker works natively & stays isolated across containers!
    const swTargets = [0, 1, 2];
    const swRes = [];
    for (const i of swTargets) {
      await pages[i].goto("http://127.0.0.1:19401/sw-isolation.html", { waitUntil: "domcontentloaded" });
      const reg = await pages[i].evaluate(() => window.__crbSw.register());
      const setR = await pages[i].evaluate((t) => window.__crbSw.setTag(t), `sw-${pageContainers[i]}`);
      swRes.push({ container: pageContainers[i], reg, setR });
    }
    const swRead = [];
    for (const i of swTargets) {
      const got = await pages[i].evaluate(() => window.__crbSw.getTag());
      swRead.push({
        container: pageContainers[i],
        expected: `sw-${pageContainers[i]}`,
        actual: got?.tag,
        ok: got?.tag === `sw-${pageContainers[i]}`,
      });
    }
    results.tests.serviceWorkerNativeIsolation = {
      ok: swRes.every((r) => r.reg?.ok) && swRead.every((r) => r.ok),
      register: swRes,
      readback: swRead,
    };

    // Test popup / window.opener stays inside its container
    const openerPage = pages[personalIdx >= 0 ? personalIdx : 0];
    await openerPage.goto("http://127.0.0.1:19401/popup-opener.html", { waitUntil: "domcontentloaded" });
    const [popup] = await Promise.all([
      openerPage.context().waitForEvent("page", { timeout: 8000 }),
      openerPage.click("#btn-open-popup"),
    ]);
    await popup.waitForLoadState("domcontentloaded");
    await popup.click("#btn-send-token");
    await sleep(300);
    const popupMsg = await openerPage.textContent("#popup-result");
    results.tests.popupOpener = { message: popupMsg, ok: (popupMsg || "").includes("popup-ok:19402") };

    // Close proxy -> ONLY shop1 must fail-closed with ERR_PROXY_CONNECTION_FAILED
    await proxy.close();
    await sleep(300);
    const fc = [];
    for (let i = 0; i < pages.length; i++) {
      let okNav = false;
      let err = null;
      try {
        await pages[i].goto(`http://127.0.0.1:19401/health?nc=${Date.now()}-${i}`, {
          waitUntil: "domcontentloaded",
          timeout: 6000,
        });
        okNav = true;
      } catch (e) {
        err = e.message.split("\n")[0];
      }
      fc.push({ container: pageContainers[i], okNav, err });
    }
    const blocked = fc.filter((c) => !c.okNav && (c.err || "").includes("ERR_PROXY_CONNECTION_FAILED"));
    const allowed = fc.filter((c) => c.okNav);
    results.tests.perContainerProxyFailClosed = {
      checks: fc,
      ok: blocked.length === 1 && blocked[0].container === "shop1" && allowed.length === 3,
    };
  } catch (e) {
    results.error = e.stack || String(e);
  } finally {
    if (pid) closePidGracefully(pid);
    fixtureSrv.kill();
    await proxy.close().catch(() => {});
  }

  results.completed_at = new Date().toISOString();
  results.all_ok = Boolean(
    !results.error &&
      results.tests.singleWindowSingleProfile?.ok &&
      results.tests.sameProfileTabIsolation?.ok &&
      results.tests.singleTopLevelWindow?.ok &&
      results.tests.perContainerProxyOnline?.ok &&
      results.tests.serviceWorkerNativeIsolation?.ok &&
      results.tests.popupOpener?.ok &&
      results.tests.perContainerProxyFailClosed?.ok
  );
  fs.mkdirSync(path.dirname(evidenceOut), { recursive: true });
  fs.writeFileSync(evidenceOut, JSON.stringify(results, null, 2), "utf8");
  console.log(JSON.stringify({
    all_ok: results.all_ok,
    error: results.error || null,
    summary: {
      singleWindowSingleProfile: results.tests.singleWindowSingleProfile?.ok,
      sameProfileTabIsolation: results.tests.sameProfileTabIsolation?.ok,
      singleTopLevelWindow: results.tests.singleTopLevelWindow?.ok,
      perContainerProxyOnline: results.tests.perContainerProxyOnline?.ok,
      serviceWorkerNativeIsolation: results.tests.serviceWorkerNativeIsolation?.ok,
      popupOpener: results.tests.popupOpener?.ok,
      perContainerProxyFailClosed: results.tests.perContainerProxyFailClosed?.ok,
    },
  }, null, 2));
  process.exit(results.all_ok ? 0 : 1);
})();
