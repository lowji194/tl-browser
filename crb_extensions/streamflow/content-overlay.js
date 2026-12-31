// content-overlay.js - Thanh tải nổi ngay trên đầu video (Shadow DOM cô lập, hỗ trợ iframe)
(function () {
  'use strict';

  if (window.__STREAMFLOW_PRO_OVERLAY_LOADED__) return;
  window.__STREAMFLOW_PRO_OVERLAY_LOADED__ = true;

  const MIN_VIDEO_WIDTH = 200;
  const MIN_VIDEO_HEIGHT = 120;
  const BAR_GAP = 8;
  const BAR_EST_HEIGHT = 36;
  const HIDE_DELAY_MS = 2200;
  const PEEK_DURATION_MS = 4500;

  let currentLinks = [];
  let myFrameId = null;
  let activeVideo = null;
  let hoveredVideo = null;
  let isPointerInBar = false;
  let isMenuOpen = false;
  let hideTimer = null;
  let peekTimer = null;
  let rafId = 0;
  let lastLinkIdsSig = '';

  const dismissedVideos = new WeakSet();
  const observedVideos = new WeakSet();
  const playlistCache = new Map();
  let knownLinks = [];

  // Tạo Shadow DOM cô lập để CSS trang web không phá giao diện
  const host = document.createElement('div');
  host.setAttribute('data-sfp-overlay', '1');
  host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none;';

  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host { all: initial; }
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
      .sfp-root {
        position: fixed;
        top: 0;
        left: 0;
        z-index: 2147483647;
        pointer-events: none;
        opacity: 0;
        transform: translateY(-4px);
        transition: opacity 0.16s ease, transform 0.16s ease;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 6px;
      }
      .sfp-root.visible {
        opacity: 1;
        transform: translateY(0);
        pointer-events: auto;
      }
      .sfp-pill {
        display: flex;
        align-items: center;
        height: 32px;
        background: #181b22;
        border: 1px solid #363c4a;
        border-radius: 999px;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.36);
        overflow: hidden;
        color: #f3f4f6;
        font-size: 12px;
        line-height: 1;
        user-select: none;
      }
      .sfp-btn-main {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 100%;
        padding: 0 11px 0 10px;
        background: #059669;
        color: #ffffff;
        border: none;
        cursor: pointer;
        font-weight: 600;
        font-size: 12px;
        white-space: nowrap;
        transition: background 0.12s ease;
      }
      .sfp-btn-main:hover { background: #047857; }
      .sfp-btn-main:disabled { opacity: 0.72; cursor: wait; }
      .sfp-meta {
        padding: 0 8px;
        font-size: 11px;
        font-weight: 600;
        color: #cbd5e1;
        white-space: nowrap;
        max-width: 150px;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .sfp-badge {
        display: inline-flex;
        align-items: center;
        padding: 2px 5px;
        border-radius: 4px;
        font-size: 9.5px;
        font-weight: 800;
        margin-right: 5px;
        letter-spacing: 0.2px;
      }
      .sfp-badge-mp4 { background: #581c87; color: #e9d5ff; }
      .sfp-badge-hls { background: #065f46; color: #6ee7b7; }
      .sfp-badge-dash { background: #1e3a8a; color: #93c5fd; }
      .sfp-icon-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 26px;
        height: 100%;
        background: transparent;
        border: none;
        border-left: 1px solid rgba(148, 163, 184, 0.2);
        color: #cbd5e1;
        cursor: pointer;
        font-size: 12px;
        transition: background 0.15s ease, color 0.15s ease;
      }
      .sfp-icon-btn:hover { background: rgba(51, 65, 85, 0.85); color: #ffffff; }
      .sfp-close:hover { background: rgba(185, 28, 28, 0.85); color: #ffffff; }
      .sfp-menu {
        display: none;
        min-width: 230px;
        max-width: 320px;
        max-height: 240px;
        overflow-y: auto;
        background: rgba(15, 23, 42, 0.96);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        border: 1px solid rgba(148, 163, 184, 0.3);
        border-radius: 10px;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
        padding: 5px;
      }
      .sfp-menu.open { display: flex; flex-direction: column; gap: 3px; }
      .sfp-menu-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        width: 100%;
        padding: 7px 9px;
        border: none;
        border-radius: 7px;
        background: transparent;
        color: #f1f5f9;
        cursor: pointer;
        text-align: left;
        font-size: 12px;
        transition: background 0.12s ease;
      }
      .sfp-menu-item:hover { background: rgba(56, 189, 248, 0.18); }
      .sfp-menu-left {
        display: flex;
        align-items: center;
        min-width: 0;
        overflow: hidden;
      }
      .sfp-menu-title {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        font-weight: 600;
      }
      .sfp-menu-sub {
        font-size: 11px;
        color: #94a3b8;
        white-space: nowrap;
        flex-shrink: 0;
      }
      .sfp-menu-empty {
        padding: 8px;
        font-size: 11px;
        color: #94a3b8;
        text-align: center;
      }
      .sfp-toast {
        display: none;
        padding: 4px 10px;
        border-radius: 999px;
        background: rgba(6, 78, 59, 0.95);
        border: 1px solid #10b981;
        color: #d1fae5;
        font-size: 11px;
        font-weight: 600;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
      }
      .sfp-toast.error {
        background: rgba(127, 29, 29, 0.95);
        border-color: #f87171;
        color: #fee2e2;
      }
      .sfp-toast.show { display: inline-block; }
    </style>
    <div class="sfp-root" id="sfpRoot">
      <div class="sfp-pill">
        <button class="sfp-btn-main" id="sfpDownloadBtn" type="button" title="Tải video">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
            <polyline points="7 10 12 15 17 10"></polyline>
            <line x1="12" y1="15" x2="12" y2="3"></line>
          </svg>
          <span id="sfpBtnLabel">Tải về</span>
        </button>
        <span class="sfp-meta" id="sfpMeta"></span>
        <button class="sfp-icon-btn" id="sfpMenuBtn" type="button" title="Chọn chất lượng / luồng" style="display:none;">▾</button>
        <button class="sfp-icon-btn sfp-close" id="sfpCloseBtn" type="button" title="Ẩn thanh này">×</button>
      </div>
      <div class="sfp-menu" id="sfpMenu"></div>
      <div class="sfp-toast" id="sfpToast"></div>
    </div>
  `;

  const rootEl = shadow.getElementById('sfpRoot');
  const dlBtn = shadow.getElementById('sfpDownloadBtn');
  const btnLabel = shadow.getElementById('sfpBtnLabel');
  const metaEl = shadow.getElementById('sfpMeta');
  const menuBtn = shadow.getElementById('sfpMenuBtn');
  const closeBtn = shadow.getElementById('sfpCloseBtn');
  const menuEl = shadow.getElementById('sfpMenu');
  const toastEl = shadow.getElementById('sfpToast');

  let toastTimer = null;

  function ensureHostMounted() {
    const mountParent = document.fullscreenElement || document.documentElement;
    if (!mountParent) return;
    if (host.parentNode !== mountParent) {
      mountParent.appendChild(host);
    }
  }

  function formatSize(bytes) {
    if (!bytes || bytes <= 0) return '';
    const mb = bytes / (1024 * 1024);
    if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
    return `${mb.toFixed(1)} MB`;
  }

  function getBadgeInfo(item) {
    if (item.isDirect) return { label: item.format || 'MP4', cls: 'sfp-badge-mp4' };
    if ((item.format || '').includes('DASH')) return { label: 'DASH', cls: 'sfp-badge-dash' };
    return { label: 'HLS', cls: 'sfp-badge-hls' };
  }

  function getOptionList() {
    const options = [];
    for (const item of currentLinks) {
      if (item.isDirect) {
        const subParts = [];
        if (item.qualityLabel) subParts.push(item.qualityLabel);
        const sz = formatSize(item.contentLength);
        if (sz) subParts.push(sz);
        options.push({
          key: item.id,
          item,
          variantUrl: null,
          audioUrl: null,
          label: item.qualityLabel || item.format || 'MP4',
          sub: sz || 'Trực tiếp',
          badge: getBadgeInfo(item),
          sortScore: item.qualityLabel === '1080p' ? 1080 : item.qualityLabel === '720p' ? 720 : item.qualityLabel === '480p' ? 480 : item.qualityLabel === '360p' ? 360 : 500
        });
        continue;
      }

      const summary = playlistCache.get(item.url);
      if (summary && summary.ok && summary.isMaster && Array.isArray(summary.variants) && summary.variants.length > 0) {
        for (const v of summary.variants) {
          const kbps = v.bw ? `${Math.round(v.bw / 1000)}k` : '';
          options.push({
            key: `${item.id}_${v.url}`,
            item,
            variantUrl: v.url,
            audioUrl: v.audioUrl || null,
            label: v.label || v.res || 'HLS',
            sub: kbps || v.res || 'HLS',
            badge: getBadgeInfo(item),
            sortScore: v.bw ? Math.round(v.bw / 1000) : 400
          });
        }
      } else {
        const dur = summary && summary.ok && summary.durationStr ? summary.durationStr : '';
        options.push({
          key: item.id,
          item,
          variantUrl: null,
          audioUrl: null,
          label: item.format === 'DASH (MPD)' ? 'DASH' : 'HLS',
          sub: dur || 'Tự động',
          badge: getBadgeInfo(item),
          sortScore: 450
        });
      }
    }
    return options;
  }

  function showToast(msg, isError) {
    toastEl.textContent = msg;
    toastEl.className = `sfp-toast show${isError ? ' error' : ''}`;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.className = 'sfp-toast';
    }, 2600);
  }

  function renderBarContent() {
    if (currentLinks.length === 0) {
      rootEl.classList.remove('visible');
      isMenuOpen = false;
      menuEl.classList.remove('open');
      return;
    }

    const options = getOptionList();
    const primary = options[0];
    if (!primary) return;

    const badge = primary.badge;
    metaEl.innerHTML = '';
    const b = document.createElement('span');
    b.className = `sfp-badge ${badge.cls}`;
    b.textContent = badge.label;
    metaEl.appendChild(b);

    const metaText = primary.item.isDirect
      ? (primary.item.qualityLabel || primary.sub)
      : (primary.sub && primary.sub !== 'Tự động' ? primary.sub : primary.label);
    metaEl.appendChild(document.createTextNode(metaText));

    menuBtn.style.display = options.length > 1 ? 'inline-flex' : 'none';

    menuEl.innerHTML = '';
    for (const opt of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sfp-menu-item';

      const left = document.createElement('span');
      left.className = 'sfp-menu-left';
      const mb = document.createElement('span');
      mb.className = `sfp-badge ${opt.badge.cls}`;
      mb.textContent = opt.badge.label;
      const title = document.createElement('span');
      title.className = 'sfp-menu-title';
      title.textContent = opt.label;
      left.appendChild(mb);
      left.appendChild(title);

      const sub = document.createElement('span');
      sub.className = 'sfp-menu-sub';
      sub.textContent = opt.sub;

      btn.appendChild(left);
      btn.appendChild(sub);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        isMenuOpen = false;
        menuEl.classList.remove('open');
        triggerDownload(opt);
      });
      menuEl.appendChild(btn);
    }
  }

  let pageExtractedLinks = [];

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.type !== 'crb-sfp:page-media') return;
    pageExtractedLinks = Array.isArray(ev.data.items) ? ev.data.items : [];
    if (pageExtractedLinks.length > 0) {
      applyLinks(pageExtractedLinks.concat(currentLinks.filter((x) => !x.useNativeMulti)), true, true);
    }
  });

  function triggerDownload(opt) {
    if (!opt || !opt.item) return;
    const item = opt.item;
    // Direct MP4 / WebM / YouTube formats go straight to CRBrowser's native
    // multi-connection IDM downloader (with pause/resume & ffmpeg merge).
    const isHls = item.type === 'hls' || /\.m3u8(\?|$)/i.test(item.url || '');
    if (!isHls && (item.useNativeMulti || /\.(mp4|webm|mov|mkv)(\?|$)/i.test(item.url || ''))) {
      chrome.runtime.sendMessage({
        action: 'crbMultiDownload',
        url: opt.variantUrl || item.url,
        audioUrl: opt.audioUrl || item.audioUrl || '',
        filename: item.filename || item.title || '',
        referer: item.referer || location.href,
        connections: 8
      }, () => {
        showToast('Đã gửi sang trình tải đa luồng');
      });
      return;
    }
    dlBtn.disabled = true;
    btnLabel.textContent = 'Đang gửi...';
    chrome.runtime.sendMessage({
      action: 'startDownloadJob',
      item: opt.item,
      variantUrl: opt.variantUrl || null,
      audioUrl: opt.audioUrl || null
    }, (res) => {
      dlBtn.disabled = false;
      if (res && res.success) {
        btnLabel.textContent = 'Đang tải...';
        showToast('Đang tải ngầm — mở tiện ích để xem tiến trình');
      } else {
        btnLabel.textContent = 'Tải về';
        showToast('Không thể bắt đầu tải', true);
      }
    });
  }

  function isVideoEligible(video) {
    if (!video || !video.isConnected) return false;
    if (dismissedVideos.has(video)) return false;
    const style = window.getComputedStyle(video);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
      return false;
    }
    const rect = video.getBoundingClientRect();
    if (rect.width < MIN_VIDEO_WIDTH || rect.height < MIN_VIDEO_HEIGHT) return false;
    if (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) {
      return false;
    }
    return true;
  }

  function getBestVisibleVideo() {
    if (hoveredVideo && isVideoEligible(hoveredVideo)) return hoveredVideo;
    const videos = document.querySelectorAll('video');
    let best = null;
    let bestArea = 0;
    for (const v of videos) {
      if (!isVideoEligible(v)) continue;
      const r = v.getBoundingClientRect();
      const area = r.width * r.height;
      if (area > bestArea) {
        bestArea = area;
        best = v;
      }
    }
    return best;
  }

  function positionForVideo(video) {
    if (!video || currentLinks.length === 0 || !isVideoEligible(video)) {
      rootEl.classList.remove('visible');
      return false;
    }
    ensureHostMounted();
    const rect = video.getBoundingClientRect();
    const barWidth = Math.max(160, rootEl.offsetWidth || 180);
    // Đặt ngay phía trên đầu video; nếu video chạm sát mép trên (như iframe toàn khung) thì ghim vào mép trên bên trong
    const desiredTop = rect.top >= BAR_EST_HEIGHT + BAR_GAP
      ? rect.top - BAR_EST_HEIGHT - BAR_GAP
      : rect.top + BAR_GAP;
    const clampedTop = Math.max(8, Math.min(window.innerHeight - BAR_EST_HEIGHT - 8, desiredTop));
    const clampedLeft = Math.max(8, Math.min(window.innerWidth - barWidth - 8, rect.left + 8));

    rootEl.style.top = `${Math.round(clampedTop)}px`;
    rootEl.style.left = `${Math.round(clampedLeft)}px`;
    return true;
  }

  function schedulePositionUpdate() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      if (!rootEl.classList.contains('visible')) return;
      const target = activeVideo && isVideoEligible(activeVideo) ? activeVideo : getBestVisibleVideo();
      if (!target) {
        rootEl.classList.remove('visible');
        return;
      }
      activeVideo = target;
      positionForVideo(target);
    });
  }

  function showForVideo(video, isPeek = false) {
    if (currentLinks.length === 0) return;
    const target = video && isVideoEligible(video) ? video : getBestVisibleVideo();
    if (!target) return;

    activeVideo = target;
    renderBarContent();
    if (!positionForVideo(target)) return;

    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    rootEl.classList.add('visible');

    if (isPeek) {
      if (peekTimer) clearTimeout(peekTimer);
      peekTimer = setTimeout(() => {
        if (!hoveredVideo && !isPointerInBar && !isMenuOpen) {
          rootEl.classList.remove('visible');
        }
      }, PEEK_DURATION_MS);
    }
  }

  function scheduleHide() {
    if (isPointerInBar || isMenuOpen || hoveredVideo) return;
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!isPointerInBar && !isMenuOpen && !hoveredVideo) {
        rootEl.classList.remove('visible');
      }
    }, HIDE_DELAY_MS);
  }

  function attachVideoListeners(video) {
    if (!video || observedVideos.has(video)) return;
    observedVideos.add(video);

    video.addEventListener('pointerenter', () => {
      hoveredVideo = video;
      if (currentLinks.length > 0 && isVideoEligible(video)) {
        showForVideo(video, false);
      } else {
        requestLinksFromBackground(true);
      }
    }, { passive: true });

    video.addEventListener('pointerleave', () => {
      if (hoveredVideo === video) hoveredVideo = null;
      scheduleHide();
    }, { passive: true });

    video.addEventListener('play', () => {
      if (currentLinks.length > 0 && isVideoEligible(video)) {
        showForVideo(video, true);
      } else {
        requestLinksFromBackground(true);
      }
    }, { passive: true });
  }

  function scanVideos() {
    const videos = document.querySelectorAll('video');
    videos.forEach(attachVideoListeners);
  }

  function fetchPlaylistSummariesForLinks(links) {
    for (const item of links) {
      if (item.isDirect || playlistCache.has(item.url)) continue;
      playlistCache.set(item.url, null);
      try {
        chrome.runtime.sendMessage(
          {
            action: 'getPlaylistSummary',
            url: item.url,
            referer: item.referer || null,
            origin: item.origin || null
          },
          (summary) => {
            if (summary && summary.ok) {
              playlistCache.set(item.url, summary);
              renderBarContent();
              schedulePositionUpdate();
            } else {
              playlistCache.delete(item.url);
            }
          }
        );
      } catch (e) {
        playlistCache.delete(item.url);
      }
    }
  }

  function applyLinks(allLinks, hasExactFrameMatch, peekIfNew) {
    knownLinks = Array.isArray(allLinks) ? allLinks : [];
    const filtered = (myFrameId !== null && hasExactFrameMatch)
      ? knownLinks.filter((item) => item.frameId === myFrameId)
      : knownLinks;

    const prevSig = lastLinkIdsSig;
    const nextSig = filtered.map((i) => `${i.id}:${i.contentLength || 0}`).join('|');
    currentLinks = filtered;
    lastLinkIdsSig = nextSig;

    if (currentLinks.length === 0) {
      rootEl.classList.remove('visible');
      return;
    }

    fetchPlaylistSummariesForLinks(currentLinks);
    renderBarContent();

    const hasNew = nextSig !== prevSig;
    const candidate = hoveredVideo && isVideoEligible(hoveredVideo) ? hoveredVideo : getBestVisibleVideo();
    if (candidate) {
      if (hoveredVideo) {
        showForVideo(candidate, false);
      } else if (peekIfNew || hasNew) {
        showForVideo(candidate, true);
      }
    }
  }

  function requestLinksFromBackground(peekIfFound) {
    try {
      chrome.runtime.sendMessage({ action: 'getLinksForFrame' }, (res) => {
        if (!res) return;
        if (Number.isInteger(res.frameId)) myFrameId = res.frameId;
        applyLinks(pageExtractedLinks.concat((res.links || []).filter((x) => !x.useNativeMulti)), Boolean(res.hasExactFrameMatch || pageExtractedLinks.length), peekIfFound);
      });
    } catch (e) {}
  }

  // Sự kiện tương tác trên thanh nổi
  rootEl.addEventListener('pointerenter', () => {
    isPointerInBar = true;
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
  });

  rootEl.addEventListener('pointerleave', () => {
    isPointerInBar = false;
    scheduleHide();
  });

  dlBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const options = getOptionList();
    if (options.length > 0) {
      triggerDownload(options[0]);
    }
  });

  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    isMenuOpen = !isMenuOpen;
    menuEl.classList.toggle('open', isMenuOpen);
    schedulePositionUpdate();
  });

  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (activeVideo) dismissedVideos.add(activeVideo);
    isMenuOpen = false;
    menuEl.classList.remove('open');
    rootEl.classList.remove('visible');
  });

  document.addEventListener('click', (e) => {
    if (isMenuOpen && e.target !== host) {
      isMenuOpen = false;
      menuEl.classList.remove('open');
    }
  }, { passive: true });

  // Hiện khi rê chuột vào vùng có video (hỗ trợ trường hợp player phủ lớp div trong suốt lên trên <video>)
  let lastMoveCheck = 0;
  document.addEventListener('pointermove', (e) => {
    if (currentLinks.length === 0) return;
    const now = Date.now();
    if (now - lastMoveCheck < 150) return;
    lastMoveCheck = now;

    const videos = document.querySelectorAll('video');
    let hit = null;
    for (const v of videos) {
      if (!isVideoEligible(v)) continue;
      const r = v.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        hit = v;
        break;
      }
    }
    if (hit) {
      hoveredVideo = hit;
      showForVideo(hit, false);
    } else if (hoveredVideo) {
      hoveredVideo = null;
      scheduleHide();
    }
  }, { passive: true });

  window.addEventListener('scroll', schedulePositionUpdate, { passive: true, capture: true });
  window.addEventListener('resize', schedulePositionUpdate, { passive: true });
  document.addEventListener('fullscreenchange', () => {
    ensureHostMounted();
    schedulePositionUpdate();
  });

  // Lắng nghe cập nhật thời gian thực từ background
  chrome.runtime.onMessage.addListener((message) => {
    if (!message) return;
    if (message.action === 'streamLinksChanged') {
      reportPageTitleIfTopFrame();
      requestLinksFromBackground(true);
      return;
    }
    if (message.action === 'overlayJobsUpdated' && Array.isArray(message.jobs)) {
      const linkIds = new Set(currentLinks.map((l) => l.id));
      const matched = message.jobs.find((j) => j.linkId && linkIds.has(j.linkId));
      if (!matched) return;
      if (matched.status === 'preparing') {
        btnLabel.textContent = 'Chuẩn bị...';
      } else if (matched.status === 'downloading') {
        btnLabel.textContent = `Đang tải ${matched.percent || 0}%`;
      } else if (matched.status === 'muxing' || matched.status === 'saving') {
        btnLabel.textContent = 'Đang lưu...';
      } else if (matched.status === 'paused') {
        btnLabel.textContent = 'Tạm dừng';
      } else if (matched.status === 'completed') {
        btnLabel.textContent = 'Hoàn tất!';
        setTimeout(() => { btnLabel.textContent = 'Tải về'; }, 2500);
      } else if (matched.status === 'error' || matched.status === 'cancelled') {
        btnLabel.textContent = 'Tải về';
      }
    }
  });

  // Theo dõi các thẻ <video> được chèn động (SPA / player load sau)
  const observer = new MutationObserver(() => {
    scanVideos();
    if (currentLinks.length > 0 && !activeVideo) {
      const candidate = getBestVisibleVideo();
      if (candidate) showForVideo(candidate, true);
    }
  });

  let lastReportedTitle = '';

  function reportPageTitleIfTopFrame() {
    if (window !== window.top) return;
    try {
      const og = document.querySelector('meta[property="og:title"]');
      const tw = document.querySelector('meta[name="twitter:title"]');
      const h1 = document.querySelector('h1');
      const candidates = [
        og && og.getAttribute('content'),
        tw && tw.getAttribute('content'),
        h1 && h1.textContent,
        document.title
      ];
      const best = candidates.map((s) => (s || '').replace(/\s+/g, ' ').trim()).find((s) => s.length >= 4);
      if (best && best !== lastReportedTitle) {
        lastReportedTitle = best;
        chrome.runtime.sendMessage({ action: 'reportPageTitle', title: best }, () => {});
      }
    } catch (e) {}
  }

  function start() {
    reportPageTitleIfTopFrame();
    scanVideos();
    requestLinksFromBackground(false);
    if (document.documentElement) {
      observer.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  start();
})();
