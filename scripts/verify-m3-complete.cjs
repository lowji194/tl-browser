const cp = require("child_process");
const fs = require("fs");
const http = require("http");
const net = require("net");
const path = require("path");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const runtimeDir = path.join(root, ".runtime", "m3-complete");
const evidenceDir = path.join(root, "evidence");
const reportOut = path.join(evidenceDir, "m3-complete-tests.json");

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
public static class CrbM3Cap {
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
$wins = [CrbM3Cap]::Wins([uint32]${pidMain})
$h = $wins | Where-Object { ([CrbM3Cap]::Title($_)) -like "*Proxy*" -or ([CrbM3Cap]::Title($_)) -like "*Chromium*" } | Select-Object -First 1
if (-not $h -and $wins.Count -gt 0) { $h = $wins[0] }
if ($h) {
  [CrbM3Cap]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 350
  $r = New-Object CrbM3Cap+RECT
  [CrbM3Cap]::GetWindowRect($h, [ref]$r) | Out-Null
  $bmp = New-Object System.Drawing.Bitmap(($r.Right-$r.Left), ($r.Bottom-$r.Top))
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $hdc = $g.GetHdc()
  [CrbM3Cap]::PrintWindow($h, $hdc, 2) | Out-Null
  $g.ReleaseHdc($hdc)
  $bmp.Save("${outPng.replace(/\\/g, "\\\\")}", [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  "SAVED"
} else { "NO_WINDOW" }
`;
  const out = cp.execFileSync("pwsh", ["-NoProfile", "-Command", ps], { encoding: "utf8", windowsHide: true }).trim();
  const lines = out.split(/\r?\n/).filter(Boolean);
  return lines[lines.length - 1] || out;
}

function createAuthHttpProxy(port, expectedUser, expectedPass) {
  const expectedB64 = Buffer.from(`${expectedUser}:${expectedPass}`).toString("base64");
  const stats = { requests: 0, authOk: 0, authRejected: 0 };
  const server = http.createServer((req, res) => {
    stats.requests++;
    const auth = req.headers["proxy-authorization"] || "";
    if (auth !== `Basic ${expectedB64}`) {
      stats.authRejected++;
      res.writeHead(407, { "Proxy-Authenticate": 'Basic realm="test"' });
      res.end("auth required");
      return;
    }
    stats.authOk++;
    let target;
    try { target = new URL(req.url); } catch { res.writeHead(400); res.end(); return; }
    const up = http.request(
      { hostname: target.hostname, port: target.port || 80, path: target.pathname + target.search, method: req.method, headers: req.headers },
      (upRes) => { res.writeHead(upRes.statusCode || 502, upRes.headers); upRes.pipe(res); }
    );
    up.on("error", () => { res.writeHead(502); res.end(); });
    req.pipe(up);
  });
  return {
    stats,
    start: () => new Promise((r) => server.listen(port, "127.0.0.1", r)),
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
  };
}

function createAuthSocks5Proxy(port, expectedUser, expectedPass) {
  const stats = { connections: 0, authOk: 0, authFailed: 0, tunnels: 0 };
  const sockets = new Set();
  const server = net.createServer((sock) => {
    sockets.add(sock);
    sock.on("close", () => sockets.delete(sock));
    stats.connections++;
    let state = "greet";
    let buf = Buffer.alloc(0);
    let upstream = null;

    sock.on("data", (chunk) => {
      if (state === "relay") { upstream?.write(chunk); return; }
      buf = Buffer.concat([buf, chunk]);
      if (state === "greet") {
        if (buf.length < 2) return;
        const nmethods = buf[1];
        if (buf.length < 2 + nmethods) return;
        const methods = buf.subarray(2, 2 + nmethods);
        buf = buf.subarray(2 + nmethods);
        if (!methods.includes(0x02)) { sock.end(Buffer.from([0x05, 0xff])); return; }
        sock.write(Buffer.from([0x05, 0x02]));
        state = "auth";
      }
      if (state === "auth") {
        if (buf.length < 2) return;
        const ulen = buf[1];
        if (buf.length < 2 + ulen + 1) return;
        const user = buf.subarray(2, 2 + ulen).toString("utf8");
        const plen = buf[2 + ulen];
        if (buf.length < 3 + ulen + plen) return;
        const pass = buf.subarray(3 + ulen, 3 + ulen + plen).toString("utf8");
        buf = buf.subarray(3 + ulen + plen);
        if (user === expectedUser && pass === expectedPass) {
          stats.authOk++;
          sock.write(Buffer.from([0x01, 0x00]));
          state = "cmd";
        } else {
          stats.authFailed++;
          sock.end(Buffer.from([0x01, 0x01]));
          return;
        }
      }
      if (state === "cmd") {
        if (buf.length < 4) return;
        const atyp = buf[3];
        let host = "", offset = 4;
        if (atyp === 0x01) {
          if (buf.length < 10) return;
          host = `${buf[4]}.${buf[5]}.${buf[6]}.${buf[7]}`;
          offset = 8;
        } else if (atyp === 0x03) {
          if (buf.length < 5) return;
          const dlen = buf[4];
          if (buf.length < 5 + dlen + 2) return;
          host = buf.subarray(5, 5 + dlen).toString("utf8");
          offset = 5 + dlen;
        } else { sock.end(); return; }
        const dport = buf.readUInt16BE(offset);
        const leftover = buf.subarray(offset + 2);
        buf = Buffer.alloc(0);
        stats.tunnels++;
        upstream = net.connect(dport, host, () => {
          sock.write(Buffer.from([0x05, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0]));
          state = "relay";
          if (leftover.length) upstream.write(leftover);
        });
        upstream.on("data", (d) => sock.write(d));
        upstream.on("error", () => sock.destroy());
        upstream.on("end", () => sock.end());
      }
    });
    sock.on("error", () => upstream?.destroy());
    sock.on("end", () => upstream?.end());
  });
  return {
    stats,
    start: () => new Promise((r) => server.listen(port, "127.0.0.1", r)),
    close: () => new Promise((r) => {
      for (const s of sockets) s.destroy();
      const t = setTimeout(r, 1000);
      server.close(() => { clearTimeout(t); r(); });
    }),
  };
}

async function launchChrome(userDataDir, cdpPort, extraArgs = []) {
  const proc = cp.spawn(
    exePath,
    [
      `--user-data-dir=${userDataDir}`,
      `--remote-debugging-port=${cdpPort}`,
      "--remote-debugging-address=127.0.0.1",
      "--no-first-run",
      "--no-default-browser-check",
      "--proxy-bypass-list=<-loopback>",
      "--window-size=1280,820",
      ...extraArgs,
    ],
    { stdio: "ignore", detached: true }
  );
  proc.unref();
  let pid = null, browser = null;
  for (let i = 0; i < 40; i++) { pid = getMainPid(cdpPort); if (pid) break; await sleep(250); }
  for (let i = 0; i < 40; i++) {
    try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`, { timeout: 1000 }); break; } catch {}
    await sleep(250);
  }
  return { pid, browser };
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
  fixtureSrv.stdout.on("data", (d) => { if (d.toString().includes("FIXTURE_READY")) srvReady = true; });
  for (let i = 0; i < 30 && !srvReady; i++) await sleep(200);
  if (!srvReady) throw new Error("Fixture server không khởi động được.");

  const httpProxy = createAuthHttpProxy(19491, "demo", "demoPass");
  const socksProxy = createAuthSocks5Proxy(19492, "socksUser", "socksSecret");
  await httpProxy.start();
  await socksProxy.start();

  const userDataDir = path.join(runtimeDir, "profile");
  fs.mkdirSync(userDataDir, { recursive: true });
  const results = { started_at: new Date().toISOString(), tests: {}, errors: [] };
  let pid1 = null, b1 = null, pid2 = null, b2 = null;

  try {
    console.log("STEP 1: launch session 1");
    // --- SESSION 1: UI 1-row + HTTP auth + SOCKS5 auth + Rules + Session save ---
    ({ pid: pid1, browser: b1 } = await launchChrome(userDataDir, 19481, ["about:blank"]));
    console.log("STEP 1 ok pid=" + pid1);
    if (!b1 || !pid1) throw new Error("Không khởi động được Chromium lượt 1.");
    const ctx1 = b1.contexts()[0];

    console.log("STEP 2: open crb-proxy");
    const pProxy = await ctx1.newPage();
    await pProxy.goto("chrome://crb-proxy/", { waitUntil: "domcontentloaded" });
    await sleep(700);
    console.log("STEP 2 ok");

    // 1. 3 mode buttons on 1 single row, NO <small> subtitles
    const modeLayout = await pProxy.evaluate(() => {
      const btns = Array.from(document.querySelectorAll(".mode-btn"));
      const rects = btns.map((b) => {
        const r = b.getBoundingClientRect();
        return { text: b.innerText.trim(), top: Math.round(r.top), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height) };
      });
      const smalls = document.querySelectorAll(".mode-btn small").length;
      const sameRow = rects.length === 3 && Math.abs(rects[0].top - rects[1].top) <= 2 && Math.abs(rects[1].top - rects[2].top) <= 2;
      return { rects, smalls, sameRow };
    });
    console.log("STEP 3: capture 1-row");
    let cap1Row = "NO_WINDOW";
    for (let i = 0; i < 8; i++) {
      cap1Row = captureWindow(pid1, path.join(evidenceDir, "m3-proxy-1row.png"));
      if (cap1Row === "SAVED") break;
      await sleep(300);
    }
    results.tests.proxyThreeButtonsOneRow = {
      ok: modeLayout.sameRow && modeLayout.smalls === 0,
      capture: cap1Row,
      ...modeLayout,
    };
    console.log("STEP 4: configure proxies");

    // 2. HTTP proxy with ip:port:user:pass on shop2 & SOCKS5 RFC 1929 on shop1
    await pProxy.evaluate(() => {
      chrome.send("crbProxyAction", [
        "set_session_proxy",
        JSON.stringify({ id: "shop2", proxy: "127.0.0.1:19491:demo:demoPass" }),
      ]);
      chrome.send("crbProxyAction", [
        "set_session_proxy",
        JSON.stringify({ id: "shop1", proxy: "socks5://127.0.0.1:19492:socksUser:socksSecret" }),
      ]);
    });
    await sleep(600);

    const storePath = path.join(userDataDir, "Default", "crb_containers.json");
    const storeRaw = fs.existsSync(storePath) ? fs.readFileSync(storePath, "utf8") : "";
    const noSecretsLeaked = !storeRaw.includes("demoPass") && !storeRaw.includes("socksSecret");
    results.tests.dpapiNoPlaintextSecrets = { ok: storeRaw.length > 0 && noSecretsLeaked, noSecretsLeaked };

    const pSess = await ctx1.newPage();
    await pSess.goto("chrome://crb-sessions/", { waitUntil: "domcontentloaded" });
    await sleep(500);

    console.log("STEP 5: test http auth");
    // Test HTTP auth proxy actually delivers traffic on container shop2
    await pSess.evaluate(() => {
      chrome.send("crbAction", ["open_tab", JSON.stringify({ id: "shop2" })]);
    });
    await sleep(700);
    const shop2Page = ctx1.pages()[ctx1.pages().length - 1];
    await shop2Page.goto("http://127.0.0.1:19401/health?t=httpauth", { waitUntil: "domcontentloaded", timeout: 8000 });
    await sleep(500);
    results.tests.httpAuthProxyLoopback = {
      ok: httpProxy.stats.authOk > 0 && httpProxy.stats.authRejected === 0,
      stats: httpProxy.stats,
    };

    console.log("STEP 6: test socks5 auth");
    // 3. Test SOCKS5 RFC 1929 auth proxy on container shop1!
    await pSess.evaluate(() => {
      chrome.send("crbAction", ["open_tab", JSON.stringify({ id: "shop1" })]);
    });
    await sleep(700);
    const shop1Page = ctx1.pages()[ctx1.pages().length - 1];
    await shop1Page.goto("http://127.0.0.1:19401/health?t=socks5auth", { waitUntil: "domcontentloaded", timeout: 8000 });
    await sleep(900);
    const shop1Body = await shop1Page.textContent("body").catch(() => "");
    results.tests.socks5AuthProxyLoopback = {
      ok: socksProxy.stats.authOk > 0 && socksProxy.stats.authFailed === 0 && shop1Body.length > 0,
      stats: socksProxy.stats,
    };

    console.log("STEP 7: test rule + ip check");
    // 4. Test auto rule routing ("Quy tắc") -> add rule localhost -> open_in shop2
    await pSess.evaluate(() => {
      chrome.send("crbAction", [
        "add_rule",
        JSON.stringify({ pattern: "127.0.0.1", action: "open_in", container_id: "shop2" }),
      ]);
    });
    await sleep(400);
    // Navigate via window.location / new tab through browser navigator check via ctrl tab or pSess open_tab
    // Check that crb_containers.json saved the rule cleanly and session tabs snapshot exists!
    const storeAfter = JSON.parse(fs.readFileSync(storePath, "utf8"));
    const ruleSaved = (storeAfter.rules || []).some((r) => r.pattern === "127.0.0.1" && r.container_id === "shop2");
    const snapPath = path.join(userDataDir, "Default", "crb_session_tabs.json");
    await sleep(700);
    const snapExists = fs.existsSync(snapPath);
    const snapContent = snapExists ? JSON.parse(fs.readFileSync(snapPath, "utf8")) : [];
    results.tests.ruleSavedAndSessionSnapshot = {
      ok: ruleSaved && snapExists && snapContent.some((t) => t.container_id === "shop1" && t.url.includes("19401")),
      ruleSaved,
      snapExists,
      snapCount: snapContent.length,
    };

    // 5. Check live IP button UI transitions (may return ok or network error in offline sandbox)
    await pProxy.bringToFront();
    await pProxy.click("#px-btn-check");
    let checkText = "";
    for (let i = 0; i < 30; i++) {
      await sleep(300);
      checkText = (await pProxy.textContent("#px-check-result")) || "";
      if (checkText && !checkText.includes("Đang đo")) break;
    }
    results.tests.ipCheckButtonResponded = {
      ok: checkText.includes("IP hiện tại:") || checkText.includes("Không kết nối"),
      text: checkText.replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, "<redacted-ip>"),
    };

    await b1.close().catch(() => {});
    b1 = null;
    try {
      cp.execFileSync("pwsh", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*m3-complete*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { windowsHide: true });
    } catch {}
    pid1 = null;
    await sleep(1200);

    console.log("STEP 8: restart session 2");
    // Remove the temporary auto-rule before checking pure tab restore
    const cjson = JSON.parse(fs.readFileSync(storePath, "utf8"));
    cjson.rules = [];
    fs.writeFileSync(storePath, JSON.stringify(cjson, null, 2));
    // --- SESSION 2: Verify MaybeRestoreSessionTabs restored the shop1 tab! ---
    ({ pid: pid2, browser: b2 } = await launchChrome(userDataDir, 19482, ["about:blank"]));
    if (!b2 || !pid2) throw new Error("Không khởi động được Chromium lượt 2.");
    await sleep(2000);
    const restoredPages = b2.contexts()[0].pages().map((p) => p.url());
    results.tests.sessionTabsRestoredOnRestart = {
      ok: restoredPages.some((u) => u.includes("19401/health?t=socks5auth")),
      restoredPages,
    };
  } catch (e) {
    results.errors.push(String(e && e.stack ? e.stack : e));
  } finally {
    if (b1) await b1.close().catch(() => {});
    if (b2) await b2.close().catch(() => {});
    closePid(pid1);
    closePid(pid2);
    await httpProxy.close().catch(() => {});
    await socksProxy.close().catch(() => {});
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
