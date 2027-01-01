const cp = require("child_process");
const fs = require("fs");
const http = require("http");
const path = require("path");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const runtimeDir = path.join(root, ".runtime", "m6-verify");
const evidenceDir = path.join(root, "evidence");
const reportOut = path.join(evidenceDir, "m6-tests.json");

function createFixtureServer(port) {
  const srv = http.createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    if (req.url.startsWith("/draft")) {
      res.end(`<!doctype html><html><head><title>Draft Form</title></head><body>
        <h1>Unsaved Draft</h1>
        <textarea id="note" rows="5"></textarea>
        <input id="title" type="text">
      </body></html>`);
      return;
    }
    // Allocate ~20MB unique strings per clean tab so real process teardown delta is crisp.
    res.end(`<!doctype html><html><head><title>Heavy Clean ${req.url}</title></head><body>
      <h1>Clean Idle Page ${req.url}</h1>
      <script>
        window.__buf = [];
        for (let i = 0; i < 4000; i++) window.__buf.push("crb-${req.url}-" + i + "-" + "x".repeat(4000));
      </script>
    </body></html>`);
  });
  return {
    start: () => new Promise((r) => srv.listen(port, "127.0.0.1", r)),
    close: () => new Promise((r) => srv.close(() => r())),
  };
}

function measureTreeMemory(tag) {
  const ps = `
$procs = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like "*${tag}*" }
$ids = @($procs | ForEach-Object { [int]$_.ProcessId })
$wsSum = 0; $privSum = 0
foreach ($id in $ids) {
  $p = Get-Process -Id $id -ErrorAction SilentlyContinue
  if ($p) { $wsSum += $p.WorkingSet64; $privSum += $p.PrivateMemorySize64 }
}
[PSCustomObject]@{ count = $ids.Count; working_set_mb = [math]::Round($wsSum / 1MB, 1); private_commit_mb = [math]::Round($privSum / 1MB, 1) } | ConvertTo-Json -Compress
`;
  const out = cp.execFileSync("pwsh", ["-NoProfile", "-Command", ps], { encoding: "utf8", windowsHide: true }).trim();
  const lines = out.split(/\r?\n/).filter(Boolean);
  return JSON.parse(lines[lines.length - 1]);
}

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

async function runOnce(runIdx, port) {
  const dir = path.join(runtimeDir, `run-${runIdx}`);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const cdpPort = 19510 + runIdx;
  const proc = cp.spawn(
    exePath,
    [
      `--user-data-dir=${dir}`,
      `--remote-debugging-port=${cdpPort}`,
      "--remote-debugging-address=127.0.0.1",
      "--no-first-run",
      "--no-default-browser-check",
      "--window-size=1280,820",
      "about:blank",
    ],
    { stdio: "ignore", detached: true }
  );
  proc.unref();

  let browser;
  try {
    for (let i = 0; i < 40; i++) {
      try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`, { timeout: 1000 }); break; } catch {}
      await sleep(250);
    }
    if (!browser) throw new Error(`CDP failed on run ${runIdx}`);
    const ctx = browser.contexts()[0];

    // 1. Draft tab (dirty form -> MUST BE PROTECTED!)
    const pDraft = await ctx.newPage();
    await pDraft.goto(`http://127.0.0.1:${port}/draft`, { waitUntil: "domcontentloaded" });
    await pDraft.fill("#title", "Ban nhap quan trong");
    await pDraft.fill("#note", "Khong duoc lam mat noi dung nay khi ngu dong tab.");

    // 2. Clean idle heavy tabs in SEPARATE isolated sessions (distinct renderer processes!)
    const pSess = await ctx.newPage();
    await pSess.goto("chrome://crb-sessions/", { waitUntil: "domcontentloaded" });
    await sleep(400);
    const cleanPages = [];
    const sessionIds = ["shop1", "shop2", "work"];
    for (let k = 0; k < 3; k++) {
      await pSess.evaluate((sid) => { chrome.send("crbAction", ["open_tab", JSON.stringify({ id: sid })]); }, sessionIds[k]);
      await sleep(300);
      const p = ctx.pages()[ctx.pages().length - 1];
      await p.goto(`http://127.0.0.1:${port}/clean-${k}`, { waitUntil: "domcontentloaded" });
      cleanPages.push(p);
    }
    await pSess.close();

    // 3. Memory manager UI (active tab)
    const pMem = await ctx.newPage();
    await pMem.goto("chrome://crb-memory/", { waitUntil: "domcontentloaded" });
    await sleep(2500);  // Let startup background utilities settle before measuring baseline.

    const beforeMem = measureTreeMemory(`run-${runIdx}`);
    const beforeState = await pMem.evaluate(() => {
      const rows = Array.from(document.querySelectorAll(".tab-row")).map((r) => r.innerText.replace(/\s+/g, " ").trim());
      return {
        total: document.getElementById("st-total").textContent,
        discarded: document.getElementById("st-discarded").textContent,
        protected: document.getElementById("st-protected").textContent,
        eligible: document.getElementById("st-eligible").textContent,
        rows,
      };
    });

    // Save screenshot on run 0 before discard
    if (runIdx === 0) {
      const cdp = await pMem.context().newCDPSession(pMem);
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(evidenceDir, "m6-memory-before.png"), Buffer.from(data, "base64"));
      await cdp.detach().catch(() => {});
    }

    // Trigger safe discard!
    await pMem.click("#btn-discard-safe");
    await sleep(2500);

    const afterMem = measureTreeMemory(`run-${runIdx}`);
    const afterState = await pMem.evaluate(() => ({
      discarded: Number(document.getElementById("st-discarded").textContent || "0"),
      protected: Number(document.getElementById("st-protected").textContent || "0"),
      eligible: Number(document.getElementById("st-eligible").textContent || "0"),
    }));

    if (runIdx === 0) {
      const cdp = await pMem.context().newCDPSession(pMem);
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(evidenceDir, "m6-memory-after.png"), Buffer.from(data, "base64"));
      await cdp.detach().catch(() => {});
    }

    // Verify dirty form draft is 100% preserved!
    const draftTitle = await pDraft.inputValue("#title");
    const draftNote = await pDraft.inputValue("#note");
    const draftPreserved = draftTitle === "Ban nhap quan trong" && draftNote.includes("Khong duoc lam mat");

    // Measure wake latency when activating a discarded clean tab
    const t0 = Date.now();
    await pMem.evaluate(() => {
      const btns = Array.from(document.querySelectorAll(".tab-row button"));
      const wake = btns.find((b) => b.textContent === "Đánh thức");
      if (wake) wake.click();
    });
    await cleanPages[0].waitForLoadState("domcontentloaded", { timeout: 8000 }).catch(() => {});
    const wakeMs = Date.now() - t0;

    return {
      run: runIdx,
      beforeMem,
      afterMem,
      deltaPrivateCommitMb: Number((afterMem.private_commit_mb - beforeMem.private_commit_mb).toFixed(1)),
      deltaWorkingSetMb: Number((afterMem.working_set_mb - beforeMem.working_set_mb).toFixed(1)),
      discardedCount: afterState.discarded,
      protectedCount: afterState.protected,
      draftDetected: beforeState.rows.some((r) => r.includes("Có bản nháp chưa lưu")),
      draftPreserved,
      wakeMs,
    };
  } finally {
    await browser?.close().catch(() => {});
    try {
      cp.execFileSync("pwsh", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*m6-verify\\run-${runIdx}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { windowsHide: true });
    } catch {}
    await sleep(600);
  }
}

(async () => {
  fs.mkdirSync(evidenceDir, { recursive: true });
  const srv = createFixtureServer(19505);
  await srv.start();
  const runs = [];
  const errors = [];
  try {
    for (let i = 0; i < 3; i++) {
      runs.push(await runOnce(i, 19505));
    }
  } catch (e) {
    errors.push(String(e && e.stack ? e.stack : e));
  } finally {
    await srv.close().catch(() => {});
  }
  const summary = {
    started_at: new Date().toISOString(),
    runs,
    median_before_private_mb: runs.length ? median(runs.map((r) => r.beforeMem.private_commit_mb)) : 0,
    median_after_private_mb: runs.length ? median(runs.map((r) => r.afterMem.private_commit_mb)) : 0,
    median_delta_private_mb: runs.length ? median(runs.map((r) => r.deltaPrivateCommitMb)) : 0,
    median_wake_ms: runs.length ? median(runs.map((r) => r.wakeMs)) : 0,
    all_drafts_protected: runs.length === 3 && runs.every((r) => r.draftDetected && r.draftPreserved),
    all_discarded_clean: runs.length === 3 && runs.every((r) => r.discardedCount === 3),
    errors,
    all_ok:
      errors.length === 0 &&
      runs.length === 3 &&
      runs.every((r) => r.draftDetected && r.draftPreserved && r.discardedCount === 3 && r.deltaPrivateCommitMb < 0),
  };
  fs.writeFileSync(reportOut, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  process.exit(summary.all_ok ? 0 : 1);
})();
