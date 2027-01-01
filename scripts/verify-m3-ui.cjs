const cp = require("child_process");
const fs = require("fs");
const path = require("path");
const { chromium } = require(require("path").join(process.env.APPDATA || "", "npm", "node_modules", "playwright"));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(__dirname, "..");
const exePath = "D:\\cr\\src\\out\\Release\\chrome.exe";
const runtimeDir = path.join(root, ".runtime", "m3-ui");
const evidenceDir = path.join(root, "evidence");
const reportOut = path.join(evidenceDir, "m3-ui-tests.json");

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

function captureWindow(pid, outPng) {
  const ps = `
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class CrbCap3 {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextW(IntPtr h, StringBuilder s, int c);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public static List<IntPtr> Wins(uint target) {
    var list = new List<IntPtr>();
    EnumWindows((h, _) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == target && IsWindowVisible(h)) {
        var sb = new StringBuilder(256); GetWindowTextW(h, sb, 256);
        if (sb.Length > 0) list.Add(h);
      }
      return true;
    }, IntPtr.Zero);
    return list;
  }
}
"@
Add-Type -AssemblyName System.Drawing
$wins = [CrbCap3]::Wins([uint32]${pid})
if ($wins.Count -gt 0) {
  $h = $wins[0]
  [CrbCap3]::SetForegroundWindow($h) | Out-Null
  Start-Sleep -Milliseconds 300
  $r = New-Object CrbCap3+RECT
  [CrbCap3]::GetWindowRect($h, [ref]$r) | Out-Null
  $w = $r.Right - $r.Left; $ht = $r.Bottom - $r.Top
  if ($w -gt 100 -and $ht -gt 100) {
    $bmp = New-Object System.Drawing.Bitmap($w, $ht)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $hdc = $g.GetHdc()
    [CrbCap3]::PrintWindow($h, $hdc, 2) | Out-Null
    $g.ReleaseHdc($hdc)
    $bmp.Save("${outPng.replace(/\\/g, "\\\\")}", [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
  }
}
`;
  const raw = cp.execFileSync("pwsh", ["-NoProfile", "-Command", ps], { encoding: "utf8", windowsHide: true }).trim();
  if (!fs.existsSync(outPng)) {
    throw new Error(`captureWindow failed for ${outPng} (pid=${pid})`);
  }
}

(async () => {
  fs.rmSync(runtimeDir, { recursive: true, force: true });
  fs.mkdirSync(runtimeDir, { recursive: true });
  fs.mkdirSync(evidenceDir, { recursive: true });

  const cdpPort = 19468;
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
      "--window-size=1280,800",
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
    const defaultPage = ctx.pages()[0];
    await sleep(600);
    captureWindow(mainPid, path.join(evidenceDir, "m3-default-tab-chip.png"));

    // Navigate to chrome://crb-sessions/ in a page sized like the bubble (416x600)
    const uiPage = await ctx.newPage();
    await uiPage.setViewportSize({ width: 416, height: 600 });
    await uiPage.goto("chrome://crb-sessions/", { waitUntil: "domcontentloaded" });
    await uiPage.waitForSelector("#tab-sessions");
    await sleep(600);

    // Check 3 tabs exist and NO "Sao lưu" / NO "DPAPI" / NO "CRB" visible
    const bodyText = await uiPage.evaluate(() => document.body.innerText);
    const tabsText = await uiPage.evaluate(() =>
      Array.from(document.querySelectorAll(".tab-btn")).map((el) => el.innerText.trim())
    );
    results.tests.tabsParityNoBackup = {
      ok:
        tabsText.length === 3 &&
        tabsText[0].includes("Phiên") &&
        tabsText[1].includes("Kịch bản") &&
        tabsText[2].includes("Cài đặt") &&
        !/Sao lưu/i.test(bodyText),
      tabs: tabsText,
    };
    results.tests.noInternalJargonOrCrb = {
      ok: !/\b(DPAPI|CRB|container)\b/i.test(bodyText),
    };

    await uiPage.bringToFront().catch(() => {});
    await sleep(400);
    captureWindow(mainPid, path.join(evidenceDir, "m3-webui-sessions.png"));

    // Test custom frosted-glass dropdown (no native Windows blue <select>)
    await uiPage.click("#sort-dropdown .cselect-trigger");
    await sleep(220);
    const selectMenuVisible = await uiPage.locator("#sort-dropdown.open .cselect-menu").isVisible();
    captureWindow(mainPid, path.join(evidenceDir, "m3-webui-select-open.png"));
    await uiPage.keyboard.press("Escape");
    await sleep(120);
    results.tests.customSelectStyled = { ok: selectMenuVisible };

    // Open Create Session modal, test custom color + custom emoji drawer ("🚀")
    await uiPage.click("#btn-new-session");
    await uiPage.waitForSelector("#modal-overlay:not(.hidden)");
    await sleep(250);
    const hasCustomColor = (await uiPage.locator("#f-custom-color").count()) === 1;
    const emojiCount = await uiPage.locator("#icon-picker .icon-choice:not(.more-btn)").count();
    await uiPage.fill("#f-name", "FB Test");
    await uiPage.fill("#f-domain", "facebook.com");
    await uiPage.fill("#f-proxy", "socks5://myuser:SuperSecretPass99@127.0.0.1:19499");
    await uiPage.click("#btn-toggle-emoji-drawer");
    await sleep(150);
    await uiPage.fill("#f-custom-emoji", "🚀");
    await sleep(150);
    captureWindow(mainPid, path.join(evidenceDir, "m3-webui-modal.png"));
    results.tests.modalCustomColorAndEmojis = {
      ok: hasCustomColor && emojiCount === 10,
      hasCustomColor,
      emojiCount,
    };
    await uiPage.click("#form-session button[type='submit']");
    await sleep(600);

    // Verify crb_containers.json exists and does NOT contain plaintext password
    const storeFile = path.join(userDataDir, "Default", "crb_containers.json");
    const storeRaw = fs.existsSync(storeFile) ? fs.readFileSync(storeFile, "utf8") : "";
    const storeJson = storeRaw ? JSON.parse(storeRaw) : null;
    const created = storeJson?.containers?.find((c) => c.name === "FB Test");
    results.tests.createSessionAndDpapiProxy = {
      ok:
        !!created &&
        !storeRaw.includes("SuperSecretPass99") &&
        !!created.proxy_password_dpapi &&
        created.proxy_server === "socks5://127.0.0.1:19499" &&
        created.icon === "🚀",
      storeFileExists: !!storeRaw,
      hasCiphertext: !!created?.proxy_password_dpapi,
      savedIcon: created?.icon || null,
      proxyServer: created?.proxy_server || null,
      proxyBadge: created?.proxy_badge || null,
      plaintextLeaked: storeRaw.includes("SuperSecretPass99"),
    };

    // Test Rules ("Kịch bản")
    await uiPage.click("#tab-rules");
    await sleep(250);
    await uiPage.fill("#rule-pattern", "facebook.com");
    await uiPage.click("#btn-add-rule");
    await sleep(400);
    captureWindow(mainPid, path.join(evidenceDir, "m3-webui-rules.png"));
    const storeAfterRule = JSON.parse(fs.readFileSync(storeFile, "utf8"));
    results.tests.addRulePersisted = {
      ok: (storeAfterRule.rules || []).some((r) => r.pattern === "facebook.com"),
      count: (storeAfterRule.rules || []).length,
    };

    // Test Settings ("Cài đặt")
    await uiPage.click("#tab-settings");
    await sleep(250);
    const settingsText = await uiPage.evaluate(() => document.body.innerText);
    results.tests.settingsNoJargon = {
      ok:
        !/\b(DPAPI|CRB|container)\b/i.test(settingsText) &&
        settingsText.includes("Tên Profile | Tên Session | IP Proxy"),
    };
    captureWindow(mainPid, path.join(evidenceDir, "m3-webui-settings.png"));

    // Open a tab in the newly created "FB Test" session via WebUI button to inspect chip with proxy IP!
    await uiPage.click("#tab-sessions");
    await sleep(400);
    const openBtn = uiPage.locator(".session-row", { hasText: "FB Test" }).locator("button.act-open").first();
    if (await openBtn.count()) {
      await openBtn.click();
      await sleep(700);
      captureWindow(mainPid, path.join(evidenceDir, "m3-session-proxy-chip.png"));
      results.tests.openedSessionTabFromWebUI = { ok: true };
    } else {
      const btns = await uiPage.evaluate(() =>
        Array.from(document.querySelectorAll("button")).map((b) => ({ cls: b.className, title: b.title }))
      );
      results.tests.openedSessionTabFromWebUI = { ok: false, btns: btns.slice(0, 20) };
    }

    // Toggle favorite on "FB Test" and verify persistence
    await uiPage.bringToFront().catch(() => {});
    const favBtn = uiPage.locator(".session-row", { hasText: "FB Test" }).locator("button.act-fav").first();
    if (await favBtn.count()) {
      await favBtn.click();
      await sleep(300);
      const afterFav = JSON.parse(fs.readFileSync(storeFile, "utf8"));
      const favItem = afterFav.containers?.find((c) => c.name === "FB Test");
      results.tests.toggleFavoritePersisted = { ok: Boolean(favItem && favItem.favorite) };
    }

    // Re-test edit live update while keeping the session tab active
    const editBtn = uiPage.locator(".session-row", { hasText: "FB Test" }).locator("button.act-edit").first();
    if (await editBtn.count()) {
      await editBtn.click();
      await sleep(200);
      await uiPage.fill("#f-name", "FB Live");
      await uiPage.click("#form-session button[type='submit']");
      await sleep(400);
      const afterEdit = JSON.parse(fs.readFileSync(storeFile, "utf8"));
      results.tests.editSessionPersisted = {
        ok: (afterEdit.containers || []).some((c) => c.name === "FB Live"),
      };
    }

    // Back to default page check
    await defaultPage.bringToFront().catch(() => {});
  } catch (e) {
    results.errors.push(String(e && e.stack ? e.stack : e));
  } finally {
    if (browser) await browser.close().catch(() => {});
    closePid(mainPid);
    await sleep(500);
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
