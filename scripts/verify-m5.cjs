const cp = require("child_process");
const fs = require("fs");
const path = require("path");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const runtimeDir = path.join(root, ".runtime", "m5-verify");
const evidenceDir = path.join(root, "evidence");
const reportOut = path.join(evidenceDir, "m5-tests.json");

function getMainPid(cdpPort) {
  const out = cp.execFileSync(
    "pwsh",
    ["-NoProfile", "-Command", `$p = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*--remote-debugging-port=${cdpPort}*' -and $_.CommandLine -notlike '*--type=*' } | Select-Object -First 1; if ($p) { "$($p.ProcessId)" }`],
    { encoding: "utf8", windowsHide: true }
  ).trim();
  return Number(out) || null;
}

async function saveShot(page, outPng) {
  try {
    const cdp = await page.context().newCDPSession(page);
    const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(outPng, Buffer.from(data, "base64"));
    await cdp.detach().catch(() => {});
    return "SAVED";
  } catch (e) {
    return "ERR:" + e.message;
  }
}

(async () => {
  fs.rmSync(runtimeDir, { recursive: true, force: true });
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.mkdirSync(evidenceDir, { recursive: true });
  const userDataDir = path.join(runtimeDir, "profile");
  fs.mkdirSync(userDataDir, { recursive: true });
  const results = { started_at: new Date().toISOString(), tests: {}, errors: [] };
  let browser, pid;

  try {
    const proc = cp.spawn(
      exePath,
      [
        `--user-data-dir=${userDataDir}`,
        "--remote-debugging-port=19497",
        "--remote-debugging-address=127.0.0.1",
        "--no-first-run",
        "--no-default-browser-check",
        "--window-size=1280,820",
        "about:blank",
      ],
      { stdio: "ignore", detached: true }
    );
    proc.unref();

    for (let i = 0; i < 40; i++) { pid = getMainPid(19497); if (pid) break; await sleep(250); }
    for (let i = 0; i < 40; i++) {
      try { browser = await chromium.connectOverCDP("http://127.0.0.1:19497", { timeout: 1000 }); break; } catch {}
      await sleep(250);
    }
    if (!browser || !pid) throw new Error("Không khởi động được Chromium.");
    const ctx = browser.contexts()[0];

    // 1. Home page Light & Dark modes + shortcut add
    const pHome = await ctx.newPage();
    await pHome.goto("chrome://crb-home/", { waitUntil: "domcontentloaded" });
    await sleep(1000);
    await pHome.click('button[data-theme="light"]');
    await sleep(400);
    const lightAttr = await pHome.evaluate(() => document.documentElement.getAttribute("data-theme"));
    const capLight = await saveShot(pHome, path.join(evidenceDir, "m5-home-light.png"));

    await pHome.click('button[data-theme="dark"]');
    await sleep(400);
    const darkAttr = await pHome.evaluate(() => document.documentElement.getAttribute("data-theme"));
    const capDark = await saveShot(pHome, path.join(evidenceDir, "m5-home-dark.png"));

    await pHome.evaluate(() => {
      chrome.send("crbHomeAction", ["add_shortcut", JSON.stringify({ title: "VnExpress", url: "vnexpress.net", icon: "📰" })]);
    });
    await sleep(400);
    const tileCount = await pHome.locator(".tile").count();
    results.tests.homeLightDarkAndShortcuts = {
      ok: lightAttr === "light" && darkAttr === "dark" && tileCount >= 8,
      lightAttr,
      darkAttr,
      tileCount,
      capLight,
      capDark,
    };

    // 2. Shield page: toggle + whitelist + REAL adblock counter test
    const pShield = await ctx.newPage();
    await pShield.goto("chrome://crb-shield/", { waitUntil: "domcontentloaded" });
    await sleep(500);
    await pShield.evaluate(() => {
      chrome.send("crbShieldAction", ["whitelist", JSON.stringify({ host: "example.com", allow: true })]);
    });
    await sleep(400);
    await saveShot(pShield, path.join(evidenceDir, "m5-shield.png"));

    // Trigger a real blocked ad request from a normal page
    const pAd = await ctx.newPage();
    await pAd.goto("https://example.org/", { waitUntil: "domcontentloaded", timeout: 10000 }).catch(() => {});
    const fetchResult = await pAd.evaluate(async () => {
      try {
        await fetch("https://doubleclick.net/pixel-test.js");
        return "ALLOWED";
      } catch (e) {
        return "BLOCKED:" + e.message;
      }
    }).catch((e) => "ERR:" + e.message);

    await pShield.reload({ waitUntil: "domcontentloaded" });
    await sleep(500);
    const blockedCount = Number((await pShield.textContent("#blocked-count")) || "0");
    results.tests.shieldWhitelistAndAdblock = {
      ok: blockedCount > 0 && fetchResult.startsWith("BLOCKED"),
      blockedCount,
      fetchResult,
    };

    // 3. Per-session Cookies manager: write into shop1, verify NOT in shop2!
    const pCk = await ctx.newPage();
    await pCk.goto("chrome://crb-cookies/", { waitUntil: "domcontentloaded" });
    await sleep(600);
    await pCk.evaluate(() => {
      chrome.send("crbCookiesAction", ["set_header", JSON.stringify({ session_id: "shop1", domain: "shop-test.local", header: "m5_sid=only-shop1" })]);
    });
    await sleep(1000);
    const shop1Text = await pCk.textContent("#site-list");
    await saveShot(pCk, path.join(evidenceDir, "m5-cookies.png"));
    console.log("DEBUG CK:", JSON.stringify({ shop1Text }));

    await pCk.evaluate(() => {
      chrome.send("crbCookiesAction", ["list", JSON.stringify({ session_id: "shop2" })]);
    });
    await sleep(500);
    const shop2Text = await pCk.textContent("#site-list");
    results.tests.cookieManagerPerSessionIsolation = {
      ok: (shop1Text || "").includes("only-shop1") && !(shop2Text || "").includes("only-shop1"),
      foundInShop1: (shop1Text || "").includes("only-shop1"),
      leakedToShop2: (shop2Text || "").includes("only-shop1"),
    };
  } catch (e) {
    results.errors.push(String(e && e.stack ? e.stack : e));
  } finally {
    await browser?.close().catch(() => {});
    try {
      cp.execFileSync("pwsh", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*m5-verify*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { windowsHide: true });
    } catch {}
    results.finished_at = new Date().toISOString();
    results.all_ok =
      results.errors.length === 0 &&
      Object.values(results.tests).every((t) => t && t.ok === true);
    fs.writeFileSync(reportOut, JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
    process.exit(results.all_ok ? 0 : 1);
  }
})();
