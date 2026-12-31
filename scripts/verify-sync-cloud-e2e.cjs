'use strict';
// End-to-end 2-profile sync test using a loopback mock GitHub Gist API server
// (--crb-github-test-base). Uses ONLY synthetic test data & RFC 5737 proxy IP.
// Verifies:
//   1. Profile A pushes encrypted schema v5 bundle (sidebar, m5 privacy flags +
//      custom_blocked_domains, proxy_list[] with synthetic password, local mcp_config).
//   2. Profile B (fresh profile, local mcp_config enabled=false) pulls and receives
//      all synced scopes while keeping its own local mcp_config untouched.
//   3. Replacing cloud gist with an OLDER timestamp -> Profile B pulls -> keeps
//      local newer state (skipped_older === true, data preserved).
//   4. Replacing cloud gist with a NEWER timestamp -> Profile B pulls -> newer
//      cloud bundle wins and updates Profile B.

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const CHROME_EXE = process.env.CRB_EXE || 'D:\\cr\\src\\out\\Release\\chrome.exe';
const PASS = 'synthetic-e2e-pass-99';
const GIST_ID = 'mockgist001';
const GIST_FILE = 'crbrowser-sync.crbsync';

function sealV5(payloadObj, passphrase) {
  const aad = 'crbsync-v1|schema=5';
  const salt = crypto.randomBytes(32);
  const nonce = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(passphrase, salt, 600000, 32, 'sha256');
  const c = crypto.createCipheriv('aes-256-gcm', key, nonce);
  c.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([c.update(JSON.stringify(payloadObj), 'utf8'), c.final()]);
  return JSON.stringify({
    format: 'crbsync-v1',
    schema_version: 5,
    kdf: 'pbkdf2-sha256',
    iterations: 600000,
    cipher: 'aes-256-gcm',
    aad,
    salt_b64: salt.toString('base64'),
    nonce_b64: nonce.toString('base64'),
    ciphertext_b64: Buffer.concat([ct, c.getAuthTag()]).toString('base64'),
  });
}

function openAny(rawJson, passphrase) {
  const env = JSON.parse(rawJson);
  const salt = Buffer.from(env.salt_b64, 'base64');
  const nonce = Buffer.from(env.nonce_b64, 'base64');
  const full = Buffer.from(env.ciphertext_b64, 'base64');
  const key = crypto.pbkdf2Sync(passphrase, salt, env.iterations, 32, 'sha256');
  const d = crypto.createDecipheriv('aes-256-gcm', key, nonce);
  d.setAAD(Buffer.from(env.aad, 'utf8'));
  d.setAuthTag(full.subarray(full.length - 16));
  return JSON.parse(Buffer.concat([d.update(full.subarray(0, full.length - 16)), d.final()]).toString('utf8'));
}

function startMockGitHub() {
  const state = { content: null, puts: 0 };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => body += c);
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      const u = req.url.split('?')[0];
      if (u === '/login/device/code' && req.method === 'POST') {
        res.end(JSON.stringify({
          device_code: 'mock_dev_code',
          user_code: 'ABCD-1234',
          verification_uri: `http://127.0.0.1:${server.address().port}/verify`,
          expires_in: 900,
          interval: 1,
        }));
      } else if (u === '/login/oauth/access_token' && req.method === 'POST') {
        res.end(JSON.stringify({ access_token: 'mock_access_token', token_type: 'bearer', scope: 'gist read:user' }));
      } else if (u === '/user' && req.method === 'GET') {
        res.end(JSON.stringify({ login: 'mockuser', name: 'Mock User', avatar_url: '' }));
      } else if (u === '/gists' && req.method === 'GET') {
        res.end(JSON.stringify(state.content ? [{ id: GIST_ID, owner: { login: 'mockuser' }, files: { [GIST_FILE]: { filename: GIST_FILE } } }] : []));
      } else if (u === '/gists' && req.method === 'POST') {
        const j = JSON.parse(body || '{}');
        state.content = j.files?.[GIST_FILE]?.content || null;
        state.puts++;
        res.statusCode = 201;
        res.end(JSON.stringify({ id: GIST_ID, files: { [GIST_FILE]: { filename: GIST_FILE } } }));
      } else if (u === `/gists/${GIST_ID}` && req.method === 'PATCH') {
        const j = JSON.parse(body || '{}');
        state.content = j.files?.[GIST_FILE]?.content || state.content;
        state.puts++;
        res.end(JSON.stringify({ id: GIST_ID, files: { [GIST_FILE]: { filename: GIST_FILE } } }));
      } else if (u === `/gists/${GIST_ID}` && req.method === 'GET') {
        res.end(JSON.stringify({ id: GIST_ID, files: { [GIST_FILE]: { content: state.content || '' } } }));
      } else {
        res.end('{}');
      }
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, state, baseUrl: `http://127.0.0.1:${server.address().port}` })));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const httpReq = (url, method = 'GET') => new Promise((res, rej) => {
  const q = http.request(url, { method }, (r) => { let d = ''; r.on('data', (c) => d += c); r.on('end', () => { try { res(JSON.parse(d)); } catch { res(d); } }); });
  q.on('error', rej); q.end();
});
const send = (ws, m, pa = {}) => new Promise((res, rej) => {
  const id = Math.floor(Math.random() * 1e9);
  const f = (e) => { const x = JSON.parse(String(e.data)); if (x.id === id) { ws.removeEventListener('message', f); x.error ? rej(x.error) : res(x.result); } };
  ws.addEventListener('message', f); ws.send(JSON.stringify({ id, method: m, params: pa }));
});

async function withChrome(ud, port, baseUrl, fn) {
  const proc = spawn(CHROME_EXE, [
    '--user-data-dir=' + ud,
    '--remote-debugging-port=' + port,
    '--crb-github-test-base=' + baseUrl,
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1200,760',
    'about:blank',
  ], { stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { await httpReq(`http://127.0.0.1:${port}/json/version`); break; } catch { await sleep(250); } }
    await sleep(1200);
    const tgt = await httpReq(`http://127.0.0.1:${port}/json/new?${encodeURIComponent('chrome://crb-sync/')}`, 'PUT');
    const ws = new WebSocket(tgt.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener('open', r));
    await send(ws, 'Runtime.enable');
    await sleep(900);
    const res = await fn(ws);
    ws.close();
    return res;
  } finally {
    try { proc.kill('SIGKILL'); } catch {}
    await sleep(500);
  }
}

async function waitSyncResult(ws, label) {
  const r = await send(ws, 'Runtime.evaluate', {
    expression: `new Promise((resolve) => {
      const orig = window.crbSyncDone;
      window.crbSyncDone = (res) => {
        if (typeof orig === 'function') orig(res);
        window.crbSyncDone = orig;
        resolve(res);
      };
      setTimeout(() => resolve({ ok: false, error: 'timeout ' + ${JSON.stringify(label)} }), 20000);
    })`,
    awaitPromise: true,
    returnByValue: true,
  });
  return r.result.value;
}

(async () => {
  const { server, state, baseUrl } = await startMockGitHub();
  const root = path.join(os.tmpdir(), 'crb-sync-e2e-' + Date.now());
  const udA = path.join(root, 'profile-a');
  const udB = path.join(root, 'profile-b');
  fs.mkdirSync(path.join(udA, 'Default'), { recursive: true });
  fs.mkdirSync(path.join(udB, 'Default'), { recursive: true });

  // Seed Profile A with all scopes + local mcp_config enabled=true (must NOT leak!).
  fs.writeFileSync(path.join(udA, 'Default', 'crb_sidebar.json'), JSON.stringify({
    enabled: true, pinned: true,
    sites: [{ id: 'ex1', title: 'Example A', url: 'https://example.com/', desktop_ua: false, width: 500 }],
  }));
  fs.writeFileSync(path.join(udA, 'Default', 'crb_m5.json'), JSON.stringify({
    theme: 'light', shield_enabled: true, fb_hide_seen: true, ig_hide_story_seen: true,
    custom_blocked_domains: ['tracker.example'],
  }));
  fs.writeFileSync(path.join(udA, 'Default', 'crb_containers.json'), JSON.stringify({
    schema_version: 4,
    containers: [{ id: 'c1', name: 'Shop Demo', icon: '🔵', color: '#2563eb' }],
    rules: [],
    mcp_config: { enabled: true, full_control: true, mask_sensitive: false },
    proxy_policy: {
      mode: 'proxy',
      active_proxy_id: 'p1',
      proxy_list: [{ id: 'p1', label: 'DemoProxy', scheme: 'http', host: '198.51.100.10', port: 8080, proxy_server: 'http://198.51.100.10:8080', proxy_username: 'demo' }],
    },
  }));

  // Seed Profile B with local mcp_config enabled=false (must stay false!).
  fs.writeFileSync(path.join(udB, 'Default', 'crb_containers.json'), JSON.stringify({
    schema_version: 4,
    containers: [],
    rules: [],
    mcp_config: { enabled: false, full_control: false, mask_sensitive: true },
  }));

  try {
    // 1) Profile A signs in to mock GitHub & pushes encrypted v5 bundle.
    const pushRes = await withChrome(udA, 19581, baseUrl, async (ws) => {
      const waitGh = waitSyncResult(ws, 'gh_signin_A');
      await send(ws, 'Runtime.evaluate', { expression: `send("gh_signin", { passphrase: ${JSON.stringify(PASS)} });` });
      const signIn = await waitGh;
      assert(signIn.ok, 'Profile A sign-in failed: ' + JSON.stringify(signIn));
      await sleep(300);
      const waitPush = waitSyncResult(ws, 'push_A');
      await send(ws, 'Runtime.evaluate', { expression: `send("push", { passphrase: ${JSON.stringify(PASS)}, options: readOpts() });` });
      return waitPush;
    });
    assert(pushRes.ok, 'Profile A push failed: ' + JSON.stringify(pushRes));
    assert(state.content, 'Mock GitHub received no gist content');
    const pushedDec = openAny(state.content, PASS);
    assert.strictEqual(pushedDec.schema_version, 5);
    assert(!pushedDec.containers.mcp_config, 'mcp_config must NOT be exported to cloud');
    assert(pushedDec.exported_at_ms > 0, 'exported_at_ms missing');
    const tA = pushedDec.exported_at_ms;

    // 2) Profile B pulls from mock GitHub -> receives all synced scopes, keeps local mcp_config!
    const pullResults = await withChrome(udB, 19582, baseUrl, async (ws) => {
      const waitGh = waitSyncResult(ws, 'gh_signin_B');
      await send(ws, 'Runtime.evaluate', { expression: `send("gh_signin", { passphrase: ${JSON.stringify(PASS)} });` });
      const signIn = await waitGh;
      assert(signIn.ok, 'Profile B sign-in failed: ' + JSON.stringify(signIn));
      await sleep(300);

      const waitPull1 = waitSyncResult(ws, 'pull_B1');
      await send(ws, 'Runtime.evaluate', { expression: `send("pull", { passphrase: ${JSON.stringify(PASS)}, options: readOpts() });` });
      const r1 = await waitPull1;

      // 3) Replace gist with OLDER bundle -> Profile B must SKIP and keep newer local state!
      const olderPayload = { ...pushedDec, exported_at_ms: tA - 60000, sidebar: { enabled: true, pinned: true, sites: [{ id: 'old', title: 'OLDER', url: 'https://older.example/', desktop_ua: false, width: 320 }] } };
      state.content = sealV5(olderPayload, PASS);
      const waitPull2 = waitSyncResult(ws, 'pull_B2_older');
      await send(ws, 'Runtime.evaluate', { expression: `send("pull", { passphrase: ${JSON.stringify(PASS)}, options: readOpts() });` });
      const r2 = await waitPull2;

      // 4) Replace gist with NEWER bundle -> Profile B MUST accept and overwrite!
      const newerPayload = { ...pushedDec, exported_at_ms: tA + 60000, sidebar: { enabled: true, pinned: true, sites: [{ id: 'new1', title: 'NEWER', url: 'https://newer.example/', desktop_ua: false, width: 500 }] } };
      state.content = sealV5(newerPayload, PASS);
      const waitPull3 = waitSyncResult(ws, 'pull_B3_newer');
      await send(ws, 'Runtime.evaluate', { expression: `send("pull", { passphrase: ${JSON.stringify(PASS)}, options: readOpts() });` });
      const r3 = await waitPull3;

      return { r1, r2, r3 };
    });

    assert(pullResults.r1.ok && !pullResults.r1.skipped_older, 'Pull 1 failed: ' + JSON.stringify(pullResults.r1));
    assert(pullResults.r2.ok && pullResults.r2.skipped_older === true, 'Older bundle was NOT skipped: ' + JSON.stringify(pullResults.r2));
    assert(pullResults.r3.ok && !pullResults.r3.skipped_older, 'Newer bundle was NOT applied: ' + JSON.stringify(pullResults.r3));

    // Verify Profile B final disk state.
    const sbB = JSON.parse(fs.readFileSync(path.join(udB, 'Default', 'crb_sidebar.json'), 'utf8'));
    const m5B = JSON.parse(fs.readFileSync(path.join(udB, 'Default', 'crb_m5.json'), 'utf8'));
    const ctB = JSON.parse(fs.readFileSync(path.join(udB, 'Default', 'crb_containers.json'), 'utf8'));
    assert.strictEqual(sbB.sites[0].title, 'NEWER', 'Sidebar did not keep newer bundle');
    assert.strictEqual(m5B.fb_hide_seen, true, 'Privacy flag fb_hide_seen missing');
    assert.strictEqual(m5B.custom_blocked_domains[0], 'tracker.example', 'custom_blocked_domains missing');
    assert.strictEqual(ctB.proxy_policy.proxy_list[0].host, '198.51.100.10', 'proxy_list missing');
    assert.strictEqual(ctB.mcp_config.enabled, false, 'Local mcp_config was overwritten!');

    console.log(JSON.stringify({
      ok: true,
      pushOk: true,
      pull1Applied: true,
      olderSkipped: true,
      newerApplied: true,
      mcpIsolated: true,
      proxyListSynced: true,
      privacyFlagsSynced: true,
      sidebarFinalTitle: sbB.sites[0].title,
      exportedAtMs: tA,
    }, null, 2));
  } finally {
    server.close();
    try { fs.rmSync(root, { recursive: true, force: true }); } catch {}
  }
})().catch((e) => {
  console.error('CLOUD_E2E_FAIL:', e);
  process.exit(1);
});
