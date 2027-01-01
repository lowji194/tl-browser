// Background Service Worker for StreamFlow Pro (Manifest V3)
const storage = chrome.storage.session || chrome.storage.local;

const IGNORED_RESOURCE_TYPES = new Set([
  'image',
  'imageset',
  'stylesheet',
  'font',
  'script',
  'ping',
  'csp_report',
  'websocket',
  'object',
  'main_frame',
  'sub_frame'
]);

const NON_VIDEO_PATH_EXT_RE = /\.(gif|png|jpe?g|webp|svg|ico|bmp|avif|tiff?|css|js|mjs|cjs|map|json|html?|xhtml|txt|md|csv|xml|woff2?|ttf|otf|eot|vtt|webvtt|srt|ass|ssa|sub|ttml|dfxp|ts|m4s|m4a|aac|mp3|ogg|oga|opus|wav|flac|weba|ac3|ec3|key|enc|bin|wasm|pdf|zip|rar|7z|gz|tar|exe|apk)(\/|$)/i;
const AUDIO_OR_SUB_EXT_RE = /\.(aac|mp3|m4a|ogg|oga|opus|wav|flac|weba|ac3|ec3|vtt|webvtt|srt|ass|ssa|sub|ttml|dfxp)(\?.*)?$/i;
const NON_VIDEO_FILENAME_RE = /(^|[\/_-])(audio|aac|mp3|sub|subs|subtitle|subtitles|caption|captions|vtt|webvtt|srt|ping|pixel|beacon|telemetry|analytics)([._\/-]|$)/i;
const NON_VIDEO_MIME_RE = /^(image|font|audio|text\/html|text\/css|text\/vtt|application\/javascript|text\/javascript)/i;

const DIRECT_VIDEO_MIME_RE = /^video\/(mp4|webm|quicktime|x-matroska|ogg)(\s*;|$)/i;
const DIRECT_VIDEO_PATH_EXT_RE = /\.(mp4|webm|mov|mkv|ogv)(\/|$)/i;
const DIRECT_VIDEO_MIN_BYTES = 512 * 1024; // Bỏ qua clip quá nhỏ (quảng cáo ngắn, preview)

const ITAG_QUALITY_MAP = {
  '18': '360p',
  '22': '720p',
  '37': '1080p',
  '38': '4K',
  '43': '360p',
  '44': '480p',
  '45': '720p',
  '46': '1080p',
  '59': '480p',
  '78': '480p'
};

const VOLATILE_QUERY_PARAMS = new Set([
  '_', '_t', 't', 'ts', 'time', 'timestamp',
  'rnd', 'rand', 'random', 'cb', 'cache', 'cachebuster', 'nocache', 'nonce',
  'token', 'auth', 'auth_token', 'sig', 'signature', 'sign',
  'expires', 'expire', 'exp', 'hdnts', 'hdnea', 'wmsauthsign',
  'session', 'sid', 'hmac',
  '_hls_msn', '_hls_part', '_hls_skip', '_hls_seq',
  'fbclid', 'gclid', 'yclid', 'mc_cid', 'mc_eid'
]);

const DIRECT_VOLATILE_QUERY_PARAMS = new Set([
  'range', 'rn', 'rbuf', 'cpn', 'ump', 'srfvp', 'alr', 'pot', 'potc',
  'tms', 't', '_', '_t', 'rnd', 'rand', 'cb', 'cachebuster', 'nocache',
  'fbclid', 'gclid', 'yclid', 'mc_cid', 'mc_eid'
]);

const HEADER_RULE_ID_MIN = 10000;
const HEADER_RULE_MAX_COUNT = 200;

// Hàng đợi tuần tự và tập khóa đang xử lý theo từng tab để tránh race condition
const tabQueues = new Map();
const inFlightKeysByTab = new Map();
const ignoredKeysByTab = new Map();
const requestHeadersById = new Map();
const pageTitleByTab = new Map();

// Quản lý session rules gắn Referer/Origin cho request do chính extension khởi tạo
const headerRulesByPrefix = new Map();
let nextHeaderRuleId = HEADER_RULE_ID_MIN;
let headerRuleQueue = Promise.resolve();
let headerRulesSynced = false;

function enqueueTabTask(tabId, task) {
  const prev = tabQueues.get(tabId) || Promise.resolve();
  const next = prev.then(task, task).finally(() => {
    if (tabQueues.get(tabId) === next) {
      tabQueues.delete(tabId);
    }
  });
  tabQueues.set(tabId, next);
  return next;
}

function enqueueHeaderRuleTask(task) {
  const next = headerRuleQueue.then(task, task);
  headerRuleQueue = next.catch(() => {});
  return next;
}

function isOwnExtensionRequest(initiator) {
  return Boolean(initiator && initiator.startsWith(`chrome-extension://${chrome.runtime.id}`));
}

function extractValidHttpUrl(value) {
  if (!value || typeof value !== 'string') return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch (e) {}
  return null;
}

function extractHeadersFromRequest(details) {
  let referer = null;
  let origin = null;

  if (Array.isArray(details.requestHeaders)) {
    for (const h of details.requestHeaders) {
      const name = (h.name || '').toLowerCase();
      if (name === 'referer' && h.value) {
        referer = extractValidHttpUrl(h.value);
      } else if (name === 'origin' && h.value) {
        origin = extractValidHttpUrl(h.value);
        if (origin) {
          try {
            origin = new URL(origin).origin;
          } catch (e) {
            origin = null;
          }
        }
      }
    }
  }

  if (!referer && details.initiator) {
    const initUrl = extractValidHttpUrl(details.initiator);
    if (initUrl) {
      try {
        referer = `${new URL(initUrl).origin}/`;
      } catch (e) {}
    }
  }

  return { referer, origin };
}

function getHeaderRulePrefix(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.host.toLowerCase();
    const lastSlash = parsed.pathname.lastIndexOf('/');
    const dirPath = lastSlash > 0 ? parsed.pathname.slice(0, lastSlash + 1) : '/';
    // Với path chứa /videoplayback hoặc thư mục gốc thì dùng host
    if (dirPath === '/' || /^\/videoplayback\/?$/i.test(dirPath)) {
      return { key: `||${host}/`, urlFilter: `||${host}/`, priority: 1 };
    }
    return { key: `||${host}${dirPath}`, urlFilter: `||${host}${dirPath}`, priority: 2 };
  } catch (e) {
    return null;
  }
}

async function syncHeaderRulesState() {
  if (headerRulesSynced) return;
  headerRulesSynced = true;
  if (!chrome.declarativeNetRequest || !chrome.declarativeNetRequest.getSessionRules) return;
  try {
    const existing = await chrome.declarativeNetRequest.getSessionRules();
    let maxId = HEADER_RULE_ID_MIN - 1;
    for (const rule of existing) {
      if (rule.id >= HEADER_RULE_ID_MIN && rule.id < HEADER_RULE_ID_MIN + 10000) {
        if (rule.id > maxId) maxId = rule.id;
        const filter = rule.condition && rule.condition.urlFilter;
        const reqHeaders = rule.action && Array.isArray(rule.action.requestHeaders) ? rule.action.requestHeaders : [];
        let referer = null;
        let origin = null;
        for (const rh of reqHeaders) {
          if (rh.header.toLowerCase() === 'referer') referer = rh.value || null;
          if (rh.header.toLowerCase() === 'origin') origin = rh.value || null;
        }
        if (filter) {
          headerRulesByPrefix.set(filter, { ruleId: rule.id, referer, origin });
        }
      }
    }
    nextHeaderRuleId = maxId + 1;
  } catch (e) {}
}

async function ensureStreamHeaders(urls, referer, origin) {
  if (!chrome.declarativeNetRequest || !chrome.declarativeNetRequest.updateSessionRules) return;
  const cleanReferer = extractValidHttpUrl(referer);
  let cleanOrigin = null;
  if (origin) {
    const parsedOrigin = extractValidHttpUrl(origin);
    if (parsedOrigin) {
      try {
        cleanOrigin = new URL(parsedOrigin).origin;
      } catch (e) {}
    }
  }
  if (!cleanReferer && !cleanOrigin) return;

  const list = Array.isArray(urls) ? urls : [urls];
  const targets = new Map();
  for (const rawUrl of list) {
    const prefix = getHeaderRulePrefix(rawUrl);
    if (prefix && !targets.has(prefix.key)) {
      targets.set(prefix.key, prefix);
    }
  }
  if (targets.size === 0) return;

  await enqueueHeaderRuleTask(async () => {
    await syncHeaderRulesState();

    const removeRuleIds = [];
    const addRules = [];

    for (const [key, prefix] of targets.entries()) {
      const existing = headerRulesByPrefix.get(key);
      if (existing && existing.referer === cleanReferer && existing.origin === cleanOrigin) {
        continue;
      }

      if (existing) {
        removeRuleIds.push(existing.ruleId);
        headerRulesByPrefix.delete(key);
      }

      while (headerRulesByPrefix.size >= HEADER_RULE_MAX_COUNT) {
        const oldestKey = headerRulesByPrefix.keys().next().value;
        const oldest = headerRulesByPrefix.get(oldestKey);
        if (oldest) removeRuleIds.push(oldest.ruleId);
        headerRulesByPrefix.delete(oldestKey);
      }

      const ruleId = nextHeaderRuleId++;
      if (nextHeaderRuleId >= HEADER_RULE_ID_MIN + 10000) {
        nextHeaderRuleId = HEADER_RULE_ID_MIN;
      }

      const requestHeaders = [];
      if (cleanReferer) {
        requestHeaders.push({ header: 'Referer', operation: 'set', value: cleanReferer });
      }
      if (cleanOrigin) {
        requestHeaders.push({ header: 'Origin', operation: 'set', value: cleanOrigin });
      }

      addRules.push({
        id: ruleId,
        priority: prefix.priority,
        action: {
          type: 'modifyHeaders',
          requestHeaders
        },
        condition: {
          urlFilter: prefix.urlFilter,
          initiatorDomains: [chrome.runtime.id],
          resourceTypes: ['xmlhttprequest', 'media', 'other']
        }
      });

      headerRulesByPrefix.set(key, { ruleId, referer: cleanReferer, origin: cleanOrigin });
    }

    if (removeRuleIds.length > 0 || addRules.length > 0) {
      try {
        await chrome.declarativeNetRequest.updateSessionRules({
          removeRuleIds,
          addRules
        });
      } catch (e) {
        console.warn('Header rule update failed:', e);
      }
    }
  });
}

// Mặc định mở Popup Modal khi click vào icon extension; Thanh Bên chỉ mở khi người dùng bấm nút
if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false })
    .catch((error) => console.error('SidePanel behavior error:', error));
}

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false })
      .catch((error) => console.error('SidePanel behavior error:', error));
  }
});

// ================== Quản lý tiến trình tải nền (Offscreen Worker + chrome.downloads) ==================
const JOBS_STORAGE_KEY = 'download_jobs';
const ACTIVE_JOB_STATUSES = new Set(['preparing', 'downloading', 'muxing', 'saving', 'paused']);
const downloadJobs = new Map();
let jobsLoaded = false;
let creatingOffscreenPromise = null;
let directProgressTimer = null;
let offscreenIdleTimer = null;
const lastDirectBytesByJob = new Map();

async function ensureJobsLoaded() {
  if (jobsLoaded) return;
  jobsLoaded = true;
  try {
    const data = await storage.get(JOBS_STORAGE_KEY);
    const list = Array.isArray(data[JOBS_STORAGE_KEY]) ? data[JOBS_STORAGE_KEY] : [];
    for (const job of list) {
      if (job && job.jobId) {
        downloadJobs.set(job.jobId, job);
      }
    }
  } catch (e) {}
}

function getSortedJobs() {
  return [...downloadJobs.values()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

async function persistAndBroadcastJobs() {
  const jobs = getSortedJobs().slice(0, 30);
  // Giữ gọn tối đa 30 tác vụ gần nhất
  if (downloadJobs.size > 30) {
    const keepIds = new Set(jobs.map((j) => j.jobId));
    for (const id of [...downloadJobs.keys()]) {
      if (!keepIds.has(id)) downloadJobs.delete(id);
    }
  }
  try {
    await storage.set({ [JOBS_STORAGE_KEY]: jobs });
  } catch (e) {}
  chrome.runtime.sendMessage({ action: 'downloadJobsUpdated', jobs }).catch(() => {});
  notifyAllTabsJobsProgress(jobs);
}

function notifyAllTabsJobsProgress(jobs) {
  try {
    const compact = jobs
      .filter((j) => ACTIVE_JOB_STATUSES.has(j.status) || Date.now() - (j.updatedAt || 0) < 4000)
      .map((j) => ({
        jobId: j.jobId,
        linkId: j.linkId,
        status: j.status,
        percent: j.percent || 0
      }));
    if (compact.length === 0) return;
    chrome.tabs.query({}, (tabs) => {
      if (!Array.isArray(tabs)) return;
      for (const tab of tabs) {
        if (tab && tab.id >= 0) {
          chrome.tabs.sendMessage(tab.id, { action: 'overlayJobsUpdated', jobs: compact }).catch(() => {});
        }
      }
    });
  } catch (e) {}
}

async function hasOffscreenDocument() {
  if (!chrome.offscreen) return false;
  if (chrome.runtime.getContexts) {
    try {
      const contexts = await chrome.runtime.getContexts({
        contextTypes: ['OFFSCREEN_DOCUMENT'],
        documentUrls: [chrome.runtime.getURL('offscreen.html')]
      });
      return contexts.length > 0;
    } catch (e) {}
  }
  return false;
}

async function ensureOffscreenDocument() {
  if (offscreenIdleTimer) {
    clearTimeout(offscreenIdleTimer);
    offscreenIdleTimer = null;
  }
  if (await hasOffscreenDocument()) return;
  if (creatingOffscreenPromise) {
    await creatingOffscreenPromise;
    return;
  }
  creatingOffscreenPromise = chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['BLOBS'],
    justification: 'Tải và đóng gói video nền không mở tab mới.'
  }).catch((err) => {
    // Bỏ qua nếu đã được tạo trước đó
    if (!/single offscreen/i.test(String(err && err.message))) {
      throw err;
    }
  }).finally(() => {
    creatingOffscreenPromise = null;
  });
  await creatingOffscreenPromise;
}

function scheduleCloseOffscreenIfIdle() {
  if (offscreenIdleTimer) clearTimeout(offscreenIdleTimer);
  offscreenIdleTimer = setTimeout(async () => {
    offscreenIdleTimer = null;
    await ensureJobsLoaded();
    const hasActiveHls = [...downloadJobs.values()].some(
      (j) => !j.isDirect && ACTIVE_JOB_STATUSES.has(j.status)
    );
    if (hasActiveHls) return;
    if (!(await hasOffscreenDocument())) return;
    try {
      const ping = await chrome.runtime.sendMessage({ target: 'offscreen', action: 'pingOffscreen' });
      if (ping && (ping.activeCount > 0 || ping.blobCount > 0)) {
        scheduleCloseOffscreenIfIdle();
        return;
      }
    } catch (e) {}
    try {
      await chrome.offscreen.closeDocument();
    } catch (e) {}
  }, 15000);
}

function ensureDirectProgressPolling() {
  if (directProgressTimer) return;
  directProgressTimer = setInterval(async () => {
    await ensureJobsLoaded();
    const activeDirect = [...downloadJobs.values()].filter(
      (j) => j.isDirect && j.downloadId !== undefined && j.status === 'downloading'
    );
    if (activeDirect.length === 0) {
      clearInterval(directProgressTimer);
      directProgressTimer = null;
      return;
    }

    let changed = false;
    const now = Date.now();
    for (const job of activeDirect) {
      const items = await new Promise((resolve) => {
        chrome.downloads.search({ id: job.downloadId }, (res) => resolve(res || []));
      });
      const dl = items[0];
      if (!dl) continue;

      const bytes = dl.bytesReceived || 0;
      const total = dl.totalBytes > 0 ? dl.totalBytes : (job.totalBytes || 0);
      const prev = lastDirectBytesByJob.get(job.jobId) || { bytes: 0, time: now };
      const dt = Math.max(0.25, (now - prev.time) / 1000);
      const speedMBs = Math.max(0, ((bytes - prev.bytes) / (1024 * 1024)) / dt);
      lastDirectBytesByJob.set(job.jobId, { bytes, time: now });

      let etaText = '--:--';
      if (total > 0 && speedMBs > 0.01) {
        const remSec = Math.max(0, Math.round((total - bytes) / (speedMBs * 1024 * 1024)));
        etaText = `${Math.floor(remSec / 60)}:${String(remSec % 60).padStart(2, '0')}`;
      }

      if (dl.state === 'complete') {
        job.status = 'completed';
        job.percent = 100;
        job.downloadedBytes = total || bytes;
        job.speedMBs = 0;
        job.etaText = '00:00';
        lastDirectBytesByJob.delete(job.jobId);
      } else if (dl.state === 'interrupted') {
        job.status = dl.error === 'USER_CANCELED' ? 'cancelled' : 'error';
        job.error = dl.error === 'USER_CANCELED' ? '' : (dl.error || 'Tải bị gián đoạn');
        job.speedMBs = 0;
        lastDirectBytesByJob.delete(job.jobId);
      } else if (dl.paused) {
        job.status = 'paused';
        job.speedMBs = 0;
      } else {
        job.downloadedBytes = bytes;
        job.totalBytes = total;
        job.percent = total > 0 ? Math.min(99, Math.round((bytes / total) * 100)) : 0;
        job.speedMBs = Number(speedMBs.toFixed(2));
        job.etaText = etaText;
      }
      job.updatedAt = now;
      changed = true;
    }

    if (changed) {
      await persistAndBroadcastJobs();
    }
  }, 800);
}

if (chrome.downloads && chrome.downloads.onChanged) {
  chrome.downloads.onChanged.addListener(async (delta) => {
    if (!delta || delta.id === undefined) return;
    await ensureJobsLoaded();
    const job = [...downloadJobs.values()].find((j) => j.downloadId === delta.id);
    if (!job) return;

    let changed = false;
    if (delta.state && delta.state.current === 'complete') {
      job.status = 'completed';
      job.percent = 100;
      job.speedMBs = 0;
      job.etaText = '00:00';
      job.updatedAt = Date.now();
      lastDirectBytesByJob.delete(job.jobId);
      changed = true;
      if (!job.isDirect) {
        chrome.runtime.sendMessage({ target: 'offscreen', action: 'revokeBlob', jobId: job.jobId }).catch(() => {});
        scheduleCloseOffscreenIfIdle();
      }
    } else if (delta.state && delta.state.current === 'interrupted') {
      const reason = delta.error && delta.error.current;
      job.status = reason === 'USER_CANCELED' ? 'cancelled' : 'error';
      job.error = reason === 'USER_CANCELED' ? '' : (reason || 'Tải bị gián đoạn');
      job.speedMBs = 0;
      job.updatedAt = Date.now();
      lastDirectBytesByJob.delete(job.jobId);
      changed = true;
      if (!job.isDirect) {
        chrome.runtime.sendMessage({ target: 'offscreen', action: 'revokeBlob', jobId: job.jobId }).catch(() => {});
        scheduleCloseOffscreenIfIdle();
      }
    } else if (delta.paused && typeof delta.paused.current === 'boolean') {
      job.status = delta.paused.current ? 'paused' : 'downloading';
      if (delta.paused.current) job.speedMBs = 0;
      job.updatedAt = Date.now();
      changed = true;
    }

    if (changed) {
      await persistAndBroadcastJobs();
    }
  });
}

async function startDirectDownloadJob(item) {
  await ensureJobsLoaded();
  const targetUrl = cleanDirectDownloadUrl(item.url);
  const ext = item.extension || '.mp4';
  const rawBase = sanitizeFileBase((item.title || 'video').replace(/\.(mp4|webm|mov|mkv|ogv|m3u8?|mpd)$/i, ''));
  const filename = `${rawBase}${ext}`;
  const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  await ensureStreamHeaders([targetUrl], item.referer, item.origin);

  const downloadRes = await new Promise((resolve) => {
    chrome.downloads.download({ url: targetUrl, filename, saveAs: false }, (downloadId) => {
      if (chrome.runtime.lastError) {
        resolve({ success: false, error: chrome.runtime.lastError.message });
      } else {
        resolve({ success: true, downloadId });
      }
    });
  });

  if (!downloadRes.success) {
    return downloadRes;
  }

  const now = Date.now();
  const job = {
    jobId,
    linkId: item.id || null,
    title: rawBase,
    format: item.format || 'MP4',
    isDirect: true,
    status: 'downloading',
    percent: 0,
    done: 0,
    total: 0,
    downloadedBytes: 0,
    totalBytes: item.contentLength || 0,
    speedMBs: 0,
    etaText: '--:--',
    filename,
    downloadId: downloadRes.downloadId,
    createdAt: now,
    updatedAt: now
  };
  downloadJobs.set(jobId, job);
  lastDirectBytesByJob.set(jobId, { bytes: 0, time: now });
  await persistAndBroadcastJobs();
  ensureDirectProgressPolling();
  return { success: true, jobId, downloadId: downloadRes.downloadId };
}

async function startHlsWorkerJob({ item, variantUrl, audioUrl }) {
  await ensureJobsLoaded();
  const targetUrl = variantUrl || item.url;
  const rawBase = sanitizeFileBase((item.title || 'video').replace(/\.(mp4|webm|mov|mkv|ogv|m3u8?|mpd)$/i, ''));
  const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = Date.now();

  await ensureStreamHeaders([targetUrl, audioUrl].filter(Boolean), item.referer, item.origin);

  const job = {
    jobId,
    linkId: item.id || null,
    title: rawBase,
    format: item.format || 'HLS (M3U8)',
    isDirect: false,
    status: 'preparing',
    percent: 0,
    done: 0,
    total: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    speedMBs: 0,
    etaText: '--:--',
    filename: `${rawBase}.mp4`,
    targetUrl,
    audioUrl: audioUrl || null,
    referer: item.referer || null,
    origin: item.origin || null,
    createdAt: now,
    updatedAt: now
  };

  downloadJobs.set(jobId, job);
  await persistAndBroadcastJobs();

  await ensureOffscreenDocument();
  chrome.runtime.sendMessage({
    target: 'offscreen',
    action: 'startHlsJob',
    job: {
      jobId,
      title: rawBase,
      targetUrl,
      audioUrl: audioUrl || null,
      referer: item.referer || null,
      origin: item.origin || null
    }
  }).catch(async (err) => {
    job.status = 'error';
    job.error = err && err.message ? err.message : 'Không thể khởi chạy tác vụ nền';
    job.updatedAt = Date.now();
    await persistAndBroadcastJobs();
  });

  return { success: true, jobId };
}

function isStreamingUrl(url, resourceType) {
  if (!url) return false;
  if (resourceType && IGNORED_RESOURCE_TYPES.has(resourceType)) {
    return false;
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }

    const pathname = parsed.pathname.toLowerCase();

    // Loại trừ file tĩnh, ảnh, tracking pixel, segment hoặc phụ đề/audio rời
    if (NON_VIDEO_PATH_EXT_RE.test(pathname)) {
      return false;
    }

    // Chỉ chấp nhận .m3u8 / .m3u / .mpd nằm trong đường dẫn chính
    return /\.(m3u8?|mpd)($|\/|;)/i.test(pathname);
  } catch (e) {
    return false;
  }
}

function getNormalizedStreamKey(url) {
  try {
    const parsed = new URL(url);
    parsed.hash = '';

    const keptParams = [];
    for (const [key, value] of parsed.searchParams.entries()) {
      const lowerKey = key.toLowerCase();
      if (VOLATILE_QUERY_PARAMS.has(lowerKey) || lowerKey.startsWith('utm_')) {
        continue;
      }
      keptParams.push([key, value]);
    }
    keptParams.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));

    const query = keptParams.length > 0
      ? '?' + keptParams.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')
      : '';

    return `${parsed.protocol}//${parsed.host.toLowerCase()}${parsed.pathname}${query}`;
  } catch (e) {
    return url;
  }
}

function getNormalizedDirectKey(url) {
  try {
    const parsed = new URL(url);
    parsed.hash = '';

    const keptParams = [];
    for (const [key, value] of parsed.searchParams.entries()) {
      const lowerKey = key.toLowerCase();
      if (DIRECT_VOLATILE_QUERY_PARAMS.has(lowerKey) || lowerKey.startsWith('utm_')) {
        continue;
      }
      keptParams.push([key, value]);
    }
    keptParams.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));

    const query = keptParams.length > 0
      ? '?' + keptParams.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')
      : '';

    // Với googlevideo, host rrX---sn-... thay đổi theo load balancer nên chuẩn hóa theo path + id/itag/mime
    const host = parsed.host.toLowerCase();
    const isGoogleVideo = host.endsWith('.googlevideo.com') && parsed.pathname === '/videoplayback';
    if (isGoogleVideo) {
      const id = parsed.searchParams.get('id') || '';
      const itag = parsed.searchParams.get('itag') || '';
      const mime = parsed.searchParams.get('mime') || '';
      return `googlevideo://${id}/${itag}/${mime}`;
    }

    return `${parsed.protocol}//${host}${parsed.pathname}${query}`;
  } catch (e) {
    return url;
  }
}

function cleanDirectDownloadUrl(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.host.toLowerCase();
    if (host.endsWith('.googlevideo.com') && parsed.pathname === '/videoplayback') {
      parsed.searchParams.delete('range');
      parsed.searchParams.delete('rn');
      parsed.searchParams.delete('rbuf');
      parsed.searchParams.delete('ump');
      parsed.searchParams.delete('srfvp');
      parsed.searchParams.delete('alr');
      return parsed.href;
    }
    return url;
  } catch (e) {
    return url;
  }
}

function getFormatType(url) {
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    if (/\.mpd($|\/|;)/i.test(pathname)) return 'DASH (MPD)';
  } catch (e) {
    if (url.toLowerCase().includes('.mpd')) return 'DASH (MPD)';
  }
  return 'HLS (M3U8)';
}

function getDirectFormatInfo(contentType, url) {
  const mime = (contentType || '').toLowerCase();
  let format = 'MP4';
  let extension = '.mp4';

  if (mime.includes('webm') || /\.webm(\/|$|\?)/i.test(url)) {
    format = 'WEBM';
    extension = '.webm';
  } else if (mime.includes('quicktime') || /\.mov(\/|$|\?)/i.test(url)) {
    format = 'MOV';
    extension = '.mov';
  } else if (mime.includes('matroska') || /\.mkv(\/|$|\?)/i.test(url)) {
    format = 'MKV';
    extension = '.mkv';
  } else if (mime.includes('ogg') || /\.ogv(\/|$|\?)/i.test(url)) {
    format = 'OGV';
    extension = '.ogv';
  }

  let qualityLabel = '';
  try {
    const itag = new URL(url).searchParams.get('itag');
    if (itag && ITAG_QUALITY_MAP[itag]) {
      qualityLabel = ITAG_QUALITY_MAP[itag];
    }
  } catch (e) {}

  return { format, extension, qualityLabel };
}

function getFileNameFromUrl(url) {
  try {
    const parsed = new URL(url);
    const parts = parsed.pathname.split('/').filter(Boolean);
    const lastPart = parts.length > 0 ? parts[parts.length - 1] : 'video.m3u8';
    return decodeURIComponent(lastPart);
  } catch (e) {
    return 'stream.m3u8';
  }
}

const GENERIC_MEDIA_BASE_RE = /^(output|index|playlist|master|file|video|stream|media|manifest|main|hls|play|watch|raw|movie|clip|source|default|auto|hd|sd|ld|fhd|uhd|chunklist.*|prog_index.*|playlist[_-].*|index[_-].*|master[_-].*|output[_-].*|video[_-].*|stream[_-].*|\d{3,4}p|4k|2k|\d{3,4}x\d{3,4}|[0-9a-f_-]{6,}|\d+)$/i;
const USELESS_PAGE_TITLE_RE = /^(new tab|thẻ mới|loading\.{0,3}|đang tải\.{0,3}|video player|player|untitled|about:blank|https?:\/\/\S+|[\w.-]+\.[a-z]{2,10})$/i;

function sanitizeFileBase(name) {
  return (name || 'video')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'video';
}

function cleanPageTitle(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let t = raw.replace(/\s+/g, ' ').trim();
  if (!t || USELESS_PAGE_TITLE_RE.test(t)) return '';
  // Cắt bỏ hậu tố tên website ngắn ở cuối (VD: "Tên video | TenSite.com")
  const sepMatch = t.match(/^(.{8,}?)\s+(?:\||–|—|-)\s+([^|–—-]{2,40})$/);
  if (sepMatch) {
    t = sepMatch[1].trim();
  }
  if (!t || USELESS_PAGE_TITLE_RE.test(t)) return '';
  return t.slice(0, 160);
}

function isGenericMediaName(rawName) {
  if (!rawName || typeof rawName !== 'string') return true;
  const base = rawName.replace(/\.(m3u8?|mpd|mp4|webm|mov|mkv|ogv)(\?.*)?$/i, '').trim();
  if (!base || base.length < 3) return true;
  return GENERIC_MEDIA_BASE_RE.test(base);
}

async function resolveBestVideoTitle(tabId, rawUrlName, extension, qualityLabel, preferPageTitle = true) {
  let pageTitle = pageTitleByTab.get(tabId) || '';
  if (!pageTitle) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab && tab.title) {
        pageTitle = cleanPageTitle(tab.title);
      }
    } catch (e) {}
  }

  const cleanUrlBase = (rawUrlName || '').replace(/\.(m3u8?|mpd|mp4|webm|mov|mkv|ogv)(\?.*)?$/i, '').trim();
  const hasGoodUrlName = Boolean(cleanUrlBase) && !isGenericMediaName(rawUrlName);

  let base = '';
  let isFallback = false;

  if (preferPageTitle && pageTitle) {
    base = pageTitle;
  } else if (hasGoodUrlName) {
    base = cleanUrlBase;
  } else if (pageTitle) {
    base = pageTitle;
  } else if (cleanUrlBase) {
    base = cleanUrlBase;
    isFallback = true;
  } else {
    base = 'video';
    isFallback = true;
  }

  if (qualityLabel && !base.includes(qualityLabel)) {
    return { title: `${base} (${qualityLabel})`, titleIsFallback: isFallback };
  }
  return { title: base, titleIsFallback: isFallback };
}

async function updateTabLinksTitle(tabId, rawTitle) {
  const cleaned = cleanPageTitle(rawTitle);
  if (!cleaned) return;
  pageTitleByTab.set(tabId, cleaned);

  await enqueueTabTask(tabId, async () => {
    const key = `tab_${tabId}`;
    const links = await getTabLinks(tabId);
    if (links.length === 0) return;

    let updated = false;
    for (const item of links) {
      const shouldReplace = item.titleIsFallback || isGenericMediaName(item.title);
      if (!shouldReplace) continue;
      const nextTitle = item.qualityLabel && !cleaned.includes(item.qualityLabel)
        ? `${cleaned} (${item.qualityLabel})`
        : cleaned;
      if (item.title !== nextTitle) {
        item.title = nextTitle;
        item.titleIsFallback = false;
        updated = true;
      }
    }

    if (updated) {
      await storage.set({ [key]: links });
      chrome.runtime.sendMessage({ action: 'linksUpdated', tabId, links }).catch(() => {});
      notifyTabFrames(tabId, links);
    }
  });
}

function getHeaderValue(headers, targetName) {
  if (!Array.isArray(headers)) return null;
  const lower = targetName.toLowerCase();
  for (const h of headers) {
    if ((h.name || '').toLowerCase() === lower) {
      return h.value || null;
    }
  }
  return null;
}

function parseTotalSizeFromHeaders(headers) {
  const contentRange = getHeaderValue(headers, 'content-range');
  if (contentRange) {
    const m = contentRange.match(/\/(\d+)\s*$/);
    if (m) {
      const total = parseInt(m[1], 10);
      if (Number.isFinite(total) && total > 0) return total;
    }
  }
  const contentLength = getHeaderValue(headers, 'content-length');
  if (contentLength) {
    const len = parseInt(contentLength, 10);
    if (Number.isFinite(len) && len > 0) return len;
  }
  return 0;
}

function analyzePlaylistText(text, baseUrl, format) {
  if (!text || typeof text !== 'string') {
    return { valid: false };
  }

  if (format === 'DASH (MPD)') {
    if (!/<MPD[\s>]/i.test(text)) {
      return { valid: false };
    }
    const hasVideoSet = /<AdaptationSet[^>]+(contentType=["']video["']|mimeType=["']video\/)/i.test(text)
      || /<Representation[^>]+mimeType=["']video\//i.test(text);
    const hasOnlyNonVideoSet = /<AdaptationSet[^>]+(contentType=["'](audio|text)["']|mimeType=["'](audio|text)\/)/i.test(text)
      && !hasVideoSet;
    if (hasOnlyNonVideoSet) {
      return { valid: false };
    }
    return { valid: true, isMaster: false, variantKeys: [], nonVideoKeys: [] };
  }

  if (!text.includes('#EXTM3U')) {
    return { valid: false };
  }

  const lines = text.split('\n');
  const isMaster = text.includes('#EXT-X-STREAM-INF');

  if (isMaster) {
    const variantKeys = [];
    const nonVideoKeys = [];
    let hasVideoVariant = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('#EXT-X-MEDIA:')) {
        const typeMatch = line.match(/TYPE=(AUDIO|SUBTITLES|CLOSED-CAPTIONS)/i);
        const uriMatch = line.match(/URI=["']([^"']+)["']/i);
        if (typeMatch && uriMatch) {
          try {
            const absUri = new URL(uriMatch[1], baseUrl).href;
            nonVideoKeys.push(getNormalizedStreamKey(absUri));
          } catch (e) {}
        }
      } else if (line.startsWith('#EXT-X-STREAM-INF')) {
        const codecsMatch = line.match(/CODECS=["']([^"']+)["']/i);
        const hasRes = /RESOLUTION=\d+x\d+/i.test(line);
        const isAudioOnlyCodec = codecsMatch
          && !hasRes
          && /^(mp4a|ac-3|ec-3|opus|vorbis|flac|mp3)(\.[^,"']+)?$/i.test(codecsMatch[1].trim());

        for (let j = i + 1; j < lines.length; j++) {
          const nextLine = lines[j].trim();
          if (nextLine && !nextLine.startsWith('#')) {
            try {
              const absVarUrl = new URL(nextLine, baseUrl).href;
              const varKey = getNormalizedStreamKey(absVarUrl);
              if (isAudioOnlyCodec) {
                nonVideoKeys.push(varKey);
              } else {
                hasVideoVariant = true;
                variantKeys.push(varKey);
              }
            } catch (e) {}
            i = j;
            break;
          }
        }
      }
    }

    if (!hasVideoVariant && nonVideoKeys.length > 0) {
      return { valid: false };
    }

    return { valid: true, isMaster: true, variantKeys, nonVideoKeys };
  }

  const segmentUrls = [];
  let initUrl = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXT-X-MAP')) {
      const mapMatch = line.match(/URI=["']([^"']+)["']/i);
      if (mapMatch) {
        initUrl = mapMatch[1];
      }
    } else if (line.startsWith('#EXTINF:')) {
      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j].trim();
        if (nextLine && !nextLine.startsWith('#')) {
          segmentUrls.push(nextLine);
          i = j;
          break;
        }
      }
    }
  }

  if (segmentUrls.length === 0) {
    return { valid: false };
  }

  const allNonVideoSegments = segmentUrls.every((seg) => AUDIO_OR_SUB_EXT_RE.test(seg));
  if (allNonVideoSegments) {
    return { valid: false };
  }

  if (initUrl && AUDIO_OR_SUB_EXT_RE.test(initUrl) && NON_VIDEO_FILENAME_RE.test(baseUrl)) {
    return { valid: false };
  }

  return { valid: true, isMaster: false, variantKeys: [], nonVideoKeys: [] };
}

async function validateStreamUrl(url, format) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(url, {
      credentials: 'include',
      signal: controller.signal
    });
    clearTimeout(timer);

    if (res.status === 404 || res.status === 410 || res.status >= 500) {
      return { valid: false };
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (NON_VIDEO_MIME_RE.test(contentType)) {
      return { valid: false };
    }

    if (!res.ok) {
      return {
        valid: !NON_VIDEO_FILENAME_RE.test(getFileNameFromUrl(url)),
        isMaster: false,
        variantKeys: [],
        nonVideoKeys: []
      };
    }

    const text = await res.text();
    return analyzePlaylistText(text, url, format);
  } catch (err) {
    return {
      valid: !NON_VIDEO_FILENAME_RE.test(getFileNameFromUrl(url)),
      isMaster: false,
      variantKeys: [],
      nonVideoKeys: []
    };
  }
}

function updateBadge(tabId, count) {
  if (tabId < 0) return;
  const text = count > 0 ? String(count) : '';
  chrome.action.setBadgeText({ tabId, text });
  chrome.action.setBadgeBackgroundColor({
    tabId,
    color: count > 0 ? '#10B981' : '#6B7280'
  });
}

async function getTabLinks(tabId) {
  const key = `tab_${tabId}`;
  const data = await storage.get(key);
  return Array.isArray(data[key]) ? data[key] : [];
}

function markIgnoredKeys(tabId, keys) {
  if (!keys || keys.length === 0) return;
  let set = ignoredKeysByTab.get(tabId);
  if (!set) {
    set = new Set();
    ignoredKeysByTab.set(tabId, set);
  }
  keys.forEach((k) => set.add(k));
}

function isIgnoredKey(tabId, normalizedKey) {
  const set = ignoredKeysByTab.get(tabId);
  return set ? set.has(normalizedKey) : false;
}

function notifyTabFrames(tabId, links) {
  if (tabId < 0) return;
  try {
    chrome.tabs.sendMessage(tabId, { action: 'streamLinksChanged', links }).catch(() => {});
  } catch (e) {}
}

function parseHlsAttrList(attrStr) {
  const attrs = {};
  const re = /([A-Z0-9-]+)=("([^"]*)"|[^,]*)/gi;
  let m;
  while ((m = re.exec(attrStr)) !== null) {
    attrs[m[1].toUpperCase()] = m[3] !== undefined ? m[3] : m[2];
  }
  return attrs;
}

function formatShortDuration(totalSeconds, isLive) {
  if (isLive) return 'Live';
  if (!totalSeconds || totalSeconds <= 0) return '';
  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

async function fetchPlaylistSummary(url, referer, origin) {
  if (referer || origin) {
    await ensureStreamHeaders([url], referer, origin);
  }
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) return { ok: false, status: res.status };
  const text = await res.text();
  if (!text.includes('#EXTM3U')) return { ok: false };

  const lines = text.split('\n');
  if (text.includes('#EXT-X-STREAM-INF')) {
    const audioGroups = new Map();
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line.startsWith('#EXT-X-MEDIA:')) continue;
      const attrs = parseHlsAttrList(line.slice('#EXT-X-MEDIA:'.length));
      if ((attrs.TYPE || '').toUpperCase() === 'AUDIO' && attrs['GROUP-ID'] && attrs.URI) {
        try {
          const absAudio = new URL(attrs.URI, url).href;
          const groupId = attrs['GROUP-ID'];
          const isDef = (attrs.DEFAULT || '').toUpperCase() === 'YES' || (attrs.AUTOSELECT || '').toUpperCase() === 'YES';
          const cur = audioGroups.get(groupId);
          if (!cur || (isDef && !cur.isDef)) {
            audioGroups.set(groupId, { url: absAudio, isDef });
          }
        } catch (e) {}
      }
    }

    const variants = [];
    const seen = new Set();
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line.startsWith('#EXT-X-STREAM-INF:')) continue;
      const attrs = parseHlsAttrList(line.slice('#EXT-X-STREAM-INF:'.length));
      const resStr = attrs.RESOLUTION && /^\d+x\d+$/i.test(attrs.RESOLUTION) ? attrs.RESOLUTION : '';
      const bw = attrs.BANDWIDTH ? parseInt(attrs.BANDWIDTH, 10) : 0;
      const codecs = attrs.CODECS || '';
      const isAudioOnly = codecs && !resStr && /^(mp4a|ac-3|ec-3|opus|vorbis|flac|mp3)(\.[^,"']+)?$/i.test(codecs.trim());
      const audioEntry = attrs.AUDIO ? audioGroups.get(attrs.AUDIO) : null;

      for (let j = i + 1; j < lines.length; j++) {
        const nextLine = lines[j].trim();
        if (nextLine && !nextLine.startsWith('#')) {
          i = j;
          if (!isAudioOnly) {
            try {
              const absUrl = new URL(nextLine, url).href;
              if (!seen.has(absUrl)) {
                seen.add(absUrl);
                const hMatch = resStr.match(/^\d+x(\d+)$/i);
                const label = hMatch ? `${hMatch[1]}p` : (resStr || 'Tự động');
                variants.push({
                  label,
                  res: resStr || 'Tự động',
                  bw: Number.isFinite(bw) ? bw : 0,
                  url: absUrl,
                  audioUrl: audioEntry ? audioEntry.url : null
                });
              }
            } catch (e) {}
          }
          break;
        }
      }
    }
    variants.sort((a, b) => b.bw - a.bw);
    return { ok: true, isMaster: true, variants, durationStr: '' };
  }

  let totalSeconds = 0;
  let segCount = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith('#EXTINF:')) {
      const m = line.match(/#EXTINF:([\d.]+)/);
      if (m) totalSeconds += parseFloat(m[1]);
      segCount++;
    }
  }
  const isVod = /#EXT-X-PLAYLIST-TYPE:\s*VOD/i.test(text);
  const isLive = segCount > 0 && !text.includes('#EXT-X-ENDLIST') && !isVod;
  return {
    ok: true,
    isMaster: false,
    variants: [],
    durationStr: formatShortDuration(totalSeconds, isLive),
    totalSegments: segCount,
    isLive
  };
}

async function addLinkToTab(tabId, url, initiator, timeStamp, headerInfo = {}, frameId = 0) {
  const normalizedKey = getNormalizedStreamKey(url);
  if (isIgnoredKey(tabId, normalizedKey)) {
    return;
  }

  let inFlight = inFlightKeysByTab.get(tabId);
  if (!inFlight) {
    inFlight = new Set();
    inFlightKeysByTab.set(tabId, inFlight);
  }
  if (inFlight.has(normalizedKey)) {
    return;
  }
  inFlight.add(normalizedKey);

  try {
    const referer = headerInfo.referer || null;
    const origin = headerInfo.origin || null;

    if (referer || origin) {
      await ensureStreamHeaders([url], referer, origin);
    }

    const format = getFormatType(url);
    const analysis = await validateStreamUrl(url, format);

    if (!analysis.valid) {
      markIgnoredKeys(tabId, [normalizedKey]);
      return;
    }

    if (analysis.nonVideoKeys && analysis.nonVideoKeys.length > 0) {
      markIgnoredKeys(tabId, analysis.nonVideoKeys);
    }

    await enqueueTabTask(tabId, async () => {
      if (isIgnoredKey(tabId, normalizedKey)) return;

      const key = `tab_${tabId}`;
      let links = await getTabLinks(tabId);

      const parentMaster = links.find(
        (item) => Array.isArray(item.variantKeys) && item.variantKeys.includes(normalizedKey)
      );
      if (parentMaster) {
        return;
      }

      const existingIdx = links.findIndex(
        (item) => (item.normalizedKey || getNormalizedStreamKey(item.url)) === normalizedKey
      );

      const timeStr = new Date(timeStamp || Date.now()).toLocaleTimeString();

      if (existingIdx !== -1) {
        const existing = links[existingIdx];
        const changed = existing.url !== url
          || existing.referer !== referer
          || existing.origin !== origin
          || (existing.frameId === undefined && Number.isInteger(frameId));
        if (changed) {
          existing.url = url;
          existing.referer = referer || existing.referer || null;
          existing.origin = origin || existing.origin || null;
          if (Number.isInteger(frameId)) existing.frameId = frameId;
          existing.time = timeStr;
          await storage.set({ [key]: links });
          chrome.runtime.sendMessage({ action: 'linksUpdated', tabId, links }).catch(() => {});
          notifyTabFrames(tabId, links);
        }
        return;
      }

      if (analysis.nonVideoKeys && analysis.nonVideoKeys.length > 0) {
        const nonVideoSet = new Set(analysis.nonVideoKeys);
        links = links.filter(
          (item) => !nonVideoSet.has(item.normalizedKey || getNormalizedStreamKey(item.url))
        );
      }

      if (analysis.isMaster && analysis.variantKeys && analysis.variantKeys.length > 0) {
        const variantSet = new Set(analysis.variantKeys);
        links = links.filter(
          (item) => !variantSet.has(item.normalizedKey || getNormalizedStreamKey(item.url))
        );
      }

      const rawName = getFileNameFromUrl(url);
      const { title, titleIsFallback } = await resolveBestVideoTitle(tabId, rawName, '.mp4', '', true);
      const newLinkItem = {
        id: Date.now() + Math.random().toString(36).substring(2, 6),
        url,
        normalizedKey,
        title,
        titleIsFallback,
        format,
        isDirect: false,
        isMaster: Boolean(analysis.isMaster),
        variantKeys: analysis.variantKeys || [],
        referer,
        origin,
        frameId: Number.isInteger(frameId) ? frameId : 0,
        initiator: initiator || 'Unknown',
        time: timeStr
      };

      links.push(newLinkItem);
      await storage.set({ [key]: links });
      updateBadge(tabId, links.length);

      chrome.runtime.sendMessage({
        action: 'newLinkCaptured',
        tabId,
        item: newLinkItem,
        links
      }).catch(() => {});
      notifyTabFrames(tabId, links);
    });
  } finally {
    inFlight.delete(normalizedKey);
  }
}

async function addDirectVideoToTab(tabId, url, initiator, timeStamp, meta = {}, frameId = 0) {
  const normalizedKey = getNormalizedDirectKey(url);
  if (isIgnoredKey(tabId, normalizedKey)) {
    return;
  }

  const downloadUrl = cleanDirectDownloadUrl(url);
  const { format, extension, qualityLabel } = getDirectFormatInfo(meta.contentType, url);
  const referer = meta.referer || null;
  const origin = meta.origin || null;
  const contentLength = meta.contentLength || 0;

  let rawUrlName = '';
  let isGoogleVideo = false;
  try {
    const parsed = new URL(url);
    isGoogleVideo = parsed.host.toLowerCase().endsWith('.googlevideo.com') && parsed.pathname === '/videoplayback';
    rawUrlName = isGoogleVideo ? '' : getFileNameFromUrl(url);
  } catch (e) {}

  const { title, titleIsFallback } = await resolveBestVideoTitle(
    tabId,
    rawUrlName,
    extension,
    qualityLabel,
    isGoogleVideo || isGenericMediaName(rawUrlName)
  );

  await enqueueTabTask(tabId, async () => {
    if (isIgnoredKey(tabId, normalizedKey)) return;

    const key = `tab_${tabId}`;
    const links = await getTabLinks(tabId);
    const existingIdx = links.findIndex((item) => item.normalizedKey === normalizedKey);
    const timeStr = new Date(timeStamp || Date.now()).toLocaleTimeString();

    if (existingIdx !== -1) {
      const existing = links[existingIdx];
      const nextSize = Math.max(existing.contentLength || 0, contentLength);
      if (existing.url !== downloadUrl || existing.contentLength !== nextSize) {
        existing.url = downloadUrl;
        existing.contentLength = nextSize;
        existing.referer = referer || existing.referer || null;
        existing.origin = origin || existing.origin || null;
        if (Number.isInteger(frameId)) existing.frameId = frameId;
        existing.time = timeStr;
        await storage.set({ [key]: links });
        chrome.runtime.sendMessage({ action: 'linksUpdated', tabId, links }).catch(() => {});
        notifyTabFrames(tabId, links);
      }
      return;
    }

    const newLinkItem = {
      id: Date.now() + Math.random().toString(36).substring(2, 6),
      url: downloadUrl,
      normalizedKey,
      title,
      titleIsFallback,
      format,
      extension,
      qualityLabel,
      contentLength,
      isDirect: true,
      isMaster: false,
      variantKeys: [],
      referer,
      origin,
      frameId: Number.isInteger(frameId) ? frameId : 0,
      initiator: initiator || 'Unknown',
      time: timeStr
    };

    links.push(newLinkItem);
    await storage.set({ [key]: links });
    updateBadge(tabId, links.length);

    chrome.runtime.sendMessage({
      action: 'newLinkCaptured',
      tabId,
      item: newLinkItem,
      links
    }).catch(() => {});
    notifyTabFrames(tabId, links);
  });
}

async function clearTabLinks(tabId) {
  ignoredKeysByTab.delete(tabId);
  inFlightKeysByTab.delete(tabId);
  pageTitleByTab.delete(tabId);
  await enqueueTabTask(tabId, async () => {
    const key = `tab_${tabId}`;
    await storage.remove(key);
    updateBadge(tabId, 0);
    notifyTabFrames(tabId, []);
  });
}

async function removeLinkFromTab(tabId, linkId) {
  await enqueueTabTask(tabId, async () => {
    const key = `tab_${tabId}`;
    const links = await getTabLinks(tabId);
    const target = links.find((item) => item.id === linkId);
    if (target) {
      markIgnoredKeys(tabId, [target.normalizedKey || getNormalizedStreamKey(target.url)]);
    }
    const filtered = links.filter((item) => item.id !== linkId);
    await storage.set({ [key]: filtered });
    updateBadge(tabId, filtered.length);
    chrome.runtime.sendMessage({ action: 'linksUpdated', tabId, links: filtered }).catch(() => {});
    notifyTabFrames(tabId, filtered);
  });
}

function trackRequestHeaders(requestId, headerInfo) {
  if (requestHeadersById.size > 500) {
    const firstKey = requestHeadersById.keys().next().value;
    requestHeadersById.delete(firstKey);
  }
  requestHeadersById.set(requestId, headerInfo);
}

// Lắng nghe header gửi đi để giữ Referer/Origin chính xác cho HLS/DASH và video MP4 trực tiếp
chrome.webRequest.onBeforeSendHeaders.addListener(
  (details) => {
    const { tabId, frameId, url, initiator, timeStamp, type, requestId } = details;
    if (tabId < 0 || isOwnExtensionRequest(initiator)) return;

    const headerInfo = extractHeadersFromRequest(details);
    trackRequestHeaders(requestId, headerInfo);

    if (isStreamingUrl(url, type)) {
      addLinkToTab(tabId, url, initiator, timeStamp, headerInfo, frameId);
    }
  },
  { urls: ['<all_urls>'] },
  ['requestHeaders', 'extraHeaders']
);

// Bắt video MP4/WebM/MOV/MKV trực tiếp (bao gồm luồng không có đuôi file như /videoplayback)
chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    const { tabId, frameId, url, initiator, timeStamp, type, requestId, statusCode, responseHeaders } = details;
    const headerInfo = requestHeadersById.get(requestId) || {};
    requestHeadersById.delete(requestId);

    if (tabId < 0 || isOwnExtensionRequest(initiator)) return;
    if (statusCode !== 200 && statusCode !== 206) return;
    if (type !== 'media' && type !== 'xmlhttprequest' && type !== 'other') return;

    const contentType = getHeaderValue(responseHeaders, 'content-type') || '';
    if (!DIRECT_VIDEO_MIME_RE.test(contentType)) return;

    // Loại trừ file phụ đề/audio hoặc segment fMP4 rời (.m4s)
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      if (/\.(m4s|m4a|ts)(\/|$)/i.test(parsed.pathname)) return;
    } catch (e) {
      return;
    }

    const totalSize = parseTotalSizeFromHeaders(responseHeaders);
    const hasKnownVideoHint = DIRECT_VIDEO_PATH_EXT_RE.test(url) || /\/videoplayback(\?|$)/i.test(url);

    // Nếu biết dung lượng thì lọc các clip quá nhỏ; nếu không biết dung lượng thì yêu cầu URL có dấu hiệu video rõ
    if (totalSize > 0 && totalSize < DIRECT_VIDEO_MIN_BYTES) return;
    if (totalSize === 0 && !hasKnownVideoHint) return;

    addDirectVideoToTab(tabId, url, initiator, timeStamp, {
      contentType,
      contentLength: totalSize,
      referer: headerInfo.referer || null,
      origin: headerInfo.origin || null
    }, frameId);
  },
  { urls: ['<all_urls>'] },
  ['responseHeaders']
);

chrome.webRequest.onCompleted.addListener(
  (details) => requestHeadersById.delete(details.requestId),
  { urls: ['<all_urls>'] }
);

chrome.webRequest.onErrorOccurred.addListener(
  (details) => requestHeadersById.delete(details.requestId),
  { urls: ['<all_urls>'] }
);

// Khi người dùng chuyển hướng trang mới trên tab đó, reset danh sách link; khi có tiêu đề mới thì cập nhật tên video
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status === 'loading' && changeInfo.url) {
    await clearTabLinks(tabId);
    return;
  }
  if (changeInfo.title) {
    await updateTabLinksTitle(tabId, changeInfo.title);
  }
});

// Khi đóng tab, dọn dẹp bộ nhớ
chrome.tabs.onRemoved.addListener(async (tabId) => {
  await clearTabLinks(tabId);
});

// Xử lý tin nhắn từ Side Panel / Popup / Downloader
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'reportPageTitle' && message.title) {
    const tabId = sender && sender.tab ? sender.tab.id : -1;
    if (tabId >= 0) {
      updateTabLinksTitle(tabId, message.title)
        .then(() => sendResponse({ success: true }))
        .catch(() => sendResponse({ success: false }));
      return true;
    }
    sendResponse({ success: false });
    return false;
  }

  if (message.action === 'getLinks') {
    getTabLinks(message.tabId).then((links) => {
      sendResponse({ links });
    });
    return true;
  }

  if (message.action === 'getLinksForFrame') {
    const tabId = sender && sender.tab ? sender.tab.id : -1;
    const frameId = sender && Number.isInteger(sender.frameId) ? sender.frameId : 0;
    if (tabId < 0) {
      sendResponse({ links: [], frameId });
      return false;
    }
    getTabLinks(tabId).then((links) => {
      const frameLinks = links.filter((item) => item.frameId === frameId);
      sendResponse({
        links: frameLinks.length > 0 ? frameLinks : links,
        hasExactFrameMatch: frameLinks.length > 0,
        frameId
      });
    });
    return true;
  }

  if (message.action === 'getPlaylistSummary' && message.url) {
    fetchPlaylistSummary(message.url, message.referer || null, message.origin || null)
      .then((summary) => sendResponse(summary))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.action === 'openDownloaderTab' && message.item && message.item.url) {
    startHlsWorkerJob({
      item: message.item,
      variantUrl: message.variantUrl || null,
      audioUrl: message.audioUrl || null
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ success: false, error: err && err.message ? err.message : 'Lỗi tải video' }));
    return true;
  }

  if (message.action === 'startDownloadJob' && message.item && message.item.url) {
    const item = message.item;
    const starter = item.isDirect
      ? startDirectDownloadJob(item)
      : startHlsWorkerJob({
          item,
          variantUrl: message.variantUrl || null,
          audioUrl: message.audioUrl || null
        });
    starter
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ success: false, error: err && err.message ? err.message : 'Lỗi tải video' }));
    return true;
  }

  if (message.action === 'getDownloadJobs') {
    ensureJobsLoaded().then(() => {
      sendResponse({ jobs: getSortedJobs() });
    });
    return true;
  }

  if (message.action === 'workerJobUpdate' && message.jobId) {
    ensureJobsLoaded().then(async () => {
      const job = downloadJobs.get(message.jobId);
      if (!job) return;
      const fields = ['status', 'percent', 'done', 'total', 'downloadedBytes', 'speedMBs', 'etaText', 'error', 'filename'];
      for (const f of fields) {
        if (message[f] !== undefined) job[f] = message[f];
      }
      job.updatedAt = Date.now();
      await persistAndBroadcastJobs();
      if (job.status === 'error' || job.status === 'cancelled') {
        scheduleCloseOffscreenIfIdle();
      }
    });
    return false;
  }

  if (message.action === 'workerSaveBlob' && message.jobId && message.blobUrl) {
    ensureJobsLoaded().then(async () => {
      const job = downloadJobs.get(message.jobId);
      if (!job) return;
      const filename = message.filename || job.filename || 'video.mp4';
      chrome.downloads.download({
        url: message.blobUrl,
        filename,
        saveAs: false
      }, async (downloadId) => {
        if (chrome.runtime.lastError) {
          job.status = 'error';
          job.error = chrome.runtime.lastError.message;
          job.updatedAt = Date.now();
          await persistAndBroadcastJobs();
          chrome.runtime.sendMessage({ target: 'offscreen', action: 'revokeBlob', jobId: job.jobId }).catch(() => {});
          scheduleCloseOffscreenIfIdle();
          return;
        }
        job.downloadId = downloadId;
        job.filename = filename;
        if (message.totalBytes) job.downloadedBytes = message.totalBytes;
        job.updatedAt = Date.now();
        await persistAndBroadcastJobs();
      });
    });
    return false;
  }

  if (message.action === 'pauseDownloadJob' && message.jobId) {
    ensureJobsLoaded().then(async () => {
      const job = downloadJobs.get(message.jobId);
      if (!job) return sendResponse({ success: false });
      if (job.isDirect && job.downloadId !== undefined) {
        chrome.downloads.pause(job.downloadId, () => sendResponse({ success: !chrome.runtime.lastError }));
      } else {
        chrome.runtime.sendMessage({ target: 'offscreen', action: 'pauseJob', jobId: job.jobId }).catch(() => {});
        job.status = 'paused';
        job.speedMBs = 0;
        job.updatedAt = Date.now();
        await persistAndBroadcastJobs();
        sendResponse({ success: true });
      }
    });
    return true;
  }

  if (message.action === 'resumeDownloadJob' && message.jobId) {
    ensureJobsLoaded().then(async () => {
      const job = downloadJobs.get(message.jobId);
      if (!job) return sendResponse({ success: false });
      if (job.isDirect && job.downloadId !== undefined) {
        chrome.downloads.resume(job.downloadId, () => sendResponse({ success: !chrome.runtime.lastError }));
      } else {
        chrome.runtime.sendMessage({ target: 'offscreen', action: 'resumeJob', jobId: job.jobId }).catch(() => {});
        job.status = 'downloading';
        job.updatedAt = Date.now();
        await persistAndBroadcastJobs();
        sendResponse({ success: true });
      }
    });
    return true;
  }

  if (message.action === 'cancelDownloadJob' && message.jobId) {
    ensureJobsLoaded().then(async () => {
      const job = downloadJobs.get(message.jobId);
      if (!job) return sendResponse({ success: false });
      if (job.isDirect && job.downloadId !== undefined) {
        chrome.downloads.cancel(job.downloadId, async () => {
          job.status = 'cancelled';
          job.speedMBs = 0;
          job.updatedAt = Date.now();
          await persistAndBroadcastJobs();
          sendResponse({ success: true });
        });
      } else {
        chrome.runtime.sendMessage({ target: 'offscreen', action: 'cancelJob', jobId: job.jobId }).catch(() => {});
        job.status = 'cancelled';
        job.speedMBs = 0;
        job.updatedAt = Date.now();
        await persistAndBroadcastJobs();
        scheduleCloseOffscreenIfIdle();
        sendResponse({ success: true });
      }
    });
    return true;
  }

  if (message.action === 'removeDownloadJob' && message.jobId) {
    ensureJobsLoaded().then(async () => {
      downloadJobs.delete(message.jobId);
      lastDirectBytesByJob.delete(message.jobId);
      await persistAndBroadcastJobs();
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.action === 'clearFinishedJobs') {
    ensureJobsLoaded().then(async () => {
      for (const [id, job] of [...downloadJobs.entries()]) {
        if (!ACTIVE_JOB_STATUSES.has(job.status)) {
          downloadJobs.delete(id);
          lastDirectBytesByJob.delete(id);
        }
      }
      await persistAndBroadcastJobs();
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.action === 'clearLinks') {
    clearTabLinks(message.tabId).then(() => {
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.action === 'removeInvalidLink') {
    removeLinkFromTab(message.tabId, message.linkId).then(() => {
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.action === 'ensureStreamHeaders') {
    ensureStreamHeaders(message.urls || [], message.referer, message.origin)
      .then(() => sendResponse({ success: true }))
      .catch(() => sendResponse({ success: false }));
    return true;
  }

  if (message.action === 'downloadDirect' && message.item && message.item.url) {
    startDirectDownloadJob(message.item)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ success: false, error: err ? err.message : 'Lỗi tải video' }));
    return true;
  }

  if (message.action === 'setPageLinks' && Array.isArray(message.items)) {
    const tabId = sender && sender.tab ? sender.tab.id : -1;
    if (tabId >= 0) {
      const frameId = sender && Number.isInteger(sender.frameId) ? sender.frameId : 0;
      const key = `tab_${tabId}`;
      const timeStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      (async () => {
        const data = await storage.get(key);
        const existing = Array.isArray(data[key]) ? data[key] : [];
        const kept = existing.filter((x) => !x || x.fromPageExtractor !== true);
        const mapped = message.items
          .filter((it) => it && it.url && it.category !== 'sub')
          .map((it) => ({
            id: it.id || `pg-${Math.random().toString(36).slice(2, 9)}`,
            url: it.url,
            audioUrl: it.audioUrl || '',
            type: it.type || 'mp4',
            format: it.format || (it.type === 'hls' ? 'HLS' : (it.category === 'audio' ? 'AUDIO' : 'MP4')),
            category: it.category || 'video',
            tier: it.tier || 'HD',
            quality: it.quality || '',
            qualityLabel: it.qualityLabel || (it.sizeLabel ? `${it.tier} ${it.quality}` : it.tier),
            contentLength: Number(it.contentLength || it.size || 0),
            sizeLabel: it.sizeLabel || '',
            ext: it.ext || (it.type === 'hls' ? '.m3u8' : '.mp4'),
            title: it.title || message.title || 'Video',
            filename: it.filename || '',
            referer: it.referer || (sender.tab && sender.tab.url) || '',
            isDirect: it.isDirect !== undefined ? it.isDirect : it.type !== 'hls',
            useNativeMulti: it.useNativeMulti !== undefined ? it.useNativeMulti : it.type !== 'hls',
            frameId,
            time: timeStr,
            fromPageExtractor: true
          }));
        const merged = [...mapped, ...kept].slice(0, 60);
        await storage.set({ [key]: merged });
        updateBadge(tabId, merged.length);
        chrome.runtime.sendMessage({ action: 'linksUpdated', tabId, links: merged }).catch(() => {});
        sendResponse({ success: true, count: mapped.length });
      })();
      return true;
    }
    sendResponse({ success: false });
    return false;
  }

  if (message.action === 'crbMultiDownload' && message.url) {
    const qs = new URLSearchParams({
      auto: '1',
      url: String(message.url),
      name: String(message.filename || ''),
      ref: String(message.referer || ''),
      conns: String(message.connections || 16)
    });
    if (message.audioUrl) qs.set('audio', String(message.audioUrl));
    chrome.tabs.create({ url: `chrome://downloads/?${qs.toString()}` }, () => {
      sendResponse({ success: true });
    });
    return true;
  }
});
