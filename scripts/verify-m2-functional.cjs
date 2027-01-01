const cp = require("child_process");
const fs = require("fs");
const http = require("http");
const net = require("net");
const path = require("path");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const runtimeBase = path.join(root, ".runtime", "m2-functional");
const evidenceOut = path.join(root, "evidence", "m2-functional-tests.json");

function createCountingProxy(port) {
  const hits = [];
  const server = http.createServer((req, res) => {
    hits.push({ method: req.method, url: req.url, at: new Date().toISOString() });
    let targetUrl;
    try {
      targetUrl = new URL(req.url);
    } catch {
      res.writeHead(400);
      res.end("bad proxy url");
      return;
    }
    const upstream = http.request(
      {
        hostname: targetUrl.hostname,
        port: targetUrl.port || 80,
        path: targetUrl.pathname + targetUrl.search,
        method: req.method,
        headers: req.headers,
      },
      (upRes) => {
        res.writeHead(upRes.statusCode || 502, upRes.headers);
        upRes.pipe(res);
      }
    );
    upstream.on("error", (err) => {
      res.writeHead(502);
      res.end(String(err.message));
    });
    req.pipe(upstream);
  });
  server.on("connect", (req, clientSocket, head) => {
    hits.push({ method: "CONNECT", url: req.url, at: new Date().toISOString() });
    const [host, p] = req.url.split(":");
    const srvSocket = net.connect(Number(p) || 443, host, () => {
      clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head && head.length) srvSocket.write(head);
      srvSocket.pipe(clientSocket);
      clientSocket.pipe(srvSocket);
    });
    srvSocket.on("error", () => clientSocket.end());
  });
  return {
    server,
    hits,
    start: () => new Promise((r) => server.listen(port, "127.0.0.1", r)),
    close: () =>
      new Promise((r) => {
        if (typeof server.closeAllConnections === "function") server.closeAllConnections();
        if (!server.listening) return r();
        const t = setTimeout(r, 1500);
        server.close(() => { clearTimeout(t); r(); });
      }),
  };
}

function waitForPidExit(pid, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const out = cp.execFileSync(
        "pwsh",
        ["-NoProfile", "-Command", `if (Get-Process -Id ${pid} -ErrorAction SilentlyContinue) { 'ALIVE' } else { 'GONE' }`],
        { encoding: "utf8", windowsHide: true }
      ).trim();
      if (out === "GONE") return true;
    } catch { return true; }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
  }
  return false;
}

function getRealHostPid(cdpPort) {
  try {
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
  } catch { return null; }
}

function closeHostByState(stateFile) {
  if (!fs.existsSync(stateFile)) return;
  try {
    const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    const hwnd = state.host_hwnd;
    if (!hwnd) return;
    cp.execFileSync(
      "pwsh",
      [
        "-NoProfile",
        "-Command",
        `Add-Type -Namespace Crb -Name W -MemberDefinition '[DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);'; [Crb.W]::PostMessageW([IntPtr][long]${hwnd}, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null`,
      ],
      { windowsHide: true }
    );
  } catch {}
}

async function waitForHostReady(stateFile, port) {
  for (let i = 0; i < 60; i++) {
    await sleep(400);
    if (fs.existsSync(stateFile)) {
      try {
        const s = JSON.parse(fs.readFileSync(stateFile, "utf8"));
        if (s.profiles.filter((p) => p.ready).length === 3) {
          const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 1000 });
          return { state: s, browser };
        }
      } catch {}
    }
  }
  throw new Error("Host hoặc CDP không sẵn sàng đúng hạn.");
}

async function getProfilePages(browser) {
  const pages = [];
  for (let attempt = 0; attempt < 25; attempt++) {
    pages.length = 0;
    for (const ctx of browser.contexts()) {
      for (const p of ctx.pages()) {
        if (p.url().includes("127.0.0.1:19401")) pages.push(p);
      }
    }
    if (pages.length >= 3) break;
    await sleep(300);
  }
  return pages;
}

(async () => {
  fs.rmSync(runtimeBase, { recursive: true, force: true });
  fs.mkdirSync(runtimeBase, { recursive: true });

  const fixtureSrv = cp.spawn("node", [path.join(root, "tests", "fixtures", "server.mjs")], {
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  let srvReady = false;
  fixtureSrv.stdout.on("data", (d) => {
    if (d.toString().includes("FIXTURE_READY")) srvReady = true;
  });
  for (let i = 0; i < 30 && !srvReady; i++) await sleep(200);
  if (!srvReady) throw new Error("Fixture server không khởi động được.");

  const results = {
    started_at: new Date().toISOString(),
    exe_path: exePath,
    tests: {},
  };

  const proxyPort = 19488;
  const cdpPort = 19461;
  const userData = path.join(runtimeBase, "user-data");
  const stateFile = path.join(runtimeBase, "host-state.json");
  const extDir = path.join(root, "tests", "fixtures", "extension-fixture");
  const proxy = createCountingProxy(proxyPort);

  try {
    // ------------------------------------------------------------------
    // RUN 1: Isolation (cookie/localStorage/IndexedDB), popup/opener, proxy ON, extension MV3
    // ------------------------------------------------------------------
    await proxy.start();
    let proc = cp.spawn(
      exePath,
      [
        `--user-data-dir=${userData}`,
        `--remote-debugging-port=${cdpPort}`,
        "--remote-debugging-address=127.0.0.1",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-sync",
        "--proxy-bypass-list=<-loopback>",
        "--crb-multi-profile-host",
        "--crb-start-url=http://127.0.0.1:19401/storage-isolation.html",
        `--crb-proxy-ai=http://127.0.0.1:${proxyPort}`,
        `--crb-host-state-file=${stateFile}`,
        `--load-extension=${extDir}`,
      ],
      { stdio: "ignore", detached: true }
    );
    proc.unref();

    console.log("STEP 1: waiting for host & CDP...");
    let { state, browser } = await waitForHostReady(stateFile, cdpPort);
    const pages = await getProfilePages(browser);
    console.log("STEP 2: found pages =", pages.length);

    // Map each CDP page to unique browserContextId via Target.getTargetInfo
    const mapped = [];
    for (const p of pages) {
      const cdp = await p.context().newCDPSession(p);
      const { targetInfo } = await cdp.send("Target.getTargetInfo");
      mapped.push({ page: p, targetId: targetInfo.targetId, browserContextId: targetInfo.browserContextId });
    }
    const uniqueContexts = new Set(mapped.map((m) => m.browserContextId));
    results.tests.distinctBrowserContexts = {
      count: uniqueContexts.size,
      contextIds: [...uniqueContexts],
      ok: uniqueContexts.size === 3,
    };
    console.log("STEP 3: unique browserContextIds =", uniqueContexts.size);

    // Write distinct label into cookie, localStorage, and IndexedDB on SAME origin
    const labels = ["crb-prof-a", "crb-prof-b", "crb-prof-c"];
    for (let i = 0; i < Math.min(3, mapped.length); i++) {
      const p = mapped[i].page;
      await p.waitForLoadState("domcontentloaded");
      await p.fill("#profile-label", labels[i]);
      await p.click("#btn-write");
      await sleep(250);
    }

    // Read back all 3 after write and reload
    const readAfterWrite = [];
    for (let i = 0; i < Math.min(3, mapped.length); i++) {
      const p = mapped[i].page;
      await p.reload({ waitUntil: "domcontentloaded" });
      await p.click("#btn-read");
      await sleep(250);
      const data = JSON.parse(await p.textContent("#state-output"));
      readAfterWrite.push({
        expected: labels[i],
        actual: data,
        ok:
          data.cookie === `crb_owner=${labels[i]}` &&
          data.localStorage === labels[i] &&
          data.indexedDB === labels[i],
      });
    }
    results.tests.storageIsolationSameOrigin = {
      ok: readAfterWrite.length === 3 && readAfterWrite.every((r) => r.ok),
      details: readAfterWrite,
    };
    console.log("STEP 4: storage isolation ok =", results.tests.storageIsolationSameOrigin.ok);

    // Check extension content script marker across the 3 profiles
    await sleep(400);
    const extMarkers = [];
    for (let i = 0; i < Math.min(3, mapped.length); i++) {
      const val = await mapped[i].page.evaluate(() =>
        document.documentElement.getAttribute("data-crb-ext-instance")
      );
      extMarkers.push(val);
    }
    const uniqueExt = new Set(extMarkers.filter(Boolean));
    results.tests.extensionFixtureLoaded = {
      markers: extMarkers,
      uniqueNonNullCount: uniqueExt.size,
      ok: uniqueExt.size === 3,
    };

    // Check proxy hit on AI profile during navigation above
    const proxyHitsBeforeStop = proxy.hits.filter((h) => h.url.includes("19401"));
    results.tests.proxyTrafficWhileOnline = {
      totalProxyHits: proxy.hits.length,
      hitsTo19401: proxyHitsBeforeStop.length,
      sample: proxyHitsBeforeStop.slice(0, 5),
      ok: proxyHitsBeforeStop.length > 0,
    };
    console.log("STEP 5: proxy hits to 19401 =", proxyHitsBeforeStop.length);

    // Test popup / window.opener on first non-proxied profile
    const p0 = mapped[0].page;
    await p0.goto("http://127.0.0.1:19401/popup-opener.html", { waitUntil: "domcontentloaded" });
    const [popup] = await Promise.all([
      p0.context().waitForEvent("page", { timeout: 8000 }),
      p0.click("#btn-open-popup"),
    ]);
    await popup.waitForLoadState("domcontentloaded");
    await popup.click("#btn-send-token");
    await sleep(300);
    const popupResult = await p0.textContent("#popup-result");
    results.tests.popupOpener = {
      message: popupResult,
      ok: (popupResult || "").includes("popup-ok:19402"),
    };
    console.log("STEP 6: popup ok =", results.tests.popupOpener.ok);

    // Close proxy to test FAIL-CLOSED behavior on AI profile (must NOT fallback direct!)
    await proxy.close();
    console.log("STEP 7: proxy closed, testing fail-closed...");
    await sleep(300);
    const failClosedChecks = [];
    for (let i = 0; i < Math.min(3, mapped.length); i++) {
      const p = mapped[i].page;
      let errMsg = null;
      let okNav = false;
      try {
        await p.goto(`http://127.0.0.1:19401/health?nocache=${Date.now()}-${i}`, { waitUntil: "domcontentloaded", timeout: 6000 });
        okNav = true;
      } catch (e) {
        errMsg = e.message.split("\n")[0];
      }
      failClosedChecks.push({ idx: i, contextId: mapped[i].browserContextId, navSucceeded: okNav, error: errMsg });
    }
    const blockedCount = failClosedChecks.filter((c) => !c.navSucceeded && (c.error || "").includes("ERR_PROXY_CONNECTION_FAILED")).length;
    const allowedCount = failClosedChecks.filter((c) => c.navSucceeded).length;
    results.tests.proxyFailClosed = {
      checks: failClosedChecks,
      blockedCount,
      allowedCount,
      ok: blockedCount === 1 && allowedCount === 2,
    };
    console.log("STEP 8: fail-closed blocked=", blockedCount, "allowed=", allowedCount);

    // Check clean close via WM_CLOSE and wait until process fully exits
    const run1Pid = getRealHostPid(cdpPort);
    closeHostByState(stateFile);
    const run1Exited = run1Pid ? waitForPidExit(run1Pid, 15000) : true;
    console.log("STEP 8b: run1 pid =", run1Pid, "exited =", run1Exited);
    await sleep(800);

    // ------------------------------------------------------------------
    // RUN 2: Restart persistence & isolation across all 3 profiles
    // ------------------------------------------------------------------
    console.log("STEP 9: restarting host to verify persistence...");
    await proxy.start();
    const stateFile2 = path.join(runtimeBase, "host-state-restart.json");
    proc = cp.spawn(
      exePath,
      [
        `--user-data-dir=${userData}`,
        `--remote-debugging-port=${cdpPort + 1}`,
        "--remote-debugging-address=127.0.0.1",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-sync",
        "--proxy-bypass-list=<-loopback>",
        "--crb-multi-profile-host",
        "--crb-start-url=http://127.0.0.1:19401/storage-isolation.html",
        `--crb-proxy-ai=http://127.0.0.1:${proxyPort}`,
        `--crb-host-state-file=${stateFile2}`,
      ],
      { stdio: "ignore", detached: true }
    );
    proc.unref();

    const r2 = await waitForHostReady(stateFile2, cdpPort + 1);
    const pages2 = await getProfilePages(r2.browser);
    const afterRestart = [];
    for (const p of pages2) {
      await p.waitForLoadState("domcontentloaded");
      await p.click("#btn-read");
      await sleep(250);
      afterRestart.push(JSON.parse(await p.textContent("#state-output")));
    }
    const foundLabels = new Set(afterRestart.map((d) => d.localStorage));
    const idbMatches = afterRestart.every((d) => d.localStorage && d.indexedDB === d.localStorage);
    results.tests.restartPersistenceAndIsolation = {
      count: afterRestart.length,
      foundLabels: [...foundLabels],
      details: afterRestart,
      ok: foundLabels.size === 3 && idbMatches,
    };
    console.log("STEP 10: restart persistence ok =", results.tests.restartPersistenceAndIsolation.ok);

    const run2Pid = getRealHostPid(cdpPort + 1);
    closeHostByState(stateFile2);
    if (run2Pid) waitForPidExit(run2Pid, 15000);
    await proxy.close();
  } catch (e) {
    results.error = e.stack || String(e);
  } finally {
    fixtureSrv.kill();
    await proxy.close().catch(() => {});
  }

  results.completed_at = new Date().toISOString();
  results.all_core_ok = Boolean(
    !results.error &&
      results.tests.distinctBrowserContexts?.ok &&
      results.tests.storageIsolationSameOrigin?.ok &&
      results.tests.popupOpener?.ok &&
      results.tests.proxyTrafficWhileOnline?.ok &&
      results.tests.proxyFailClosed?.ok &&
      results.tests.restartPersistenceAndIsolation?.ok
  );
  fs.mkdirSync(path.dirname(evidenceOut), { recursive: true });
  fs.writeFileSync(evidenceOut, JSON.stringify(results, null, 2), "utf8");
  console.log(JSON.stringify({ all_core_ok: results.all_core_ok, error: results.error || null, summary: {
    distinctBrowserContexts: results.tests.distinctBrowserContexts?.ok,
    storageIsolationSameOrigin: results.tests.storageIsolationSameOrigin?.ok,
    popupOpener: results.tests.popupOpener?.ok,
    proxyTrafficWhileOnline: results.tests.proxyTrafficWhileOnline?.ok,
    proxyFailClosed: results.tests.proxyFailClosed?.ok,
    restartPersistenceAndIsolation: results.tests.restartPersistenceAndIsolation?.ok,
    extensionFixtureLoaded: results.tests.extensionFixtureLoaded,
  }}, null, 2));
  process.exit(results.all_core_ok ? 0 : 1);
})();
