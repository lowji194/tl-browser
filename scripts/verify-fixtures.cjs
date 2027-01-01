const cp = require("child_process");
const fs = require("fs");
const path = require("path");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const rootDir = path.resolve(__dirname, "..");
  const serverScript = path.join(rootDir, "tests", "fixtures", "server.mjs");
  const server = cp.spawn("node", [serverScript], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });

  let ready = false;
  let logs = "";
  server.stdout.on("data", (d) => {
    logs += d.toString();
    if (logs.includes("FIXTURE_READY")) ready = true;
  });
  server.stderr.on("data", (d) => (logs += d.toString()));

  for (let i = 0; i < 30 && !ready; i++) await sleep(200);
  if (!ready) {
    server.kill();
    throw new Error(`Fixture server không khởi động được:\n${logs}`);
  }

  let browser;
  let usedExecutable = "playwright-default";
  const checks = [];
  try {
    const res1 = await fetch("http://127.0.0.1:19401/health");
    const res2 = await fetch("http://127.0.0.1:19402/health");
    const dl = await fetch("http://127.0.0.1:19401/download-test.txt");
    checks.push({ name: "origin_a_health", ok: res1.status === 200, status: res1.status });
    checks.push({ name: "origin_b_health", ok: res2.status === 200, status: res2.status });
    checks.push({
      name: "download_endpoint",
      ok: dl.status === 200 && (dl.headers.get("content-disposition") || "").includes("attachment"),
      status: dl.status,
      disposition: dl.headers.get("content-disposition"),
    });

    const exeArgIdx = process.argv.indexOf("--exe");
    const customExe = exeArgIdx >= 0 ? process.argv[exeArgIdx + 1] : null;
    const sysChrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
    const launchOpts = { headless: true };
    if (customExe && fs.existsSync(customExe)) {
      launchOpts.executablePath = customExe;
    } else if (fs.existsSync(sysChrome)) {
      launchOpts.executablePath = sysChrome;
    }
    usedExecutable = launchOpts.executablePath || "playwright-default";
    browser = await chromium.launch(launchOpts);
    const ctx1 = await browser.newContext();
    const ctx2 = await browser.newContext();
    const p1 = await ctx1.newPage();
    const p2 = await ctx2.newPage();

    // Test form draft page
    await p1.goto("http://127.0.0.1:19401/form-draft.html", { waitUntil: "domcontentloaded" });
    await p1.fill("#draft-note", "Bản nháp kiểm thử M1-M6");
    await p1.fill("#draft-title", "Tiêu đề thử");
    const draftValue = await p1.inputValue("#draft-note");
    checks.push({ name: "form_draft_dom", ok: draftValue === "Bản nháp kiểm thử M1-M6" });

    // Test storage isolation across two browser contexts on same origin
    await p1.goto("http://127.0.0.1:19401/storage-isolation.html", { waitUntil: "domcontentloaded" });
    await p1.fill("#profile-label", "profile-alpha");
    await p1.click("#btn-write");
    await sleep(300);
    const s1 = JSON.parse(await p1.textContent("#state-output"));

    await p2.goto("http://127.0.0.1:19401/storage-isolation.html", { waitUntil: "domcontentloaded" });
    await p2.click("#btn-read");
    await sleep(300);
    const s2 = JSON.parse(await p2.textContent("#state-output"));
    checks.push({
      name: "storage_isolation_fixture_and_contexts",
      ok:
        s1.localStorage === "profile-alpha" &&
        s1.indexedDB === "profile-alpha" &&
        s2.localStorage === null &&
        s2.indexedDB === null &&
        s2.cookie === "",
      ctx1: s1,
      ctx2: s2,
    });

    // Test popup/opener flow
    await p1.goto("http://127.0.0.1:19401/popup-opener.html", { waitUntil: "domcontentloaded" });
    const [popup] = await Promise.all([ctx1.waitForEvent("page"), p1.click("#btn-open-popup")]);
    await popup.waitForLoadState("domcontentloaded");
    await popup.click("#btn-send-token");
    await sleep(250);
    const msg = await p1.textContent("#popup-result");
    checks.push({ name: "popup_opener_postmessage", ok: (msg || "").includes("popup-ok:19402"), message: msg });

    await ctx1.close();
    await ctx2.close();
  } finally {
    if (browser) await browser.close();
    server.kill();
  }

  const extManifest = JSON.parse(
    fs.readFileSync(path.join(rootDir, "tests", "fixtures", "extension-fixture", "manifest.json"), "utf8")
  );
  checks.push({
    name: "extension_fixture_manifest_v3",
    ok: extManifest.manifest_version === 3 && Boolean(extManifest.background?.service_worker),
    version: extManifest.version,
  });

  const allOk = checks.every((c) => c.ok);
  const report = {
    checked_at: new Date().toISOString(),
    executable: usedExecutable,
    scope: usedExecutable.includes("D:\\cr\\src")
      ? "CRBrowser Chromium 159.0.8154.113 Release binary headless isolated check"
      : "Isolated headless fixture self-check (NOT CRBrowser Chromium binary acceptance)",
    all_ok: allOk,
    checks,
  };
  const outPath = path.join(rootDir, "evidence", "m1-fixtures-check.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), "utf8");
  console.log(JSON.stringify({ all_ok: allOk, outPath, failed: checks.filter((c) => !c.ok) }, null, 2));
  process.exit(allOk ? 0 : 1);
})();
