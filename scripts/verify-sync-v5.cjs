'use strict';
// Regression test suite for CRBrowser Sync schema v5 (and v4 backward compat).
// Verifies:
//   1. Source contract in sync_manager.{h,cc} & sync_ui.cc (all scopes + proxy_list[] re-wrap + mcp_config isolation).
//   2. AES-256-GCM / PBKDF2-HMAC-SHA256 (600,000 iters) round-trip for v4 and v5 envelopes + tamper/wrong-pass rejection.
//   3. Live browser check on chrome://crb-sync/ and chrome://crb-sidebar/.

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');

const CRB_SRC = 'D:\\cr\\src\\chrome\\browser\\crb_containers';
const CHROME_EXE = process.env.CRB_EXE || 'D:\\cr\\src\\out\\Release\\chrome.exe';
const PASS = 'demo-sync-pass-12345'; // synthetic test passphrase only

function checkSourceContract() {
  const h = fs.readFileSync(path.join(CRB_SRC, 'sync_manager.h'), 'utf8');
  const cc = fs.readFileSync(path.join(CRB_SRC, 'sync_manager.cc'), 'utf8');
  const ui = fs.readFileSync(path.join(CRB_SRC, 'sync_ui.cc'), 'utf8');

  assert(/kSyncSchemaVersion\s*=\s*5/.test(h), 'schema version must be 5');
  assert(/bool\s+sidebar\s*=\s*true/.test(h), 'SyncOptions.sidebar missing');
  assert(/kSyncAad\[\]\s*=\s*"crbsync-v1\|schema=5"/.test(cc), 'AAD must be schema=5');
  assert(/\*sv\s*>\s*kSyncSchemaVersion/.test(cc), 'v4 backward compat check missing');
  assert(/SanitizeProxyPolicyForExport/.test(cc) && /RewrapProxyPolicyOnImport/.test(cc), 'proxy_list rewrap helpers missing');
  assert(/FindList\("proxy_list"\)/.test(cc), 'proxy_list iteration missing');
  assert(/Remove\("mcp_config"\)/.test(cc), 'mcp_config export stripping missing');
  assert(/local_mcp/.test(cc), 'mcp_config local preservation missing');

  const requiredM5 = [
    'block_fb_pixel', 'send_gpc_dnt', 'anti_clickjacking',
    'unlock_right_click', 'json_prettifier', 'fb_hide_seen',
    'fb_hide_typing', 'fb_hide_suggested', 'ig_hide_story_seen',
    'custom_blocked_domains',
  ];
  for (const key of requiredM5) {
    assert(cc.includes(`"${key}"`), `m5 field missing in sync_manager.cc: ${key}`);
  }

  const requiredPrefs = [
    'bookmark_bar.show_on_all_tabs',
    'credentials_enable_service',
    'credentials_enable_autosignin',
    'https_only_mode_enabled',
    'safebrowsing.enabled',
    'spellcheck.use_spelling_service',
  ];
  for (const key of requiredPrefs) {
    assert(cc.includes(`"${key}"`), `pref missing in kPrefAllowlist: ${key}`);
  }

  assert(cc.includes('CollectBundledExtensionStates') && cc.includes('ApplyBundledExtensionStates'),
         'bundled extension state sync missing');
  assert(cc.includes('SaveSidebarConfig'), 'sidebar import must call SaveSidebarConfig');
  assert(ui.includes('id="opt-sidebar"'), 'sync UI checkbox opt-sidebar missing');
  return { requiredM5: requiredM5.length, requiredPrefs: requiredPrefs.length };
}

function sealEnvelope(payloadObj, schemaVersion, passphrase) {
  const aad = `crbsync-v1|schema=${schemaVersion}`;
  const salt = crypto.randomBytes(32);
  const nonce = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(passphrase, salt, 600000, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([cipher.update(JSON.stringify(payloadObj), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    format: 'crbsync-v1',
    schema_version: schemaVersion,
    kdf: 'pbkdf2-sha256',
    iterations: 600000,
    cipher: 'aes-256-gcm',
    aad,
    salt_b64: salt.toString('base64'),
    nonce_b64: nonce.toString('base64'),
    ciphertext_b64: Buffer.concat([ct, tag]).toString('base64'),
  };
}

function openEnvelope(env, passphrase) {
  assert.strictEqual(env.format, 'crbsync-v1');
  assert(env.schema_version <= 5, 'unsupported newer schema');
  const salt = Buffer.from(env.salt_b64, 'base64');
  const nonce = Buffer.from(env.nonce_b64, 'base64');
  const full = Buffer.from(env.ciphertext_b64, 'base64');
  const ct = full.subarray(0, full.length - 16);
  const tag = full.subarray(full.length - 16);
  const key = crypto.pbkdf2Sync(passphrase, salt, env.iterations, 32, 'sha256');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAAD(Buffer.from(env.aad, 'utf8'));
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8'));
}

function checkCryptoRoundTrip() {
  // 1) Legacy v4 payload must open under v5 reader.
  const v4Payload = {
    schema_version: 4,
    m5: { theme: 'dark', shield_enabled: true },
    containers: { containers: [{ id: 's1', name: 'Demo' }], rules: [] },
  };
  const v4Env = sealEnvelope(v4Payload, 4, PASS);
  const v4Dec = openEnvelope(v4Env, PASS);
  assert.strictEqual(v4Dec.schema_version, 4);
  assert.strictEqual(v4Dec.m5.theme, 'dark');

  // 2) Full v5 payload with RFC 5737 synthetic proxy, sidebar, privacy flags & bundled extensions.
  const v5Payload = {
    schema_version: 5,
    preferences_allowlist: { https_only_mode_enabled: true, 'safebrowsing.enabled': true },
    m5: {
      theme: 'light',
      block_fb_pixel: true,
      send_gpc_dnt: true,
      fb_hide_seen: true,
      custom_blocked_domains: ['tracker.example'],
    },
    sidebar: {
      enabled: true,
      pinned: true,
      sites: [{ id: 'ex', title: 'Example', url: 'https://example.com/', desktop_ua: false, width: 500 }],
    },
    containers: {
      proxy_policy: {
        mode: 'proxy',
        proxy_list: [{
          id: 'p1',
          proxy_server: 'http://198.51.100.10:8080',
          proxy_username: 'demo',
          proxy_password: 'synthetic-password',
        }],
      },
    },
    bundled_extensions: [{ id: 'lodjcgificjaphiejbnnpbgcelackefm', enabled: true, pinned: true }],
  };
  const v5Env = sealEnvelope(v5Payload, 5, PASS);
  const v5Dec = openEnvelope(v5Env, PASS);
  assert.strictEqual(v5Dec.sidebar.sites[0].width, 500);
  assert.strictEqual(v5Dec.sidebar.sites[0].desktop_ua, false);
  assert.strictEqual(v5Dec.containers.proxy_policy.proxy_list[0].proxy_password, 'synthetic-password');
  assert.strictEqual(v5Dec.m5.custom_blocked_domains[0], 'tracker.example');
  assert.strictEqual(v5Dec.bundled_extensions[0].enabled, true);

  // 3) Wrong passphrase and tampered AAD must throw.
  assert.throws(() => openEnvelope(v5Env, 'wrong-pass-99999'));
  assert.throws(() => openEnvelope({ ...v5Env, aad: 'crbsync-v1|schema=4' }, PASS));
  return { v4Compat: true, v5RoundTrip: true, tamperRejected: true };
}

async function checkLiveUi() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const httpReq = (url, method = 'GET') => new Promise((res, rej) => {
    const req = http.request(url, { method }, (r) => { let d = ''; r.on('data', (c) => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch { res(d); } }); });
    req.on('error', rej);
    req.end();
  });
  const send = (ws, m, pa = {}) => new Promise((res, rej) => {
    const id = Math.floor(Math.random() * 1e9);
    const f = (e) => { const x = JSON.parse(String(e.data)); if (x.id === id) { ws.removeEventListener('message', f); x.error ? rej(x.error) : res(x.result); } };
    ws.addEventListener('message', f);
    ws.send(JSON.stringify({ id, method: m, params: pa }));
  });

  const ud = path.join(require('os').tmpdir(), 'crb-sync-v5-test-' + Date.now());
  fs.mkdirSync(ud, { recursive: true });
  const port = 19566;
  const proc = spawn(CHROME_EXE, [
    '--user-data-dir=' + ud,
    '--remote-debugging-port=' + port,
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,800',
    'about:blank',
  ], { stdio: 'ignore' });

  try {
    for (let i = 0; i < 40; i++) { try { await httpReq(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(250); } }
    await sleep(1400);

    // Check chrome://crb-sync/
    const tSync = await httpReq(`http://127.0.0.1:${port}/json/new?${encodeURIComponent('chrome://crb-sync/')}`, 'PUT');
    const wsSync = new WebSocket(tSync.webSocketDebuggerUrl);
    await new Promise((r) => wsSync.addEventListener('open', r));
    await send(wsSync, 'Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await sleep(800);
    const syncVal = (await send(wsSync, 'Runtime.evaluate', {
      expression: `({ optsChecked: ['opt-ext','opt-bm','opt-settings','opt-sessions','opt-sidebar'].every(id => document.getElementById(id)?.checked), ovX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 })`,
      returnByValue: true,
    })).result.value;
    wsSync.close();
    assert(syncVal.optsChecked && !syncVal.ovX, 'sync UI check failed: ' + JSON.stringify(syncVal));

    // Check chrome://crb-sidebar/
    const tSb = await httpReq(`http://127.0.0.1:${port}/json/new?${encodeURIComponent('chrome://crb-sidebar/')}`, 'PUT');
    const wsSb = new WebSocket(tSb.webSocketDebuggerUrl);
    await new Promise((r) => wsSb.addEventListener('open', r));
    await send(wsSb, 'Emulation.setDeviceMetricsOverride', { width: 500, height: 780, deviceScaleFactor: 1, mobile: false });
    await sleep(800);
    const sbVal = (await send(wsSb, 'Runtime.evaluate', {
      expression: `({ sh: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight, detailsOpen: !!document.querySelector('details.card-opts')?.open, ovX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 })`,
      returnByValue: true,
    })).result.value;
    wsSb.close();
    assert(!sbVal.detailsOpen && !sbVal.ovX, 'sidebar UI check failed: ' + JSON.stringify(sbVal));
    return { sync: syncVal, sidebar: sbVal };
  } finally {
    try { proc.kill('SIGKILL'); } catch {}
    await sleep(400);
    try { fs.rmSync(ud, { recursive: true, force: true }); } catch {}
  }
}

(async () => {
  const contract = checkSourceContract();
  const cryptoRes = checkCryptoRoundTrip();
  const uiRes = await checkLiveUi();
  console.log(JSON.stringify({ ok: true, contract, crypto: cryptoRes, ui: uiRes }, null, 2));
})().catch((e) => {
  console.error('SYNC_V5_TEST_FAIL:', e);
  process.exit(1);
});
