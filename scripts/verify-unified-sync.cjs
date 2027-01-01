const cp = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");
const zlib = require("zlib");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const runtimeDir = path.join(root, ".runtime", "unified-sync-verify");
const evidenceDir = path.join(root, "evidence");
const reportOut = path.join(evidenceDir, "unified-sync-tests.json");

const EXT_ID = "aapbdbdomjkkjkaonfhkkikfgjllcleb"; // Google Translate (Chrome Web Store)
const TEST_REFRESH = "mock_refresh_loopback_test";
const TEST_ACCESS = "ya29.mock_access_unified_123";
const TEST_GH_TOKEN = "mock_gh_pat_loopback_test_only";
const PASS = "UnifiedE2EE#2026";

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}

function makeAvatarPng(rBg, gBg, bBg, rFg, gFg, bFg, size = 96) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cx = size / 2, cy = size / 2;
  for (let y = 0; y < size; y++) {
    const row = y * (1 + size * 4);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const dx = x - cx, dy = y - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      const isHead = Math.hypot(x - cx, y - size * 0.36) < size * 0.19;
      const isBody = Math.hypot(x - cx, (y - size * 0.78) * 1.15) < size * 0.30;
      const fg = isHead || isBody;
      const shade = Math.max(0.75, 1 - (d / size) * 0.35);
      const o = row + 1 + x * 4;
      raw[o] = fg ? rFg : Math.round(rBg * shade);
      raw[o + 1] = fg ? gFg : Math.round(gBg * shade);
      raw[o + 2] = fg ? bFg : Math.round(bBg * shade);
      raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function encryptCrbsync(payloadObj, passphrase) {
  const aad = "crbsync-v1|schema=4";
  const salt = crypto.randomBytes(32);
  const nonce = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(passphrase, salt, 600000, 32, "sha256");
  const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const pt = Buffer.from(JSON.stringify(payloadObj), "utf8");
  const ct = Buffer.concat([cipher.update(pt), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    format: "crbsync-v1",
    schema_version: 4,
    kdf: "pbkdf2-sha256",
    iterations: 600000,
    cipher: "aes-256-gcm",
    aad,
    salt_b64: salt.toString("base64"),
    nonce_b64: nonce.toString("base64"),
    ciphertext_b64: Buffer.concat([ct, tag]).toString("base64"),
  }, null, 2);
}

function startMockGoogle(port) {
  const avatarPng = makeAvatarPng(37, 99, 235, 255, 255, 255, 96);
  const state = {
    authSeen: false,
    pkceS256: false,
    pkceVerified: false,
    tokenExchanged: false,
    avatarDownloaded: false,
    revoked: false,
    uploads: 0,
    downloads: 0,
    fileId: null,
    fileContent: null,
  };
  let pendingChallenge = null;
  let issuedCode = null;

  const server = http.createServer((req, res) => {
    const u = new URL(req.url, `http://127.0.0.1:${port}`);
    if (u.pathname === "/avatar-google.png") {
      state.avatarDownloaded = true;
      res.writeHead(200, { "Content-Type": "image/png" });
      res.end(avatarPng);
      return;
    }
    if (u.pathname === "/o/oauth2/v2/auth") {
      state.authSeen = true;
      state.pkceS256 = u.searchParams.get("code_challenge_method") === "S256";
      pendingChallenge = u.searchParams.get("code_challenge");
      issuedCode = "gd_code_" + crypto.randomBytes(6).toString("hex");
      const cb = new URL(u.searchParams.get("redirect_uri"));
      cb.searchParams.set("code", issuedCode);
      cb.searchParams.set("state", u.searchParams.get("state"));
      res.writeHead(302, { Location: cb.toString() });
      res.end();
      return;
    }
    if (u.pathname === "/token" && req.method === "POST") {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const params = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
        const grant = params.get("grant_type");
        if (grant === "authorization_code") {
          const computed = crypto.createHash("sha256").update(params.get("code_verifier") || "").digest("base64url");
          state.pkceVerified = Boolean(pendingChallenge && computed === pendingChallenge);
          state.tokenExchanged = params.get("code") === issuedCode && state.pkceVerified;
          if (!state.tokenExchanged) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "invalid_grant" }));
            return;
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({
            access_token: TEST_ACCESS,
            refresh_token: TEST_REFRESH,
            expires_in: 3600,
            token_type: "Bearer",
          }));
          return;
        }
        if (grant === "refresh_token" && params.get("refresh_token") === TEST_REFRESH) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ access_token: TEST_ACCESS, expires_in: 3600, token_type: "Bearer" }));
          return;
        }
        res.writeHead(400);
        res.end();
      });
      return;
    }
    if (u.pathname === "/oauth2/v3/userinfo") {
      if (req.headers["authorization"] !== `Bearer ${TEST_ACCESS}`) { res.writeHead(401); res.end(); return; }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        email: "tester.crb@example.com",
        name: "Nguyễn Thế Lợi",
        picture: `http://127.0.0.1:${port}/avatar-google.png`,
      }));
      return;
    }
    if (u.pathname === "/revoke" && req.method === "POST") {
      if (u.searchParams.get("token") === TEST_REFRESH) state.revoked = true;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{}");
      return;
    }
    if (u.pathname === "/drive/v3/files" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ files: state.fileId ? [{ id: state.fileId, name: "crbrowser-sync.crbsync" }] : [] }));
      return;
    }
    if (u.pathname === "/upload/drive/v3/files" && req.method === "POST") {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        const parts = raw.split(/--crb_sync_boundary_\d+/);
        for (const pt of parts) {
          if (pt.includes('"format"') && pt.includes('"crbsync-v1"')) {
            const idx = pt.indexOf("{");
            const last = pt.lastIndexOf("}");
            if (idx >= 0 && last > idx) state.fileContent = pt.slice(idx, last + 1).trim();
          }
        }
        state.fileId = "gd_file_1";
        state.uploads++;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ id: state.fileId }));
      });
      return;
    }
    if (u.pathname.startsWith("/drive/v3/files/") && u.searchParams.get("alt") === "media") {
      state.downloads++;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(state.fileContent || "");
      return;
    }
    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, state })));
}

function startMockGitHub(port) {
  const avatarPng = makeAvatarPng(16, 185, 129, 255, 255, 255, 96);
  const state = {
    userFetched: false,
    avatarDownloaded: false,
    gists: new Map(),
    pushes: 0,
    pulls: 0,
    lastPublicFlag: null,
    lastBundle: null,
  };
  const checkAuth = (req) => req.headers["authorization"] === `Bearer ${TEST_GH_TOKEN}`;

  const server = http.createServer((req, res) => {
    const u = new URL(req.url, `http://127.0.0.1:${port}`);
    if (u.pathname === "/avatar-github.png") {
      state.avatarDownloaded = true;
      res.writeHead(200, { "Content-Type": "image/png" });
      res.end(avatarPng);
      return;
    }
    if (u.pathname === "/user" && req.method === "GET") {
      if (!checkAuth(req)) { res.writeHead(401, { "Content-Type": "application/json" }); res.end("{}"); return; }
      state.userFetched = true;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        login: "octotester",
        name: "Octo Tester",
        avatar_url: `http://127.0.0.1:${port}/avatar-github.png`,
      }));
      return;
    }
    if (u.pathname === "/gists" && req.method === "GET") {
      if (!checkAuth(req)) { res.writeHead(401); res.end("{}"); return; }
      const list = Array.from(state.gists.values()).map((g) => ({
        id: g.id,
        public: g.public,
        owner: { login: "octotester" },
        files: { "crbrowser-sync.crbsync": { filename: "crbrowser-sync.crbsync" } },
      }));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(list));
      return;
    }
    if (u.pathname === "/gists" && req.method === "POST") {
      if (!checkAuth(req)) { res.writeHead(401); res.end("{}"); return; }
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        const id = "gist_mock_001";
        const content = body.files["crbrowser-sync.crbsync"].content;
        state.gists.set(id, { id, public: Boolean(body.public), content });
        state.lastPublicFlag = body.public;
        state.lastBundle = content;
        state.pushes++;
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ id }));
      });
      return;
    }
    if (u.pathname.startsWith("/gists/") && req.method === "PATCH") {
      if (!checkAuth(req)) { res.writeHead(401); res.end("{}"); return; }
      const id = u.pathname.split("/")[2];
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        const content = body.files["crbrowser-sync.crbsync"].content;
        const g = state.gists.get(id) || { id, public: false };
        g.content = content;
        state.gists.set(id, g);
        state.lastBundle = content;
        state.pushes++;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ id }));
      });
      return;
    }
    if (u.pathname.startsWith("/gists/") && req.method === "GET") {
      if (!checkAuth(req)) { res.writeHead(401); res.end("{}"); return; }
      const id = u.pathname.split("/")[2];
      const g = state.gists.get(id);
      if (!g) { res.writeHead(404); res.end("{}"); return; }
      state.pulls++;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({
        id: g.id,
        files: { "crbrowser-sync.crbsync": { content: g.content } },
      }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, state })));
}

function psRun(script) {
  const full = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ${script}`;
  const out = cp.execFileSync("pwsh", ["-NoProfile", "-Command", full], { encoding: "utf8", windowsHide: true });
  const lines = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines[lines.length - 1] || "";
}

function getMainPid(cdpPort) {
  return Number(psRun(`$p = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*--remote-debugging-port=${cdpPort}*' -and $_.CommandLine -notlike '*--type=*' } | Select-Object -First 1; if ($p) { "$($p.ProcessId)" } else { "" }`)) || null;
}

function killProfile(tag) {
  try {
    cp.execFileSync("pwsh", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${tag}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { windowsHide: true });
  } catch {}
}

function listMenuTextAndShot(pidMain, namePattern, outPng) {
  const shotBlock = outPng ? `
  Add-Type -AssemblyName System.Drawing
  $best = [IntPtr]::Zero; $bestArea = 0
  foreach ($h in [CrbUniCap]::Wins(${pidMain})) {
    $r = New-Object CrbUniCap+RECT
    [CrbUniCap]::GetWindowRect($h, [ref]$r) | Out-Null
    $a = ($r.Right - $r.Left) * ($r.Bottom - $r.Top)
    if ($a -gt $bestArea) { $bestArea = $a; $best = $h }
  }
  if ($best -ne [IntPtr]::Zero) {
    $r = New-Object CrbUniCap+RECT
    [CrbUniCap]::GetWindowRect($best, [ref]$r) | Out-Null
    $bmp = New-Object System.Drawing.Bitmap(($r.Right - $r.Left), ($r.Bottom - $r.Top))
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $hdc = $g.GetHdc()
    [CrbUniCap]::PrintWindow($best, $hdc, 2) | Out-Null
    $g.ReleaseHdc($hdc)
    $bmp.Save("${outPng.replace(/\\/g, "\\\\")}", [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
  }` : "";
  const ps = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class CrbUniCap {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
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
$root = [System.Windows.Automation.AutomationElement]::RootElement
$pidCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, [int]${pidMain})
$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $pidCond)
$btn = $null
$allBtns = New-Object System.Collections.Generic.List[string]
foreach ($w in $wins) {
  $btns = $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)))
  foreach ($el in $btns) {
    $bn = $el.Current.Name
    if ($bn) { $allBtns.Add($bn) }
    if ($bn -match "${namePattern}") { $btn = $el; break }
  }
  if ($btn) { break }
}
if (-not $btn) { "BTN_NOT_FOUND::" + (($allBtns | Select-Object -Unique -First 15) -join ","); exit 0 }
try {
  $ep = $btn.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern)
  $ep.Expand()
} catch {
  try {
    $ip = $btn.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
    $ip.Invoke()
  } catch { "INVOKE_FAIL"; exit 0 }
}
Start-Sleep -Milliseconds 800
${shotBlock}
$texts = New-Object System.Collections.Generic.List[string]
$wins2 = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $pidCond)
foreach ($w in $wins2) {
  $all = $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  foreach ($el in $all) {
    $nm = $el.Current.Name
    if ($nm -and ($nm -match "Đồng bộ|Đăng nhập|Google Drive|GitHub|Octo|octotester|Nguyễn Thế Lợi|tester\\.crb|Đã đăng nhập|Công cụ")) {
      $texts.Add($nm)
    }
  }
}
[System.Windows.Forms.SendKeys]::SendWait("{ESC}") 2>$null
Start-Sleep -Milliseconds 200
($texts | Select-Object -Unique) -join " | "
`;
  return psRun(ps);
}

async function launchProfile(userDataDir, port) {
  const proc = cp.spawn(
    exePath,
    [
      `--user-data-dir=${userDataDir}`,
      `--remote-debugging-port=${port}`,
      "--remote-debugging-address=127.0.0.1",
      "--crb-gdrive-test-base=http://127.0.0.1:19477",
      "--crb-github-test-base=http://127.0.0.1:19478",
      "--no-first-run",
      "--no-default-browser-check",
      "--window-size=1240,860",
      "about:blank",
    ],
    { stdio: "ignore", detached: true }
  );
  proc.unref();
  let pid = null, browser = null;
  for (let i = 0; i < 40; i++) { pid = getMainPid(port); if (pid) break; await sleep(250); }
  for (let i = 0; i < 40; i++) {
    try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 1000 }); break; } catch {}
    await sleep(250);
  }
  if (!browser || !pid) throw new Error(`CDP_FAIL_${port}`);
  return { browser, pid };
}

async function waitBox(page, id, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const info = await page.evaluate((elId) => {
      const el = document.getElementById(elId);
      const b = document.getElementById("btn-pull");
      const b2 = document.getElementById("btn-gh-connect");
      const busy = (b && b.disabled) || (b2 && b2.disabled);
      return {
        text: el ? el.textContent : "",
        cls: el ? el.className : "",
        busy: Boolean(busy),
      };
    }, id);
    if (!info.busy && info.text && !info.text.includes("Đang ")) return info;
    await sleep(300);
  }
  return { text: "TIMEOUT", cls: "status err", busy: true };
}

async function saveShot(page, outPng) {
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  fs.writeFileSync(outPng, Buffer.from(data, "base64"));
  await cdp.detach().catch(() => {});
}

(async () => {
  fs.rmSync(runtimeDir, { recursive: true, force: true });
  fs.mkdirSync(runtimeDir, { recursive: true });
  const profA = path.join(runtimeDir, "uni-profA");
  const profB = path.join(runtimeDir, "uni-profB");
  const profC = path.join(runtimeDir, "uni-profC");
  fs.mkdirSync(path.join(profA, "Default"), { recursive: true });
  fs.mkdirSync(path.join(profB, "Default"), { recursive: true });
  fs.mkdirSync(path.join(profC, "Default"), { recursive: true });

  const { server: gSrv, state: gState } = await startMockGoogle(19477);
  const { server: ghSrv, state: ghState } = await startMockGitHub(19478);
  const results = { started_at: new Date().toISOString(), tests: {}, errors: [] };

  try {
    // --- Profile A: Chooser -> GitHub -> Avatar Menu -> Sign Out -> Google PKCE -> Avatar Menu ---
    const a = await launchProfile(profA, 19476);
    try {
      const p = a.browser.contexts()[0].pages()[0] || await a.browser.contexts()[0].newPage();
      await p.goto("chrome://crb-sync/", { waitUntil: "domcontentloaded" });
      await sleep(700);

      // 1. Signed-out 2-card chooser (NO legacy file/worker/client_id inputs)
      const chooserCheck = await p.evaluate(() => {
        const body = document.body.innerText;
        return {
          hasGoogleCard: Boolean(document.getElementById("btn-choose-google")),
          hasGitHubCard: Boolean(document.getElementById("btn-choose-github")),
          signedOutVisible: !document.getElementById("view-signed-out").classList.contains("hidden"),
          signedInHidden: document.getElementById("view-signed-in").classList.contains("hidden"),
          removedLegacyInputs:
            !document.getElementById("sync-path") &&
            !document.getElementById("cloud-url") &&
            !document.getElementById("gd-cid") &&
            !document.getElementById("gd-secret") &&
            !document.getElementById("sync-pass") &&
            !document.getElementById("opt-auto") &&
            !document.getElementById("opt-proxy-pass") &&
            !document.getElementById("btn-save-pref"),
          noLegacyCopy: !/\.crbsync|Client ID|Client Secret|Worker|Mật khẩu bảo vệ|Tự đồng bộ khi mở|Kèm mật khẩu proxy/i.test(body),
        };
      });
      await p.click('button[data-theme="light"]');
      await sleep(300);
      await saveShot(p, path.join(evidenceDir, "unified-sync-chooser-light.png"));
      await p.click('button[data-theme="dark"]');
      await sleep(300);
      await saveShot(p, path.join(evidenceDir, "unified-sync-chooser-dark.png"));

      results.tests.chooserAndCleanup = {
        ok: Object.values(chooserCheck).every(Boolean),
        ...chooserCheck,
      };

      // 2. GitHub connect + real avatar + Private Gist E2EE Push
      await p.click('button[data-theme="light"]');
      await sleep(200);
      await p.click("#btn-choose-github");
      await p.fill("#gh-token", TEST_GH_TOKEN);
      await p.click("#btn-gh-connect");
      const ghRes = await waitBox(p, "sync-status", 20000);
      await sleep(700);

      const ghAvatarInfo = await p.evaluate(() => {
        const im = document.querySelector("#acct-avatar img");
        return {
          name: document.getElementById("acct-name").textContent,
          sub: document.getElementById("acct-sub").textContent,
          badge: document.getElementById("acct-badge").textContent,
          hasImg: Boolean(im),
          srcPrefix: im ? im.src.slice(0, 26) : "",
          loaded: im ? (im.complete && im.naturalWidth > 0) : false,
        };
      });
      const ghCfgRaw = fs.readFileSync(path.join(profA, "Default", "crb_github_sync.json"), "utf8");
      const ghAvatarFile = fs.existsSync(path.join(profA, "Default", "crb_github_avatar.img"));
      const ghTokenLeaked = ghCfgRaw.includes(TEST_GH_TOKEN);
      const ghHasStoredPass = ghCfgRaw.includes("passphrase_dpapi");

      await p.click("#btn-push");
      const ghPushRes = await waitBox(p, "sync-status", 25000);
      await sleep(400);
      await saveShot(p, path.join(evidenceDir, "unified-sync-github-light.png"));

      const ghAppMenu = listMenuTextAndShot(a.pid, "^(Chrome|Chromium|Action required|Customize and control)", path.join(evidenceDir, "unified-app-menu-github.png"));
      const ghAvatarMenu = listMenuTextAndShot(a.pid, "^(You|Octo Tester|Nguyễn Thế Lợi)$", path.join(evidenceDir, "unified-avatar-github.png"));

      results.tests.githubConnectAvatarAndPush = {
        ok:
          ghRes.cls.includes("ok") &&
          ghState.userFetched &&
          ghState.avatarDownloaded &&
          ghAvatarFile &&
          !ghTokenLeaked &&
          !ghHasStoredPass &&
          ghAvatarInfo.hasImg &&
          ghAvatarInfo.srcPrefix.startsWith("data:image/png;base64,") &&
          ghAvatarInfo.loaded &&
          ghAvatarInfo.name === "Octo Tester" &&
          ghAvatarInfo.sub === "@octotester" &&
          ghPushRes.cls.includes("ok") &&
          ghState.lastPublicFlag === false &&
          ghState.pushes >= 1,
        ghAvatarInfo,
        ghAvatarFile,
        ghTokenLeaked,
        ghHasStoredPass,
        lastPublicFlag: ghState.lastPublicFlag,
        pushes: ghState.pushes,
        ghAppMenu,
        ghAvatarMenu,
      };

      // 3. Sign out -> Google PKCE S256 -> real Google avatar + Avatar menu & App menu
      await p.click("#btn-signout");
      await waitBox(p, "login-status", 15000);
      await sleep(500);
      const ghCleared = !fs.existsSync(path.join(profA, "Default", "crb_github_sync.json")) &&
                        !fs.existsSync(path.join(profA, "Default", "crb_github_avatar.img"));

      await p.click('button[data-theme="dark"]');
      await sleep(200);
      await p.click("#btn-choose-google");
      const gdRes = await waitBox(p, "sync-status", 25000);
      await sleep(700);

      const gdAvatarInfo = await p.evaluate(() => {
        const im = document.querySelector("#acct-avatar img");
        return {
          name: document.getElementById("acct-name").textContent,
          sub: document.getElementById("acct-sub").textContent,
          badge: document.getElementById("acct-badge").textContent,
          hasImg: Boolean(im),
          srcPrefix: im ? im.src.slice(0, 26) : "",
          loaded: im ? (im.complete && im.naturalWidth > 0) : false,
        };
      });
      const gdCfgRaw = fs.readFileSync(path.join(profA, "Default", "crb_gdrive_sync.json"), "utf8");
      const gdAvatarFile = fs.existsSync(path.join(profA, "Default", "crb_gdrive_avatar.img"));
      const gdTokenLeaked = gdCfgRaw.includes(TEST_REFRESH) || gdCfgRaw.includes(TEST_ACCESS);
      const gdHasStoredPass = gdCfgRaw.includes("passphrase_dpapi");
      await p.click("#btn-push");
      const gdPushRes = await waitBox(p, "sync-status", 25000);
      await sleep(300);
      await saveShot(p, path.join(evidenceDir, "unified-sync-google-dark.png"));

      const gdAppMenu = listMenuTextAndShot(a.pid, "^(Chrome|Chromium|Action required|Customize and control)", path.join(evidenceDir, "unified-app-menu-google.png"));
      const gdAvatarMenu = listMenuTextAndShot(a.pid, "^(You|Octo Tester|Nguyễn Thế Lợi)$", path.join(evidenceDir, "unified-avatar-real-photo.png"));

      results.tests.googlePkceAndAvatar = {
        ok:
          ghCleared &&
          gdRes.cls.includes("ok") &&
          gdPushRes.cls.includes("ok") &&
          gState.uploads >= 1 &&
          gState.authSeen &&
          gState.pkceS256 &&
          gState.pkceVerified &&
          gState.tokenExchanged &&
          gState.avatarDownloaded &&
          gdAvatarFile &&
          !gdTokenLeaked &&
          !gdHasStoredPass &&
          gdAvatarInfo.hasImg &&
          gdAvatarInfo.srcPrefix.startsWith("data:image/png;base64,") &&
          gdAvatarInfo.loaded &&
          gdAvatarInfo.name === "Nguyễn Thế Lợi" &&
          gdAvatarInfo.sub === "tester.crb@example.com",
        ghCleared,
        gdAvatarInfo,
        gdAvatarFile,
        gdTokenLeaked,
        gdHasStoredPass,
        gdUploads: gState.uploads,
        gState: {
          authSeen: gState.authSeen,
          pkceS256: gState.pkceS256,
          pkceVerified: gState.pkceVerified,
          tokenExchanged: gState.tokenExchanged,
          avatarDownloaded: gState.avatarDownloaded,
        },
        gdAppMenu,
        gdAvatarMenu,
      };
    } finally {
      await a.browser.close().catch(() => {});
      killProfile("uni-profA");
      await sleep(700);
    }

    // --- Profile B (BLANK): Pull from seeded GitHub Private Gist using passwordless account-derived key ---
    const ghDerivedPass = crypto.createHash("sha256").update("crb-auto-sync-v1|github|octotester").digest("hex");
    const seedPayload = {
      schema_version: 4,
      exported_at: new Date().toISOString(),
      m5: { theme: "dark", shield_enabled: true, shield_blocked_total: 0, shortcuts: [], shield_whitelist: [] },
      containers: {
        schema_version: 4,
        containers: [{ id: "shop1", name: "Shop 1", emoji: "🟢", color: "#10b981", ai_allowed: false }],
        rules: [{ id: "r_gh", pattern: "example.org", action: "open_in", container_id: "shop1", enabled: true }],
        workflows: [],
      },
      bookmarks_bar: [{ type: "url", title: "GitHub Sync Bookmark", url: "https://example.com/gh" }],
      bookmarks_other: [],
      extensions: [{ id: EXT_ID, name: "Google Translate", version: "", enabled: true, pinned: true, store: true }],
    };
    ghState.gists.set("gist_mock_001", {
      id: "gist_mock_001",
      public: false,
      content: encryptCrbsync(seedPayload, ghDerivedPass),
    });

    const b = await launchProfile(profB, 19475);
    try {
      const pB = b.browser.contexts()[0].pages()[0] || await b.browser.contexts()[0].newPage();
      await pB.goto("chrome://crb-sync/", { waitUntil: "domcontentloaded" });
      await sleep(600);
      await pB.click("#btn-choose-github");
      await pB.fill("#gh-token", TEST_GH_TOKEN);
      await pB.click("#btn-gh-connect");
      await waitBox(pB, "sync-status", 20000);
      await sleep(400);

      await pB.click("#btn-pull");
      const pullRes = await waitBox(pB, "sync-status", 60000);
      await sleep(1000);

      const extCountB = Number(await pB.textContent("#st-ext"));
      const bmCountB = Number(await pB.textContent("#st-bm"));
      const ruleCountB = Number(await pB.textContent("#st-rule"));
      const themeB = await pB.evaluate(() => document.documentElement.getAttribute("data-theme"));
      const extDirExists = fs.existsSync(path.join(profB, "Default", "Extensions", EXT_ID));

      results.tests.profileB_githubPullAndWebstore = {
        ok: pullRes.cls.includes("ok") && extCountB === 1 && extDirExists && bmCountB === 1 && ruleCountB === 1 && themeB === "dark" && ghState.pulls >= 1,
        extCountB, extDirExists, bmCountB, ruleCountB, themeB, pulls: ghState.pulls, pullRes,
      };
    } finally {
      await b.browser.close().catch(() => {});
      killProfile("uni-profB");
      await sleep(700);
    }

    // --- Once-per-day auto-sync gate on Profile B ---
    const ghCfgPathB = path.join(profB, "Default", "crb_github_sync.json");
    const cfgB1 = JSON.parse(fs.readFileSync(ghCfgPathB, "utf8"));
    cfgB1.last_auto_sync_date = "2020-01-01"; // older day -> MUST auto-sync on launch
    fs.writeFileSync(ghCfgPathB, JSON.stringify(cfgB1, null, 2), "utf8");
    ghState.pulls = 0;

    const nowD = new Date();
    const todayStr = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, "0")}-${String(nowD.getDate()).padStart(2, "0")}`;

    const bDay1 = await launchProfile(profB, 19473);
    try {
      for (let i = 0; i < 30; i++) {
        if (ghState.pulls >= 1) break;
        await sleep(400);
      }
      await sleep(1200);
    } finally {
      await bDay1.browser.close().catch(() => {});
      killProfile("uni-profB");
      await sleep(700);
    }
    const pullsAfterFirstOpen = ghState.pulls;
    const savedDate = JSON.parse(fs.readFileSync(ghCfgPathB, "utf8")).last_auto_sync_date || "";

    const bDay2 = await launchProfile(profB, 19472);
    try {
      await sleep(6000);
    } finally {
      await bDay2.browser.close().catch(() => {});
      killProfile("uni-profB");
      await sleep(700);
    }
    const pullsAfterSecondOpen = ghState.pulls;

    results.tests.dailyAutoSyncOncePerDay = {
      ok: pullsAfterFirstOpen === 1 && savedDate === todayStr && pullsAfterSecondOpen === 1,
      pullsAfterFirstOpen,
      pullsAfterSecondOpen,
      savedDate,
      todayStr,
    };

    // --- Profile C: Mutually exclusive direct override (Google leftover -> GitHub connect) ---
    fs.writeFileSync(path.join(profC, "Default", "crb_gdrive_sync.json"), JSON.stringify({
      email: "old@example.com",
      display_name: "Old Google User",
      refresh_token_dpapi: "dummy_not_real",
    }), "utf8");
    fs.writeFileSync(path.join(profC, "Default", "crb_gdrive_avatar.img"), "old", "utf8");

    const c = await launchProfile(profC, 19474);
    try {
      const pC = c.browser.contexts()[0].pages()[0] || await c.browser.contexts()[0].newPage();
      await pC.goto("chrome://crb-sync/", { waitUntil: "domcontentloaded" });
      await sleep(500);
      // Direct cross-provider override while Google is still marked connected.
      await pC.evaluate((tok) => {
        chrome.send("crbSyncAction", ["gh_connect", JSON.stringify({ token: tok })]);
      }, TEST_GH_TOKEN);
      await waitBox(pC, "sync-status", 20000);
      await sleep(800);

      const oldGdCfg = fs.existsSync(path.join(profC, "Default", "crb_gdrive_sync.json"))
        ? fs.readFileSync(path.join(profC, "Default", "crb_gdrive_sync.json"), "utf8") : "";
      let oldGdAvGone = false;
      for (let i = 0; i < 20; i++) {
        if (!fs.existsSync(path.join(profC, "Default", "crb_gdrive_avatar.img"))) { oldGdAvGone = true; break; }
        await sleep(250);
      }
      const ghAvPresent = fs.existsSync(path.join(profC, "Default", "crb_github_avatar.img"));
      const activeName = await pC.textContent("#acct-name");
      const activeImgOk = await pC.evaluate(() => {
        const im = document.querySelector("#acct-avatar img");
        return Boolean(im && im.complete && im.naturalWidth > 0);
      });
      const menuAfterOverride = listMenuTextAndShot(c.pid, "^(You|Octo Tester)$", null);
      results.tests.mutuallyExclusiveDirectSwitch = {
        ok: !oldGdCfg.includes("refresh_token_dpapi") && oldGdAvGone && ghAvPresent && activeName === "Octo Tester" && activeImgOk && menuAfterOverride.includes("Octo Tester"),
        oldGdAvGone, ghAvPresent, activeName, activeImgOk,
        gdTokenRemoved: !oldGdCfg.includes("refresh_token_dpapi"),
        menuAfterOverride,
      };
    } finally {
      await c.browser.close().catch(() => {});
      killProfile("uni-profC");
      await sleep(500);
    }
  } catch (e) {
    results.errors.push(String(e && e.stack ? e.stack : e));
  } finally {
    gSrv.close();
    ghSrv.close();
    killProfile("unified-sync-verify");
    try { fs.rmSync(runtimeDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 }); } catch {}
    results.finished_at = new Date().toISOString();
    fs.writeFileSync(reportOut, JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
  }
})();
