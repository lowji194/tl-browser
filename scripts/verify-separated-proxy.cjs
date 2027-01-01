const cp = require("child_process");
const fs = require("fs");
const path = require("path");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const runtimeDir = path.join(root, ".runtime", "m3-proxy-sep");
const evidenceDir = path.join(root, "evidence");
const reportOut = path.join(evidenceDir, "m3-proxy-sep-tests.json");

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

(async () => {
  fs.rmSync(runtimeDir, { recursive: true, force: true });
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.mkdirSync(evidenceDir, { recursive: true });

  const cdpPort = 19476;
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

    // 1. Session Manager has EXACTLY 4 tabs (NO Proxy tab, NO Sao lưu)
    const pSess = await ctx.newPage();
    await pSess.goto("chrome://crb-sessions/", { waitUntil: "domcontentloaded" });
    await sleep(500);
    const sessTabs = await pSess.evaluate(() =>
      Array.from(document.querySelectorAll(".tab-btn")).map((b) => b.innerText.trim())
    );
    results.tests.sessionManagerFourTabs = {
      ok:
        sessTabs.length === 4 &&
        sessTabs[0] === "Phiên" &&
        sessTabs[1] === "Kịch bản" &&
        sessTabs[2] === "Quy tắc" &&
        sessTabs[3] === "Cài đặt",
      tabs: sessTabs,
    };

    // 2. Dedicated Proxy Manager has EXACTLY 3 tabs ("Chính", "Ngoại lệ", "Phiên")
    const pProxy = await ctx.newPage();
    await pProxy.goto("chrome://crb-proxy/", { waitUntil: "domcontentloaded" });
    await sleep(500);
    const proxyTabs = await pProxy.evaluate(() =>
      Array.from(document.querySelectorAll(".tab-btn")).map((b) => b.innerText.trim())
    );
    results.tests.proxyManagerThreeTabs = {
      ok:
        proxyTabs.length === 3 &&
        proxyTabs[0] === "Chính" &&
        proxyTabs[1] === "Ngoại lệ" &&
        proxyTabs[2] === "Phiên",
      tabs: proxyTabs,
    };

    // 3. Configure main profile proxy policy + exceptions + child session proxy from chrome://crb-proxy/
    await pProxy.evaluate(() => {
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
        JSON.stringify({ id: "shop2", proxy: "socks5://u:SuperSecretPass@127.0.0.1:19498" }),
      ]);
    });
    await sleep(500);
    const storeFile = path.join(userDataDir, "Default", "crb_containers.json");
    const storeRaw = fs.existsSync(storeFile) ? fs.readFileSync(storeFile, "utf8") : "";
    const storeJson = storeRaw ? JSON.parse(storeRaw) : {};
    results.tests.proxyPolicyAndSessionProxySaved = {
      ok:
        storeJson.proxy_policy?.mode === "auto_switch" &&
        (storeJson.proxy_policy?.direct_exceptions || []).includes("vnexpress.net") &&
        (storeJson.proxy_policy?.proxy_exceptions || []).includes("chatgpt.com") &&
        !storeRaw.includes("SuperSecretPass") &&
        (storeJson.containers || []).some((c) => c.id === "shop2" && c.proxy_server === "socks5://127.0.0.1:19498"),
      mode: storeJson.proxy_policy?.mode || null,
      plaintextLeaked: storeRaw.includes("SuperSecretPass"),
    };
  } catch (e) {
    results.errors.push(String(e && e.stack ? e.stack : e));
  } finally {
    if (browser) await browser.close().catch(() => {});
    closePid(mainPid);
    await sleep(400);
    try { child.kill(); } catch {}
    results.finished_at = new Date().toISOString();
    results.all_ok =
      results.errors.length === 0 &&
      Object.values(results.tests).every((t) => t && t.ok === true);
    fs.writeFileSync(reportOut, JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
    process.exit(results.all_ok ? 0 : 1);
  }
})();
