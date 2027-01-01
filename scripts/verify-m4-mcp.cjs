const cp = require("child_process");
const fs = require("fs");
const http = require("http");
const path = require("path");
const readline = require("readline");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const mcpServerPath = path.join(root, "mcp", "server.mjs");
const runtimeDir = path.join(root, ".runtime", "m4-mcp");
const evidenceDir = path.join(root, "evidence");
const reportOut = path.join(evidenceDir, "m4-mcp-tests.json");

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
public static class CrbM4Cap {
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
$wins = [CrbM4Cap]::Wins([uint32]${pidMain})
$h = $wins | Where-Object { ([CrbM4Cap]::Title($_)) -like "*MCP*" -or ([CrbM4Cap]::Title($_)) -like "*Chromium*" } | Select-Object -First 1
if (-not $h -and $wins.Count -gt 0) { $h = $wins[0] }
if ($h) {
  [CrbM4Cap]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 350
  $r = New-Object CrbM4Cap+RECT
  [CrbM4Cap]::GetWindowRect($h, [ref]$r) | Out-Null
  $bmp = New-Object System.Drawing.Bitmap(($r.Right-$r.Left), ($r.Bottom-$r.Top))
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $hdc = $g.GetHdc()
  [CrbM4Cap]::PrintWindow($h, $hdc, 2) | Out-Null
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

function createTestWebServer(port) {
  const srv = http.createServer((req, res) => {
    if (req.url.startsWith("/api/payload")) {
      res.writeHead(200, { "Content-Type": "application/json", "X-Custom-Test": "crb-m4" });
      res.end(JSON.stringify({ ok: true, secretMarker: "network-body-captured-2026" }));
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><head><title>M4 MCP Fixture</title></head><body>
      <h1>MCP Fixture</h1>
      <input id="inp" type="text" placeholder="Type here">
      <button id="btn" onclick="document.getElementById('out').textContent='clicked:' + document.getElementById('inp').value">Submit</button>
      <div id="out">idle</div>
      <script>
        console.warn("m4-console-probe");
        fetch("/api/payload").then(r => r.json()).then(d => { window.__apiLoaded = d.secretMarker; });
      </script>
    </body></html>`);
  });
  return {
    start: () => new Promise((r) => srv.listen(port, "127.0.0.1", r)),
    close: () => new Promise((r) => srv.close(() => r())),
  };
}

class McpClient {
  constructor(dataDir) {
    this.proc = cp.spawn("node", [mcpServerPath, "--data-dir", dataDir], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    this.nextId = 1;
    this.pending = new Map();
    this.rl = readline.createInterface({ input: this.proc.stdout });
    this.rl.on("line", (line) => {
      try {
        const msg = JSON.parse(line);
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          resolve(msg);
        }
      } catch {}
    });
  }
  request(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error("MCP timeout: " + method)); }, 20000);
      this.pending.set(id, { resolve: (m) => { clearTimeout(t); resolve(m); } });
      this.proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }
  async callTool(name, args = {}) {
    const resp = await this.request("tools/call", { name, arguments: args });
    const txt = resp?.result?.content?.[0]?.text || "{}";
    return { isError: Boolean(resp?.result?.isError), body: JSON.parse(txt) };
  }
  close() {
    this.rl.close();
    this.proc.kill();
  }
}

function rawHttpPost(port, headers, body) {
  return new Promise((resolve) => {
    const req = http.request({ hostname: "127.0.0.1", port, path: "/", method: "POST", headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", (e) => resolve({ status: 0, text: e.message }));
    req.write(body);
    req.end();
  });
}

(async () => {
  fs.rmSync(runtimeDir, { recursive: true, force: true });
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.mkdirSync(evidenceDir, { recursive: true });

  const webSrv = createTestWebServer(19495);
  await webSrv.start();

  const userDataDir = path.join(runtimeDir, "profile");
  const lockPath = path.join(userDataDir, "mcp_bridge.json");
  fs.mkdirSync(userDataDir, { recursive: true });
  const results = { started_at: new Date().toISOString(), tests: {}, errors: [] };
  let browser, pid, mcp;

  try {
    const proc = cp.spawn(
      exePath,
      [
        `--user-data-dir=${userDataDir}`,
        "--remote-debugging-port=19499",
        "--remote-debugging-address=127.0.0.1",
        "--no-first-run",
        "--no-default-browser-check",
        "--window-size=1280,820",
        "about:blank",
      ],
      { stdio: "ignore", detached: true }
    );
    proc.unref();

    for (let i = 0; i < 40; i++) { pid = getMainPid(19499); if (pid) break; await sleep(250); }
    for (let i = 0; i < 40; i++) {
      try { browser = await chromium.connectOverCDP("http://127.0.0.1:19499", { timeout: 1000 }); break; } catch {}
      await sleep(250);
    }
    if (!browser || !pid) throw new Error("Không khởi động được Chromium.");
    await sleep(800);

    // 1. Default OFF: mcp_bridge.json MUST NOT exist!
    results.tests.defaultOffNoLockfile = { ok: !fs.existsSync(lockPath) };

    // 2. Open chrome://crb-mcp/ and turn MCP ON (scoped permissions first, full_control=false)
    const ctx = browser.contexts()[0];
    const pMcp = await ctx.newPage();
    await pMcp.goto("chrome://crb-mcp/", { waitUntil: "domcontentloaded" });
    await sleep(500);
    await pMcp.evaluate(() => document.getElementById("chk-enabled").click());
    await sleep(700);
    const lock = fs.existsSync(lockPath) ? JSON.parse(fs.readFileSync(lockPath, "utf8")) : null;
    results.tests.enabledCreatesAuthenticatedLock = {
      ok: Boolean(lock && lock.port > 0 && /^[0-9a-f]{64}$/.test(lock.token)),
      port: lock?.port || 0,
      tokenLen: lock?.token?.length || 0,
    };

    // 3. Reject missing/bad Bearer token (401) and browser Origin CSRF (403)
    const badAuth = await rawHttpPost(lock.port, { "Content-Type": "application/json", Authorization: "Bearer wrong" }, JSON.stringify({ tool: "status" }));
    const csrfReq = await rawHttpPost(lock.port, { "Content-Type": "application/json", Authorization: `Bearer ${lock.token}`, Origin: "https://evil.example" }, JSON.stringify({ tool: "status" }));
    results.tests.authAndCsrfProtection = {
      ok: badAuth.status === 401 && csrfReq.status === 403,
      badAuthStatus: badAuth.status,
      csrfStatus: csrfReq.status,
    };

    // 4. Spawn real MCP stdio server & test handshake + tools/list
    mcp = new McpClient(userDataDir);
    const init = await mcp.request("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "verify-m4", version: "1.0" } });
    const toolsList = await mcp.request("tools/list");
    const toolNames = (toolsList?.result?.tools || []).map((t) => t.name);
    const requiredBab = ["bab_list_profiles", "bab_list_tabs", "bab_open_url", "bab_read_page", "bab_click", "bab_fill", "bab_translate_text", "bab_hibernate_tabs"];
    results.tests.mcpHandshakeAndTools = {
      ok: init?.result?.serverInfo?.name === "crbrowser-mcp" && requiredBab.every((t) => toolNames.includes(t)) && toolNames.length >= 25,
      toolCount: toolNames.length,
      allBabPresent: requiredBab.every((t) => toolNames.includes(t)),
    };

    // 5. Scoped permission enforcement: work (allowed) succeeds, shop1 (blocked) fails!
    const deniedOpen = await mcp.callTool("bab_open_url", { profile_id: "shop1", url: "http://127.0.0.1:19495/" });
    const deniedCreate = await mcp.callTool("crb_create_profile", { name: "Unauthorized" });
    const allowedOpen = await mcp.callTool("bab_open_url", { profile_id: "work", url: "http://127.0.0.1:19495/" });
    results.tests.scopedPermissionEnforcement = {
      ok:
        deniedOpen.isError && deniedOpen.body?.error?.code === "PERMISSION_DENIED" &&
        deniedCreate.isError && deniedCreate.body?.error?.code === "PERMISSION_DENIED" &&
        !allowedOpen.isError && Boolean(allowedOpen.body?.result?.tab_id),
      deniedOpenCode: deniedOpen.body?.error?.code,
      deniedCreateCode: deniedCreate.body?.error?.code,
      allowedTabId: allowedOpen.body?.result?.tab_id,
    };

    // 6. Enable FULL CONTROL via chrome://crb-mcp/ UI and verify screenshot of UI!
    await pMcp.bringToFront();
    await pMcp.evaluate(() => document.getElementById("chk-full").click());
    await sleep(600);
    captureWindow(pid, path.join(evidenceDir, "m4-mcp-ui.png"));

    // 7. Full control: open shop1 tab, enable live network listener BEFORE navigating!
    const openShop = await mcp.callTool("bab_open_url", { profile_id: "shop1", url: "about:blank" });
    const tid = openShop.body?.result?.tab_id;
    await mcp.callTool("crb_network_start", { tab_id: tid });
    await mcp.callTool("crb_tab_action", { tab_id: tid, action: "navigate", url: "http://127.0.0.1:19495/" });
    await sleep(1400);

    // 8. DOM Read / Fill / Click / Eval
    const readRes = await mcp.callTool("bab_read_page", { tab_id: tid });
    await mcp.callTool("bab_fill", { tab_id: tid, selector: "#inp", value: "hello-m4" });
    await mcp.callTool("bab_click", { tab_id: tid, selector: "#btn" });
    const evalRes = await mcp.callTool("crb_eval_js", { tab_id: tid, expression: "document.getElementById('out').textContent" });
    results.tests.domReadFillClickEval = {
      ok:
        readRes.body?.result?.title === "M4 MCP Fixture" &&
        evalRes.body?.result?.value === "clicked:hello-m4",
      title: readRes.body?.result?.title,
      evalValue: evalRes.body?.result?.value,
    };

    // 9. Live Network Request Listener & Response Body!
    await mcp.callTool("crb_cdp_send", { tab_id: tid, method: "Runtime.evaluate", params: { expression: "fetch('/api/payload?probe=1').then(r => r.text())", awaitPromise: true, returnByValue: true } });
    await sleep(300);
    const netRes = await mcp.callTool("crb_network_requests", { tab_id: tid, url_filter: "/api/payload" });
    const apiReq = (netRes.body?.result || []).find((r) => r.url.includes("/api/payload"));
    const bodyRes = apiReq ? await mcp.callTool("crb_network_body", { tab_id: tid, request_id: apiReq.request_id }) : null;
    results.tests.networkListenerAndBody = {
      ok: Boolean(apiReq && apiReq.status === 200 && (bodyRes?.body?.result?.body || "").includes("network-body-captured-2026")),
      capturedCount: (netRes.body?.result || []).length,
      status: apiReq?.status || 0,
      hasExpectedBody: (bodyRes?.body?.result?.body || "").includes("network-body-captured-2026"),
    };

    // 10. Console Logs + Raw CDP Pass-Through + Screenshot + Cookies + Hibernate
    const logsRes = await mcp.callTool("crb_console_logs", { tab_id: tid });
    const hasWarn = (logsRes.body?.result || []).some((l) => (l.text || "").includes("m4-console-probe"));
    const cdpRes = await mcp.callTool("crb_cdp_send", { tab_id: tid, method: "Runtime.evaluate", params: { expression: "21 + 21", returnByValue: true } });
    const shotRes = await mcp.callTool("crb_screenshot", { tab_id: tid });
    const shotB64 = shotRes.body?.result?.data || "";
    const isPng = shotB64.length > 200 && Buffer.from(shotB64, "base64").subarray(0, 4).toString("hex") === "89504e47";

    await mcp.callTool("crb_cookies", { tab_id: tid, op: "set", name: "m4_ck", value: "v123", url: "http://127.0.0.1:19495/" });
    const ckGet = await mcp.callTool("crb_cookies", { tab_id: tid, op: "get", urls: ["http://127.0.0.1:19495/"] });
    const ckFound = (ckGet.body?.result?.cookies || []).some((c) => c.name === "m4_ck" && c.value === "v123");
    const hibRes = await mcp.callTool("bab_hibernate_tabs");

    results.tests.cdpConsoleScreenshotCookiesHibernate = {
      ok: hasWarn && cdpRes.body?.result?.result?.value === 42 && isPng && ckFound && !hibRes.isError,
      hasConsoleWarn: hasWarn,
      cdpEval42: cdpRes.body?.result?.result?.value,
      screenshotIsPng: isPng,
      cookieRoundTrip: ckFound,
      hibernate: hibRes.body?.result,
    };

    // 11. Disable MCP -> lockfile deleted immediately!
    await pMcp.bringToFront();
    await pMcp.evaluate(() => document.getElementById("chk-enabled").click());
    await sleep(600);
    results.tests.disableRemovesLockfile = { ok: !fs.existsSync(lockPath) };
  } catch (e) {
    results.errors.push(String(e && e.stack ? e.stack : e));
  } finally {
    mcp?.close();
    await browser?.close().catch(() => {});
    try {
      cp.execFileSync("pwsh", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*m4-mcp*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { windowsHide: true });
    } catch {}
    await webSrv.close().catch(() => {});
    results.finished_at = new Date().toISOString();
    results.all_ok =
      results.errors.length === 0 &&
      Object.values(results.tests).every((t) => t && t.ok === true);
    fs.writeFileSync(reportOut, JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
    process.exit(results.all_ok ? 0 : 1);
  }
})();
