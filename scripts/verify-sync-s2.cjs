const cp = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const runtimeDir = path.join(root, ".runtime", "sync-s2-verify");
const evidenceDir = path.join(root, "evidence");
const reportOut = path.join(evidenceDir, "sync-s2-tests.json");

const EXT_ID = "aapbdbdomjkkjkaonfhkkikfgjllcleb"; // Google Translate (Chrome Web Store)
const PASS = "DongBoMay#2026";
const TOKEN = "tok_s2_local_test_999";
const WRONG_TOKEN = "tok_wrong_000";
const PROXY_USER = "u_sync";
const PROXY_PASS = "p_sync_secret_42";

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

function startMockSyncServer(port) {
  const state = { blob: null, etag: null, rev: 0 };
  const server = http.createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end('{"ok":true}');
      return;
    }
    if (req.url !== "/bundle") {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }
    if (req.headers["authorization"] !== `Bearer ${TOKEN}`) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end('{"error":"unauthorized"}');
      return;
    }
    if (req.method === "GET") {
      if (!state.blob) {
        res.writeHead(404);
        res.end("Empty");
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json", ETag: state.etag });
      res.end(state.blob);
      return;
    }
    if (req.method === "PUT") {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        const ifMatch = req.headers["if-match"];
        if (ifMatch && state.etag && ifMatch !== state.etag) {
          res.writeHead(412, { "Content-Type": "application/json", ETag: state.etag });
          res.end('{"error":"conflict"}');
          return;
        }
        state.rev++;
        state.blob = body;
        state.etag = `"rev-${state.rev}"`;
        res.writeHead(200, { "Content-Type": "application/json", ETag: state.etag });
        res.end(JSON.stringify({ ok: true, etag: state.etag }));
      });
      return;
    }
    res.writeHead(405);
    res.end();
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, state })));
}

function startAuthProxy(port) {
  const stats = { hits: 0, authOk: 0 };
  const server = http.createServer((req, res) => {
    stats.hits++;
    const expected = "Basic " + Buffer.from(`${PROXY_USER}:${PROXY_PASS}`).toString("base64");
    if (req.headers["proxy-authorization"] !== expected) {
      res.writeHead(407, { "Proxy-Authenticate": 'Basic realm="SyncTest"' });
      res.end("Proxy Auth Required");
      return;
    }
    stats.authOk++;
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end("<!doctype html><html><body>SYNC_PROXY_AUTH_OK</body></html>");
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, stats })));
}

function getMainPid(cdpPort) {
  const out = cp.execFileSync(
    "pwsh",
    ["-NoProfile", "-Command", `$p = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*--remote-debugging-port=${cdpPort}*' -and $_.CommandLine -notlike '*--type=*' } | Select-Object -First 1; if ($p) { "$($p.ProcessId)" }`],
    { encoding: "utf8", windowsHide: true }
  ).trim().split(/\r?\n/).pop();
  return Number(out) || null;
}

async function launchProfile(userDataDir, port) {
  const proc = cp.spawn(
    exePath,
    [
      `--user-data-dir=${userDataDir}`,
      `--remote-debugging-port=${port}`,
      "--remote-debugging-address=127.0.0.1",
      "--no-first-run",
      "--no-default-browser-check",
      "--proxy-bypass-list=<-loopback>",
      "--window-size=1200,880",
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

function killProfile(tag) {
  try {
    cp.execFileSync(
      "pwsh",
      ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${tag}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`],
      { windowsHide: true }
    );
  } catch {}
}

async function saveShot(page, outPng) {
  const cdp = await page.context().newCDPSession(page);
  const { data } = await cdp.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  fs.writeFileSync(outPng, Buffer.from(data, "base64"));
  await cdp.detach().catch(() => {});
}

async function waitStatus(page, id, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const info = await page.evaluate((elId) => {
      const el = document.getElementById(elId);
      const btn = document.getElementById("btn-cloud-push");
      return { text: el ? el.textContent : "", cls: el ? el.className : "", busy: btn ? btn.disabled : true };
    }, id);
    if (!info.busy && info.text && !info.text.includes("Đang ")) return info;
    await sleep(350);
  }
  return { text: "TIMEOUT", cls: "status err", busy: true };
}

(async () => {
  fs.rmSync(runtimeDir, { recursive: true, force: true });
  fs.mkdirSync(runtimeDir, { recursive: true });
  const profA = path.join(runtimeDir, "s2-profA");
  const profB = path.join(runtimeDir, "s2-profB");
  const seedFile = path.join(runtimeDir, "seed.crbsync");
  fs.mkdirSync(path.join(profA, "Default"), { recursive: true });
  fs.mkdirSync(path.join(profB, "Default"), { recursive: true });

  const { server: syncSrv, state: syncState } = await startMockSyncServer(19488);
  const { server: proxySrv, stats: proxyStats } = await startAuthProxy(19487);
  const results = { started_at: new Date().toISOString(), tests: {}, errors: [] };

  try {
    // Seed bundle with real Chrome Web Store ext + synthetic HTTP auth proxy password
    const seedPayload = {
      schema_version: 4,
      exported_at: new Date().toISOString(),
      m5: { theme: "dark", shield_enabled: true, shield_blocked_total: 0, shortcuts: [], shield_whitelist: [] },
      containers: {
        schema_version: 4,
        containers: [
          {
            id: "shop1", name: "Shop 1", emoji: "🟢", color: "#10b981", ai_allowed: false,
            proxy_server: "http://127.0.0.1:19487",
            proxy_username: PROXY_USER,
            proxy_password: PROXY_PASS,
            proxy_badge: "HTTP · 127.0.0.1:19487 (Auth)",
          },
          { id: "shop2", name: "Shop 2", emoji: "🔶", color: "#f59e0b", ai_allowed: false },
        ],
        rules: [{ id: "r_s2", pattern: "example.org", action: "open_in", container_id: "shop2", enabled: true }],
        workflows: [],
      },
      bookmarks_bar: [{ type: "url", title: "Cloud Sync Bookmark", url: "https://example.com/s2" }],
      bookmarks_other: [],
      extensions: [{ id: EXT_ID, name: "Google Translate", version: "", enabled: true, pinned: true, store: true }],
    };
    fs.writeFileSync(seedFile, encryptCrbsync(seedPayload, PASS), "utf8");

    // 1. Profile A: import seed (re-wraps proxy password to DPAPI + installs real Web Store ext) -> push to cloud!
    const a = await launchProfile(profA, 19489);
    try {
      const pageA = a.browser.contexts()[0].pages()[0] || await a.browser.contexts()[0].newPage();
      await pageA.goto("chrome://crb-sync/", { waitUntil: "domcontentloaded" });
      await sleep(700);
      await pageA.evaluate(() => { document.querySelector("details.adv").open = true; });
      await pageA.check("#opt-proxy-pass");
      await pageA.fill("#sync-path", seedFile);
      await pageA.fill("#sync-pass", PASS);
      await pageA.click("#btn-import");
      const impA = await waitStatus(pageA, "sync-status", 60000);

      // Verify proxy password was re-wrapped with DPAPI on disk (NOT plaintext!)
      const cRawA = fs.readFileSync(path.join(profA, "Default", "crb_containers.json"), "utf8");
      const cJsonA = JSON.parse(cRawA);
      const shop1A = (cJsonA.containers || []).find((x) => x.id === "shop1") || {};
      results.tests.proxyPasswordDpapiRewrap = {
        ok: impA.cls.includes("ok") && Boolean(shop1A.proxy_password_dpapi) && !cRawA.includes(PROXY_PASS),
        hasDpapi: Boolean(shop1A.proxy_password_dpapi),
        plaintextLeakInProfile: cRawA.includes(PROXY_PASS),
      };

      // Configure remote sync server + token + auto-sync OFF (test DPAPI token storage)
      await pageA.fill("#cloud-url", "http://127.0.0.1:19488");
      await pageA.fill("#cloud-token", TOKEN);
      await pageA.click("#btn-cloud-save");
      await waitStatus(pageA, "cloud-status", 15000);
      const cfgRawA = fs.readFileSync(path.join(profA, "Default", "crb_sync.json"), "utf8");
      const tokenLeaked = cfgRawA.includes(TOKEN);

      // Push encrypted bundle to remote
      await pageA.click("#btn-cloud-push");
      const pushOk = await waitStatus(pageA, "cloud-status", 25000);
      const cloudHasNoPlaintext =
        Boolean(syncState.blob) &&
        !syncState.blob.includes(PROXY_PASS) &&
        !syncState.blob.includes(EXT_ID) &&
        !syncState.blob.includes("Cloud Sync Bookmark") &&
        !syncState.blob.includes("example.org");

      results.tests.cloudPushEncrypted = {
        ok: pushOk.cls.includes("ok") && !tokenLeaked && cloudHasNoPlaintext,
        tokenLeakedInConfig: tokenLeaked,
        cloudHasNoPlaintext,
        rev: syncState.rev,
        status: pushOk,
      };

      // Simulate another device pushing a newer revision -> push WITHOUT force must return 412 conflict!
      syncState.rev++;
      syncState.etag = `"rev-${syncState.rev}"`;
      await pageA.click("#btn-cloud-push");
      const conflictRes = await waitStatus(pageA, "cloud-status", 25000);
      results.tests.cloudConflict412Detected = {
        ok: conflictRes.cls.includes("err") && conflictRes.text.includes("mới hơn"),
        status: conflictRes,
      };

      // Force overwrite -> must succeed!
      await pageA.check("#opt-force-push");
      await pageA.click("#btn-cloud-push");
      const forceRes = await waitStatus(pageA, "cloud-status", 25000);
      results.tests.cloudForcePushOk = {
        ok: forceRes.cls.includes("ok"),
        rev: syncState.rev,
        status: forceRes,
      };

      await saveShot(pageA, path.join(evidenceDir, "sync-s2-dark.png"));
      await pageA.click('button[data-theme="light"]');
      await sleep(350);
      await saveShot(pageA, path.join(evidenceDir, "sync-s2-light.png"));
    } finally {
      await a.browser.close().catch(() => {});
      killProfile("s2-profA");
      await sleep(700);
    }

    // 2. Profile B (BLANK): wrong token rejected, valid pull restores EVERYTHING + authenticates through synced proxy!
    const b = await launchProfile(profB, 19486);
    try {
      const pageB = b.browser.contexts()[0].pages()[0] || await b.browser.contexts()[0].newPage();
      await pageB.goto("chrome://crb-sync/", { waitUntil: "domcontentloaded" });
      await sleep(700);
      await pageB.evaluate(() => { document.querySelector("details.adv").open = true; });

      // 2a. Wrong token -> 401
      await pageB.fill("#cloud-url", "http://127.0.0.1:19488");
      await pageB.fill("#cloud-token", WRONG_TOKEN);
      await pageB.click("#btn-cloud-save");
      await waitStatus(pageB, "cloud-status", 15000);
      await pageB.fill("#sync-pass", PASS);
      await pageB.check("#opt-proxy-pass");
      await pageB.click("#btn-cloud-pull");
      const badTokRes = await waitStatus(pageB, "cloud-status", 15000);
      results.tests.cloudUnauthorized401Rejected = {
        ok: badTokRes.cls.includes("err") && badTokRes.text.includes("Mã truy cập"),
        status: badTokRes,
      };

      // 2b. Correct token -> full Pull & Web Store CRX3 reinstall + proxy DPAPI rewrap
      await pageB.fill("#cloud-token", TOKEN);
      await pageB.click("#btn-cloud-save");
      await waitStatus(pageB, "cloud-status", 15000);
      await pageB.click("#btn-cloud-pull");
      const pullOk = await waitStatus(pageB, "cloud-status", 60000);
      await sleep(1000);

      const extCountB = Number(await pageB.textContent("#st-ext"));
      const bmCountB = Number(await pageB.textContent("#st-bm"));
      const ruleCountB = Number(await pageB.textContent("#st-rule"));
      const themeB = await pageB.evaluate(() => document.documentElement.getAttribute("data-theme"));
      const extDirExists = fs.existsSync(path.join(profB, "Default", "Extensions", EXT_ID));
      const cRawB = fs.readFileSync(path.join(profB, "Default", "crb_containers.json"), "utf8");
      const shop1B = (JSON.parse(cRawB).containers || []).find((x) => x.id === "shop1") || {};

      // Test that the synced DPAPI-rewrapped proxy actually works live in Profile B!
      const ctxB = b.browser.contexts()[0];
      const beforePages = new Set(ctxB.pages());
      await pageB.goto("chrome://crb-sessions/", { waitUntil: "domcontentloaded" });
      await sleep(600);
      await pageB.evaluate(() => {
        chrome.send("crbAction", ["open_tab", JSON.stringify({ id: "shop1" })]);
      });
      await sleep(1000);
      const shop1Tab = ctxB.pages().find((p) => !beforePages.has(p)) || ctxB.pages()[ctxB.pages().length - 1];
      if (shop1Tab) {
        await shop1Tab.goto("http://127.0.0.1:19999/sync-proxy-test", { waitUntil: "domcontentloaded", timeout: 10000 }).catch(() => {});
        await sleep(800);
      }

      results.tests.cloudPullFullRestoreAndLiveProxy = {
        ok:
          pullOk.cls.includes("ok") &&
          extCountB === 1 &&
          extDirExists &&
          bmCountB === 1 &&
          ruleCountB === 1 &&
          themeB === "dark" &&
          Boolean(shop1B.proxy_password_dpapi) &&
          !cRawB.includes(PROXY_PASS) &&
          proxyStats.authOk >= 1,
        extCountB,
        extDirExists,
        bmCountB,
        ruleCountB,
        themeB,
        proxyHasDpapiB: Boolean(shop1B.proxy_password_dpapi),
        proxyPlaintextLeakB: cRawB.includes(PROXY_PASS),
        proxyStats,
        status: pullOk,
      };
    } finally {
      await b.browser.close().catch(() => {});
      killProfile("s2-profB");
      await sleep(700);
    }
  } catch (e) {
    results.errors.push(String(e && e.stack ? e.stack : e));
  } finally {
    syncSrv.close();
    proxySrv.close();
    killProfile("sync-s2-verify");
    try { fs.rmSync(runtimeDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 }); } catch {}
    results.finished_at = new Date().toISOString();
    fs.writeFileSync(reportOut, JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
  }
})();
