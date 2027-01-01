const fs = require("fs");
const path = require("path");
const cp = require("child_process");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
  const out = {
    exe: "",
    label: "cr-baseline-release",
    runs: 3,
    port: 19451,
    idleSec: 30,
    switchSec: 15,
    mode: "local", // local | live
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--exe") out.exe = argv[++i];
    else if (a === "--label") out.label = argv[++i];
    else if (a === "--runs") out.runs = Number(argv[++i]);
    else if (a === "--port") out.port = Number(argv[++i]);
    else if (a === "--idle") out.idleSec = Number(argv[++i]);
    else if (a === "--switch") out.switchSec = Number(argv[++i]);
    else if (a === "--mode") out.mode = argv[++i];
  }
  if (!out.exe) throw new Error("Thiếu tham số --exe <path-to-chrome.exe>");
  if (!fs.existsSync(out.exe)) throw new Error(`Không tìm thấy file: ${out.exe}`);
  return out;
}

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function stats(values) {
  return {
    median: Number(median(values).toFixed(3)),
    min: Number(Math.min(...values).toFixed(3)),
    max: Number(Math.max(...values).toFixed(3)),
    values: values.map((v) => Number(v.toFixed(3))),
  };
}

function measureTree(pid, label, seconds, outFile) {
  return new Promise((resolve, reject) => {
    const p = cp.spawn(
      "python",
      [path.join(__dirname, "measure-tree.py"), String(pid), String(seconds), outFile, label],
      { windowsHide: true }
    );
    let err = "";
    p.stderr.on("data", (d) => (err += d.toString()));
    p.on("exit", (code) => {
      if (code !== 0) return reject(new Error(`measure-tree.py lỗi (${code}): ${err}`));
      const raw = JSON.parse(fs.readFileSync(outFile, "utf8"));
      const avg = Object.fromEntries(
        ["cpuPercent", "privateWSMB", "commitMB", "workingSetMB", "processCount", "ioReadKBps", "ioWriteKBps"].map(
          (k) => [k, raw.samples.reduce((s, r) => s + r[k], 0) / Math.max(raw.samples.length, 1)]
        )
      );
      resolve({ file: outFile, seconds: raw.seconds, samples: raw.samples.length, average: avg });
    });
  });
}

function findRealBrowserPid(port, profileDir, fallbackPid) {
  try {
    const out = cp.execFileSync(
      "pwsh",
      [
        "-NoProfile",
        "-Command",
        `$p = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*--remote-debugging-port=${port}*' -and $_.CommandLine -notlike '*--type=*' } | Select-Object -First 1; if ($p) { "$($p.ProcessId)" }`,
      ],
      { encoding: "utf8", windowsHide: true }
    ).trim();
    const pid = Number(out);
    if (Number.isInteger(pid) && pid > 0) return pid;
  } catch {}
  return fallbackPid;
}

async function runOnce(opts, runIndex, urls) {
  const rootDir = path.resolve(__dirname, "..");
  const profileDir = path.join(rootDir, ".runtime", "bench-profiles", `${opts.label}-run${runIndex}`);
  fs.mkdirSync(profileDir, { recursive: true });
  const viewport = { width: 1280, height: 738 };

  const startMs = Date.now();
  const child = cp.spawn(
    opts.exe,
    [
      `--user-data-dir=${profileDir}`,
      `--remote-debugging-port=${opts.port}`,
      "--remote-debugging-address=127.0.0.1",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-sync",
      "--window-size=1280,900",
      "about:blank",
    ],
    { stdio: "ignore", detached: true }
  );
  child.unref();

  let browser;
  for (let i = 0; i < 40; i++) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${opts.port}`, { timeout: 800 });
      break;
    } catch {}
    await sleep(300);
  }
  if (!browser) throw new Error(`Không kết nối được CDP tại cổng ${opts.port}`);
  const startupMs = Date.now() - startMs;
  const realPid = findRealBrowserPid(opts.port, profileDir, child.pid);

  const ctx = browser.contexts()[0];
  let pages = [];
  try {
    const existing = ctx.pages();
    const first = existing[0] || (await ctx.newPage());
    for (const p of existing) if (p !== first) await p.close().catch(() => {});

    const pageChecks = [];
    for (let i = 0; i < urls.length; i++) {
      const p = i === 0 ? first : await ctx.newPage();
      pages.push(p);
      await p.setViewportSize(viewport);
      const resp = await p.goto(urls[i], { waitUntil: "domcontentloaded", timeout: 25000 }).catch(() => null);
      pageChecks.push({ requested: urls[i], status: resp ? resp.status() : null });
      await sleep(400);
    }
    await pages.at(-1).bringToFront();
    await sleep(6000);

    const beforeMeta = await Promise.all(
      pages.map((p) =>
        p.evaluate(() => ({ url: location.href, title: document.title, w: innerWidth, h: innerHeight }))
      )
    );
    if (beforeMeta.some((m) => m.w !== viewport.width || m.h !== viewport.height)) {
      throw new Error(`Viewport không khớp ${viewport.width}x${viewport.height}: ${JSON.stringify(beforeMeta)}`);
    }

    const evDir = path.join(rootDir, "evidence");
    fs.mkdirSync(evDir, { recursive: true });
    const idle = await measureTree(
      realPid,
      `${opts.label}-r${runIndex}-idle`,
      opts.idleSec,
      path.join(evDir, `${opts.label}-r${runIndex}-idle.json`)
    );

    const switchLatencies = [];
    const switchingTask = measureTree(
      realPid,
      `${opts.label}-r${runIndex}-switching`,
      opts.switchSec,
      path.join(evDir, `${opts.label}-r${runIndex}-switching.json`)
    );
    for (const p of pages) {
      const t0 = performance.now();
      await p.bringToFront();
      switchLatencies.push(performance.now() - t0);
      await sleep(Math.max(500, Math.floor((opts.switchSec * 1000) / pages.length) - 200));
    }
    const switching = await switchingTask;
    const afterViewports = await Promise.all(
      pages.map((p) => p.evaluate(() => ({ w: innerWidth, h: innerHeight })))
    );

    return {
      run: runIndex,
      pid: realPid,
      launcherPid: child.pid,
      startupMs,
      viewportBefore: beforeMeta,
      viewportAfter: afterViewports,
      pageChecks,
      switchLatencyMs: stats(switchLatencies),
      idle,
      switching,
    };
  } finally {
    const target = pages.at(-1) || ctx.pages()[0];
    if (target) {
      const cdp = await ctx.newCDPSession(target).catch(() => null);
      if (cdp) await cdp.send("Browser.close").catch(() => {});
    }
    await sleep(1200);
  }
}

(async () => {
  const opts = parseArgs(process.argv);
  const urls =
    opts.mode === "live"
      ? [
          "https://vi.wikipedia.org/wiki/Vi%E1%BB%87t_Nam",
          "https://github.com/duongbirken2510/Banana-Browser",
          "https://vnexpress.net/",
          "https://www.youtube.com/",
          "https://chat.zalo.me/",
        ]
      : [
          "http://127.0.0.1:19401/",
          "http://127.0.0.1:19401/form-draft.html",
          "http://127.0.0.1:19401/storage-isolation.html",
          "http://127.0.0.1:19402/storage-isolation.html",
          "http://127.0.0.1:19401/popup-opener.html",
        ];

  const runs = [];
  for (let i = 1; i <= opts.runs; i++) {
    console.log(`[${opts.label}] Lượt ${i}/${opts.runs} (${opts.mode})...`);
    runs.push(await runOnce(opts, i, urls));
  }

  const summary = {
    label: opts.label,
    exe: opts.exe,
    mode: opts.mode,
    viewport: { width: 1280, height: 738 },
    completedAt: new Date().toISOString(),
    startupMs: stats(runs.map((r) => r.startupMs)),
    idlePrivateWSMB: stats(runs.map((r) => r.idle.average.privateWSMB)),
    idleCommitMB: stats(runs.map((r) => r.idle.average.commitMB)),
    idleCpuPercent: stats(runs.map((r) => r.idle.average.cpuPercent)),
    idleProcessCount: stats(runs.map((r) => r.idle.average.processCount)),
    switchingCpuPercent: stats(runs.map((r) => r.switching.average.cpuPercent)),
    runs,
  };

  const outPath = path.join(__dirname, "..", "evidence", `${opts.label}-summary.json`);
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), "utf8");
  console.log(`Đã lưu kết quả tại: ${outPath}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
