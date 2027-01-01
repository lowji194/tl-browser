const cp = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const runtimeDir = path.join(root, ".runtime", "gdrive-verify");
const evidenceDir = path.join(root, "evidence");
const reportOut = path.join(evidenceDir, "gdrive-and-menus-tests.json");

const EXT_ID = "aapbdbdomjkkjkaonfhkkikfgjllcleb"; // Google Translate (Chrome Web Store)
const TEST_CLIENT_ID = "test-desktop-client.apps.googleusercontent.com";
const TEST_REFRESH = "1//mock_refresh_secret_987654";
const TEST_ACCESS = "ya29.mock_access_token_123456";
const PASS = "DriveE2EE#2026";
const TEST_EMAIL = "tester.crb@example.com";
const TEST_NAME = "Loi Nguyen";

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
  const state = {
    authSeen: false,
    pkceS256: false,
    driveScope: false,
    pkceVerified: false,
    tokenExchanged: false,
    refreshed: false,
    revoked: false,
    fileId: null,
    fileContent: null,
    uploads: 0,
    downloads: 0,
  };
  let pendingChallenge = null;
  let issuedCode = null;

  const server = http.createServer((req, res) => {
    const u = new URL(req.url, `http://127.0.0.1:${port}`);
    if (u.pathname === "/o/oauth2/v2/auth") {
      state.authSeen = true;
      state.pkceS256 = u.searchParams.get("code_challenge_method") === "S256";
      state.driveScope = (u.searchParams.get("scope") || "").includes("drive.appdata");
      pendingChallenge = u.searchParams.get("code_challenge");
      const redirectUri = u.searchParams.get("redirect_uri");
      const oauthState = u.searchParams.get("state");
      issuedCode = "mock_auth_code_" + crypto.randomBytes(6).toString("hex");
      const cb = new URL(redirectUri);
      cb.searchParams.set("code", issuedCode);
      cb.searchParams.set("state", oauthState);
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
          const verifier = params.get("code_verifier") || "";
          const computed = crypto.createHash("sha256").update(verifier).digest("base64url");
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
        if (grant === "refresh_token") {
          if (params.get("refresh_token") !== TEST_REFRESH) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "invalid_grant" }));
            return;
          }
          state.refreshed = true;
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
      if (req.headers["authorization"] !== `Bearer ${TEST_ACCESS}`) {
        res.writeHead(401);
        res.end();
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ email: TEST_EMAIL, name: TEST_NAME, picture: "" }));
      return;
    }
    if (u.pathname === "/revoke" && req.method === "POST") {
      if (u.searchParams.get("token") === TEST_REFRESH) {
        state.revoked = true;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end("{}");
      return;
    }
    if (u.pathname === "/drive/v3/files" && req.method === "GET") {
      if (req.headers["authorization"] !== `Bearer ${TEST_ACCESS}`) {
        res.writeHead(401);
        res.end();
        return;
      }
      const files = state.fileId ? [{ id: state.fileId, name: "crbrowser-sync.crbsync" }] : [];
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ files }));
      return;
    }
    if (u.pathname === "/upload/drive/v3/files" && req.method === "POST") {
      if (req.headers["authorization"] !== `Bearer ${TEST_ACCESS}`) {
        res.writeHead(401);
        res.end();
        return;
      }
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        const parts = raw.split(/--crb_sync_boundary_\d+/);
        let bundle = null;
        for (const pt of parts) {
          if (pt.includes('"format"') && pt.includes('"crbsync-v1"')) {
            const idx = pt.indexOf("{");
            const last = pt.lastIndexOf("}");
            if (idx >= 0 && last > idx) bundle = pt.slice(idx, last + 1).trim();
          }
        }
        if (!bundle) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "missing_bundle" }));
          return;
        }
        state.fileId = "mock_drive_file_001";
        state.fileContent = bundle;
        state.uploads++;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ id: state.fileId }));
      });
      return;
    }
    if (u.pathname.startsWith("/upload/drive/v3/files/") && req.method === "PATCH") {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        state.fileContent = Buffer.concat(chunks).toString("utf8").trim();
        state.uploads++;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ id: state.fileId }));
      });
      return;
    }
    if (u.pathname.startsWith("/drive/v3/files/") && u.searchParams.get("alt") === "media") {
      if (!state.fileContent) {
        res.writeHead(404);
        res.end();
        return;
      }
      state.downloads++;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(state.fileContent);
      return;
    }
    res.writeHead(404);
    res.end("Not Found");
  });

  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, state })));
}

function psRun(script) {
  const out = cp.execFileSync("pwsh", ["-NoProfile", "-Command", script], {
    encoding: "utf8",
    windowsHide: true,
  });
  const lines = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines[lines.length - 1] || "";
}

function getMainPid(cdpPort) {
  return Number(psRun(`$p = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*--remote-debugging-port=${cdpPort}*' -and $_.CommandLine -notlike '*--type=*' } | Select-Object -First 1; if ($p) { "$($p.ProcessId)" } else { "" }`)) || null;
}

function killProfile(tag) {
  try {
    cp.execFileSync(
      "pwsh",
      ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${tag}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`],
      { windowsHide: true }
    );
  } catch {}
}

function captureWindow(pidMain, outPng) {
  const ps = `
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class CrbGDCap {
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
foreach ($h in [CrbGDCap]::Wins(${pidMain})) {
  $r = New-Object CrbGDCap+RECT
  [CrbGDCap]::GetWindowRect($h, [ref]$r) | Out-Null
  $a = ($r.Right - $r.Left) * ($r.Bottom - $r.Top)
  if ($a -gt $bestArea) { $bestArea = $a; $best = $h }
}
if ($best -ne [IntPtr]::Zero) {
  $r = New-Object CrbGDCap+RECT
  [CrbGDCap]::GetWindowRect($best, [ref]$r) | Out-Null
  $bmp = New-Object System.Drawing.Bitmap(($r.Right - $r.Left), ($r.Bottom - $r.Top))
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $hdc = $g.GetHdc()
  [CrbGDCap]::PrintWindow($best, $hdc, 2) | Out-Null
  $g.ReleaseHdc($hdc)
  $bmp.Save("${outPng.replace(/\\/g, "\\\\")}", [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  "SAVED"
} else { "NO_WINDOW" }
`;
  return psRun(ps);
}

function listMenuTextAndShot(pidMain, namePattern, outPng) {
  const shotBlock = outPng ? `
  Add-Type -AssemblyName System.Drawing
  $best = [IntPtr]::Zero; $bestArea = 0
  foreach ($h in [CrbGDCap]::Wins(${pidMain})) {
    $r = New-Object CrbGDCap+RECT
    [CrbGDCap]::GetWindowRect($h, [ref]$r) | Out-Null
    $a = ($r.Right - $r.Left) * ($r.Bottom - $r.Top)
    if ($a -gt $bestArea) { $bestArea = $a; $best = $h }
  }
  if ($best -ne [IntPtr]::Zero) {
    $r = New-Object CrbGDCap+RECT
    [CrbGDCap]::GetWindowRect($best, [ref]$r) | Out-Null
    $bmp = New-Object System.Drawing.Bitmap(($r.Right - $r.Left), ($r.Bottom - $r.Top))
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $hdc = $g.GetHdc()
    [CrbGDCap]::PrintWindow($best, $hdc, 2) | Out-Null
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
public class CrbGDCap {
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
$root = [System.Windows.Automation.AutomationElement]::RootElement
$pidCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, [int]${pidMain})
$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $pidCond)
$btn = $null
foreach ($w in $wins) {
  $btns = $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)))
  foreach ($el in $btns) {
    if ($el.Current.Name -match "${namePattern}") { $btn = $el; break }
  }
  if ($btn) { break }
}
if (-not $btn) { "BTN_NOT_FOUND"; exit 0 }
try {
  $ep = $btn.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern)
  $ep.Expand()
} catch {
  try {
    $ip = $btn.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
    $ip.Invoke()
  } catch { "INVOKE_FAIL"; exit 0 }
}
Start-Sleep -Milliseconds 700
${shotBlock}
$texts = New-Object System.Collections.Generic.List[string]
$wins2 = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $pidCond)
foreach ($w in $wins2) {
  $all = $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  foreach ($el in $all) {
    $nm = $el.Current.Name
    if ($nm -and ($nm -match "Đồng bộ|Đăng nhập|Trang chủ|Công cụ|Google Drive|Đã đăng nhập|Loi Nguyen|tester\\.crb")) {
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

async function waitStatus(page, id, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const info = await page.evaluate((elId) => {
      const el = document.getElementById(elId);
      const btn = document.getElementById("btn-gd-signin");
      const btn2 = document.getElementById("btn-gd-push");
      const busy = (btn && btn.disabled) || (btn2 && btn2.disabled);
      return { text: el ? el.textContent : "", cls: el ? el.className : "", busy: Boolean(busy) };
    }, id);
    if (!info.busy && info.text && !info.text.includes("Đang ")) return info;
    await sleep(350);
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
  const profA = path.join(runtimeDir, "gd-profA");
  const profB = path.join(runtimeDir, "gd-profB");
  const seedFile = path.join(runtimeDir, "seed.crbsync");
  fs.mkdirSync(path.join(profA, "Default"), { recursive: true });
  fs.mkdirSync(path.join(profB, "Default"), { recursive: true });

  const { server: mockSrv, state: gState } = await startMockGoogle(19477);
  const results = { started_at: new Date().toISOString(), tests: {}, errors: [] };

  try {
    // Seed profile A with a real Chrome Web Store extension + bookmark + rule + dark theme
    const seedPayload = {
      schema_version: 4,
      exported_at: new Date().toISOString(),
      m5: { theme: "dark", shield_enabled: true, shield_blocked_total: 0, shortcuts: [], shield_whitelist: [] },
      containers: {
        schema_version: 4,
        containers: [
          { id: "shop1", name: "Shop 1", emoji: "🟢", color: "#10b981", ai_allowed: false },
          { id: "shop2", name: "Shop 2", emoji: "🔶", color: "#f59e0b", ai_allowed: false },
        ],
        rules: [{ id: "r_gd", pattern: "example.org", action: "open_in", container_id: "shop2", enabled: true }],
        workflows: [],
      },
      bookmarks_bar: [{ type: "url", title: "Drive Sync Bookmark", url: "https://example.com/gdrive" }],
      bookmarks_other: [],
      extensions: [{ id: EXT_ID, name: "Google Translate", version: "", enabled: true, pinned: true, store: true }],
    };
    fs.writeFileSync(seedFile, encryptCrbsync(seedPayload, PASS), "utf8");

    // --- Profile A ---
    const a = await launchProfile(profA, 19476);
    try {
      const ctxA = a.browser.contexts()[0];
      const pNtp = ctxA.pages()[0] || await ctxA.newPage();

      // 1. Default New Tab MUST render embedded crb-home!
      await pNtp.goto("chrome://newtab/", { waitUntil: "domcontentloaded" });
      await sleep(1200);
      const ntpHasSyncPill = await pNtp.locator('a[href="chrome://crb-sync/"]').count();
      const ntpHasSearch = await pNtp.locator("#search-form").count();
      let ntpShot = "NO_WINDOW";
      for (let i = 0; i < 6; i++) {
        ntpShot = captureWindow(a.pid, path.join(evidenceDir, "gdrive-ntp-home.png"));
        if (ntpShot === "SAVED") break;
        await sleep(300);
      }
      results.tests.defaultNewTabIsHome = {
        ok: ntpHasSyncPill === 1 && ntpHasSearch === 1 && ntpShot === "SAVED",
        ntpHasSyncPill,
        ntpHasSearch,
        ntpShot,
      };

      // 2. Check embedded ⋮ menu & Avatar menu BEFORE sign-in
      const appMenuItemsOut = listMenuTextAndShot(a.pid, "^(Chrome|Action required|Customize and control)", path.join(evidenceDir, "gdrive-app-menu.png"));
      const avatarItemsOut = listMenuTextAndShot(a.pid, "^You$", path.join(evidenceDir, "gdrive-avatar-menu.png"));
      results.tests.nativeMenusEmbedded = {
        appMenuItemsOut,
        avatarItemsOut,
        ok:
          appMenuItemsOut.includes("Công cụ & Tùy chỉnh") &&
          appMenuItemsOut.includes("Đăng nhập Google") &&
          avatarItemsOut.includes("Đăng nhập Google") &&
          avatarItemsOut.includes("Mở Trang chủ"),
      };

      // 3. Open chrome://crb-sync/ -> import seed (installs real Web Store ext) -> OAuth PKCE Sign-In -> Push to Drive!
      await pNtp.goto("chrome://crb-sync/", { waitUntil: "domcontentloaded" });
      await sleep(600);
      await pNtp.evaluate(() => {
        document.querySelector("details.adv").open = true;
      });
      await pNtp.fill("#sync-path", seedFile);
      await pNtp.fill("#sync-pass", PASS);
      await pNtp.click("#btn-import");
      await waitStatus(pNtp, "sync-status", 60000);

      await pNtp.fill("#gd-cid", TEST_CLIENT_ID);
      await pNtp.click("#btn-gd-save-cid");
      await waitStatus(pNtp, "gd-status", 15000);

      await pNtp.click("#btn-gd-signin");
      const signInRes = await waitStatus(pNtp, "gd-status", 25000);
      await sleep(600);

      const gdCfgRawA = fs.readFileSync(path.join(profA, "Default", "crb_gdrive_sync.json"), "utf8");
      const tokenLeakedA = gdCfgRawA.includes(TEST_REFRESH) || gdCfgRawA.includes(TEST_ACCESS);
      const badgeSignedIn = await pNtp.textContent("#gd-badge");
      const nameSignedIn = await pNtp.textContent("#gd-name");

      // Push encrypted bundle to Google Drive appDataFolder
      await pNtp.click("#btn-gd-push");
      const pushRes = await waitStatus(pNtp, "gd-status", 25000);
      const driveNoPlaintext =
        Boolean(gState.fileContent) &&
        !gState.fileContent.includes(EXT_ID) &&
        !gState.fileContent.includes("Drive Sync Bookmark") &&
        !gState.fileContent.includes("example.org");

      results.tests.oauthPkceAndDrivePush = {
        ok:
          signInRes.cls.includes("ok") &&
          gState.authSeen &&
          gState.pkceS256 &&
          gState.driveScope &&
          gState.pkceVerified &&
          gState.tokenExchanged &&
          !tokenLeakedA &&
          badgeSignedIn.includes("Đã đăng nhập") &&
          nameSignedIn.includes(TEST_NAME) &&
          pushRes.cls.includes("ok") &&
          gState.uploads >= 1 &&
          driveNoPlaintext,
        gState: {
          authSeen: gState.authSeen,
          pkceS256: gState.pkceS256,
          driveScope: gState.driveScope,
          pkceVerified: gState.pkceVerified,
          tokenExchanged: gState.tokenExchanged,
          uploads: gState.uploads,
        },
        tokenLeakedA,
        driveNoPlaintext,
        badgeSignedIn,
        nameSignedIn,
        pushRes,
      };

      await saveShot(pNtp, path.join(evidenceDir, "gdrive-sync-dark.png"));
      await pNtp.click('button[data-theme="light"]');
      await sleep(350);
      await saveShot(pNtp, path.join(evidenceDir, "gdrive-sync-light.png"));
      await pNtp.click('button[data-theme="dark"]');
      await sleep(250);

      // 4. Verify ⋮ menu and Avatar menu show signed-in status!
      const appMenuItemsIn = listMenuTextAndShot(a.pid, "^(Chrome|Action required|Customize and control)", path.join(evidenceDir, "gdrive-app-menu-signedin.png"));
      const avatarItemsIn = listMenuTextAndShot(a.pid, "^You$", path.join(evidenceDir, "gdrive-avatar-signedin.png"));
      results.tests.appMenuSignedInStatus = {
        ok:
          (appMenuItemsIn.includes("Đã đăng nhập") || appMenuItemsIn.includes("Đồng bộ Google Drive đang bật")) &&
          avatarItemsIn.includes("Đồng bộ Google Drive đang bật"),
        appMenuItemsIn,
        avatarItemsIn,
      };
    } finally {
      await a.browser.close().catch(() => {});
      killProfile("gd-profA");
      await sleep(700);
    }

    // --- Profile B (BLANK) ---
    const b = await launchProfile(profB, 19475);
    try {
      const pB = b.browser.contexts()[0].pages()[0] || await b.browser.contexts()[0].newPage();
      await pB.goto("chrome://crb-sync/", { waitUntil: "domcontentloaded" });
      await sleep(600);
      await pB.evaluate(() => { document.querySelector("details.adv").open = true; });
      await pB.fill("#gd-cid", TEST_CLIENT_ID);
      await pB.fill("#sync-pass", PASS);
      await pB.click("#btn-gd-save-cid");
      await waitStatus(pB, "gd-status", 15000);

      await pB.click("#btn-gd-signin");
      await waitStatus(pB, "gd-status", 25000);
      await sleep(500);

      await pB.click("#btn-gd-pull");
      const pullRes = await waitStatus(pB, "gd-status", 60000);
      await sleep(1000);

      const extCountB = Number(await pB.textContent("#st-ext"));
      const bmCountB = Number(await pB.textContent("#st-bm"));
      const ruleCountB = Number(await pB.textContent("#st-rule"));
      const themeB = await pB.evaluate(() => document.documentElement.getAttribute("data-theme"));
      const extDirExists = fs.existsSync(path.join(profB, "Default", "Extensions", EXT_ID));

      // Sign out -> verify token removed & /revoke hit
      await pB.click("#btn-gd-signout");
      await waitStatus(pB, "gd-status", 15000);
      await sleep(400);
      const gdCfgRawB = fs.readFileSync(path.join(profB, "Default", "crb_gdrive_sync.json"), "utf8");

      results.tests.profileB_drivePullAndSignOut = {
        ok:
          pullRes.cls.includes("ok") &&
          extCountB === 1 &&
          extDirExists &&
          bmCountB === 1 &&
          ruleCountB === 1 &&
          themeB === "dark" &&
          gState.downloads >= 1 &&
          !gdCfgRawB.includes("refresh_token_dpapi") &&
          gState.revoked,
        extCountB,
        extDirExists,
        bmCountB,
        ruleCountB,
        themeB,
        downloads: gState.downloads,
        revoked: gState.revoked,
        pullRes,
      };
    } finally {
      await b.browser.close().catch(() => {});
      killProfile("gd-profB");
      await sleep(700);
    }
  } catch (e) {
    results.errors.push(String(e && e.stack ? e.stack : e));
  } finally {
    mockSrv.close();
    killProfile("gdrive-verify");
    try { fs.rmSync(runtimeDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 }); } catch {}
    results.finished_at = new Date().toISOString();
    fs.writeFileSync(reportOut, JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
  }
})();
