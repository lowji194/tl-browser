const cp = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const runtimeDir = path.join(root, ".runtime", "sync-verify");
const evidenceDir = path.join(root, "evidence");
const reportOut = path.join(evidenceDir, "sync-s1-tests.json");

const EXT_ID = "aapbdbdomjkkjkaonfhkkikfgjllcleb"; // Google Translate (official Chrome Web Store)
const PASS = "MatKhauDongBo#2026";
const WRONG_PASS = "SaiMatKhau#9999";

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
      "--window-size=1180,800",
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
  if (!browser || !pid) throw new Error(`Không khởi động được Chromium ở cổng ${port}`);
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
  const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(outPng, Buffer.from(data, "base64"));
  await cdp.detach().catch(() => {});
}

async function waitForStatus(page, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const info = await page.evaluate(() => {
      const el = document.getElementById("sync-status");
      const btn = document.getElementById("btn-import");
      return {
        text: el ? el.textContent : "",
        cls: el ? el.className : "",
        busy: btn ? btn.disabled : true,
      };
    });
    if (!info.busy && info.text && !info.text.includes("Đang ")) return info;
    await sleep(400);
  }
  return { text: "TIMEOUT", cls: "status err", busy: true };
}

(async () => {
  fs.rmSync(runtimeDir, { recursive: true, force: true });
  fs.mkdirSync(runtimeDir, { recursive: true });
  const profA = path.join(runtimeDir, "sync-profA");
  const profB = path.join(runtimeDir, "sync-profB");
  const seedFile = path.join(runtimeDir, "seed.crbsync");
  const exportedFile = path.join(runtimeDir, "exported.crbsync");
  fs.mkdirSync(path.join(profA, "Default"), { recursive: true });
  fs.mkdirSync(path.join(profB, "Default"), { recursive: true });

  const results = { started_at: new Date().toISOString(), tests: {}, errors: [] };

  try {
    // Prepare seed bundle containing a REAL Chrome Web Store extension + bookmark + rule + dark theme
    const seedPayload = {
      schema_version: 4,
      exported_at: new Date().toISOString(),
      m5: {
        theme: "dark",
        shield_enabled: true,
        shield_blocked_total: 0,
        shortcuts: [{ id: "sc_sync", title: "VnExpressSyncTest", url: "https://vnexpress.net/", icon: "📰" }],
        shield_whitelist: ["example.com"],
      },
      containers: {
        schema_version: 4,
        containers: [
          { id: "shop1", name: "Shop 1", emoji: "🟢", color: "#10b981", ai_allowed: false },
          { id: "shop2", name: "Shop 2", emoji: "🔶", color: "#f59e0b", ai_allowed: false },
        ],
        rules: [
          { id: "r_sync", pattern: "example.org", action: "open_in", container_id: "shop2", enabled: true },
        ],
        workflows: [],
      },
      bookmarks_bar: [
        { type: "url", title: "CRB Sync Bookmark", url: "https://example.com/sync-check" },
      ],
      bookmarks_other: [],
      extensions: [
        { id: EXT_ID, name: "Google Translate", version: "", enabled: true, pinned: true, store: true },
      ],
    };
    fs.writeFileSync(seedFile, encryptCrbsync(seedPayload, PASS), "utf8");

    // 1. Launch Profile A -> import seed bundle (verifies real CRX3 download & install!)
    const a = await launchProfile(profA, 19493);
    try {
      const pageA = a.browser.contexts()[0].pages()[0] || await a.browser.contexts()[0].newPage();
      await pageA.goto("chrome://crb-sync/", { waitUntil: "domcontentloaded" });
      await sleep(800);
      await pageA.fill("#sync-path", seedFile);
      await pageA.fill("#sync-pass", PASS);
      await pageA.click("#btn-import");
      const importA = await waitForStatus(pageA, 60000);
      await sleep(1200);
      const extCountA = await pageA.textContent("#st-ext");
      const extTextA = await pageA.textContent("#ext-list");
      await saveShot(pageA, path.join(evidenceDir, "sync-dark.png"));

      // Switch to Light mode for light screenshot too
      await pageA.click('button[data-theme="light"]');
      await sleep(400);
      await saveShot(pageA, path.join(evidenceDir, "sync-light.png"));
      await pageA.click('button[data-theme="dark"]');
      await sleep(300);

      results.tests.profileA_installFromWebstore = {
        ok: Number(extCountA) >= 1 && importA.cls.includes("ok") && extTextA.includes(EXT_ID),
        status: importA,
        extCount: Number(extCountA),
        extListContainsId: extTextA.includes(EXT_ID),
      };

      // 2. Export from Profile A via UI -> verify ciphertext has NO plaintext leaks!
      await pageA.fill("#sync-path", exportedFile);
      await pageA.fill("#sync-pass", PASS);
      await pageA.click("#btn-export");
      const exportA = await waitForStatus(pageA, 20000);
      const rawExport = fs.existsSync(exportedFile) ? fs.readFileSync(exportedFile, "utf8") : "";
      const hasPlaintextLeak =
        rawExport.includes(EXT_ID) ||
        rawExport.includes("VnExpressSyncTest") ||
        rawExport.includes("CRB Sync Bookmark") ||
        rawExport.includes("example.org");
      results.tests.exportEncryptedBundle = {
        ok: exportA.cls.includes("ok") && rawExport.includes("crbsync-v1") && !hasPlaintextLeak,
        status: exportA,
        sizeBytes: rawExport.length,
        hasPlaintextLeak,
      };
    } finally {
      await a.browser.close().catch(() => {});
      killProfile("sync-profA");
      await sleep(800);
    }

    // 3. Launch BLANK Profile B -> test WRONG passphrase rejection + REAL full import!
    const b = await launchProfile(profB, 19492);
    try {
      const pageB = b.browser.contexts()[0].pages()[0] || await b.browser.contexts()[0].newPage();
      await pageB.goto("chrome://crb-sync/", { waitUntil: "domcontentloaded" });
      await sleep(800);

      // 3a. Wrong passphrase must FAIL
      await pageB.fill("#sync-path", exportedFile);
      await pageB.fill("#sync-pass", WRONG_PASS);
      await pageB.click("#btn-import");
      const wrongRes = await waitForStatus(pageB, 20000);
      results.tests.wrongPassphraseRejected = {
        ok: wrongRes.cls.includes("err") && Number(await pageB.textContent("#st-ext")) === 0,
        status: wrongRes,
      };

      // 3b. Correct passphrase -> must restore theme, bookmarks, rule, AND reinstall Google Translate from Chrome Web Store!
      await pageB.fill("#sync-pass", PASS);
      await pageB.click("#btn-import");
      const okRes = await waitForStatus(pageB, 60000);
      await sleep(1200);
      const extCountB = Number(await pageB.textContent("#st-ext"));
      const bmCountB = Number(await pageB.textContent("#st-bm"));
      const ruleCountB = Number(await pageB.textContent("#st-rule"));
      const sesCountB = Number(await pageB.textContent("#st-ses"));
      const themeB = await pageB.evaluate(() => document.documentElement.getAttribute("data-theme"));
      const extTextB = await pageB.textContent("#ext-list");
      const extDirExists = fs.existsSync(path.join(profB, "Default", "Extensions", EXT_ID));

      results.tests.profileB_fullRestoreWithWebstoreExt = {
        ok:
          okRes.cls.includes("ok") &&
          extCountB >= 1 &&
          extDirExists &&
          bmCountB >= 1 &&
          ruleCountB >= 1 &&
          sesCountB >= 2 &&
          themeB === "dark" &&
          extTextB.includes(EXT_ID),
        status: okRes,
        extCountB,
        extDirExists,
        bmCountB,
        ruleCountB,
        sesCountB,
        themeB,
      };
    } finally {
      await b.browser.close().catch(() => {});
      killProfile("sync-profB");
      await sleep(800);
    }
  } catch (e) {
    results.errors.push(String(e && e.stack ? e.stack : e));
  } finally {
    killProfile("sync-verify");
    try { fs.rmSync(runtimeDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 }); } catch {}
    results.finished_at = new Date().toISOString();
    fs.writeFileSync(reportOut, JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
  }
})();
