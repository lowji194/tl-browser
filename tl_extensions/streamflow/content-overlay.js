// content-overlay.js - Thanh ghim nổi phía trên video:
// [ × | ↓ Tải (menu VIDEO/AUDIO/PHỤ ĐỀ) | ⧉ PiP | ☾ Tắt đèn ]
(function () {
  'use strict';
  if (window.__STREAMFLOW_PRO_OVERLAY_LOADED__) return;
  window.__STREAMFLOW_PRO_OVERLAY_LOADED__ = true;

  const MIN_W = 200;
  const MIN_H = 120;
  const BAR_H = 34;
  const BAR_GAP = 6;
  const IS_TIKTOK = location.hostname.includes('tiktok.com');
  const IS_YOUTUBE = location.hostname.includes('youtube.com');

  let pageItems = [];
  let bgItems = [];
  let activeVideo = null;
  let menuOpen = false;
  let lightsOff = false;
  let lightsVideo = null;
  const dismissed = new WeakSet();

  const host = document.createElement('div');
  host.setAttribute('data-sfp-overlay', '1');
  host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host { all: initial; }
      * { box-sizing: border-box; font-family: "Segoe UI Variable Text", "Segoe UI", Roboto, Arial, sans-serif; }
      .lights-layer {
        position: fixed; inset: 0; pointer-events: none; display: none; z-index: 2147483645;
      }
      .lights-layer.on { display: block; }
      .l-mask {
        position: fixed; background: rgba(0, 0, 0, 0.90);
        pointer-events: auto; cursor: pointer;
      }
      .wrap {
        position: fixed; top: 0; left: 0; z-index: 2147483647; pointer-events: none;
        opacity: 0; transition: opacity 0.14s ease;
        display: flex; flex-direction: column; align-items: flex-start; gap: 6px;
      }
      .wrap.visible { opacity: 1; pointer-events: auto; }
      .wrap.menu-up { flex-direction: column-reverse; }
      .bar {
        display: flex; align-items: center; gap: 3px; height: 34px; padding: 3px 5px;
        background: #15171e; border: 1px solid rgba(255,255,255,0.14); border-radius: 9px;
        box-shadow: 0 6px 18px rgba(0,0,0,0.48);
      }
      .ib {
        width: 28px; height: 26px; border: 1px solid transparent; border-radius: 7px;
        background: transparent; color: #e5e7eb; cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center;
        transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
      }
      .ib:hover { background: #272b38; color: #fff; }
      .ib.dl {
        width: 26px; height: 26px; border-radius: 999px;
        background: #16a34a; color: #fff;
      }
      .ib.dl:hover { background: #15803d; }
      .ib.dl.empty { background: #3f4859; color: #cbd5e1; }
      .ib.pip:hover { background: rgba(96,138,255,0.2); color: #b9cdff; border-color: rgba(96,138,255,0.4); }
      .ib.lights.active {
        background: rgba(245,182,66,0.2); color: #ffd88a; border-color: rgba(245,182,66,0.52);
      }
      .ib svg { width: 15px; height: 15px; display: block; }
      .menu {
        display: none; flex-direction: column; min-width: 248px; max-width: 326px; max-height: 360px; overflow-y: auto;
        background: #fff; color: #111827; border: 1px solid #e2e5ea; border-radius: 10px;
        box-shadow: 0 12px 28px rgba(0,0,0,0.32); padding: 6px 0;
        scrollbar-width: thin; scrollbar-color: #cbd5e1 transparent;
      }
      .menu::-webkit-scrollbar { width: 6px; }
      .menu::-webkit-scrollbar-track { background: transparent; }
      .menu::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 999px; }
      .menu::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
      .menu.open { display: flex; }
      .m-head {
        display: flex; align-items: center; justify-content: space-between;
        padding: 6px 12px 8px; border-bottom: 1px solid #eef0f4;
        font-size: 13px; font-weight: 700; color: #111827;
      }
      .m-head button { border: none; background: transparent; color: #6b7280; cursor: pointer; font-size: 14px; padding: 2px 4px; }
      .m-sec {
        display: flex; align-items: center; gap: 6px;
        padding: 8px 12px 4px; font-size: 11px; font-weight: 700;
        color: #9ca3af; letter-spacing: 0.04em; text-transform: uppercase;
      }
      .m-row {
        width: 100%; border: none; background: transparent; cursor: pointer;
        display: grid; grid-template-columns: 1fr auto auto; gap: 10px; align-items: center;
        padding: 7px 12px; text-align: left; color: #111827; font-size: 12.5px;
      }
      .m-row:hover { background: #eff6ff; color: #1d4ed8; }
      .m-tier { font-weight: 600; }
      .m-q { color: #6b7280; font-size: 12px; font-variant-numeric: tabular-nums; }
      .m-ext { color: #6b7280; font-size: 11.5px; font-family: "Cascadia Mono", Consolas, monospace; min-width: 34px; text-align: right; }
      .m-empty { padding: 14px 12px; font-size: 12px; color: #6b7280; line-height: 1.45; }
      .toast {
        position: fixed; bottom: 18px; left: 50%; transform: translateX(-50%);
        background: #15171e; color: #fff; font-size: 12px; font-weight: 500;
        padding: 7px 14px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.14);
        box-shadow: 0 8px 20px rgba(0,0,0,0.38); display: none; z-index: 2147483647;
      }
      .toast.show { display: block; }
    </style>
    <div class="lights-layer" id="lights-layer">
      <div class="l-mask" id="lm-top"></div>
      <div class="l-mask" id="lm-bottom"></div>
      <div class="l-mask" id="lm-left"></div>
      <div class="l-mask" id="lm-right"></div>
    </div>
    <div class="wrap" id="wrap">
      <div class="bar">
        <button type="button" class="ib" id="btn-close" title="Ẩn thanh trên video này">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
        <button type="button" class="ib dl" id="btn-dl" title="Chọn tệp để tải xuống">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v11"/><polyline points="7 12 12 17 17 12"/></svg>
        </button>
        <button type="button" class="ib pip" id="btn-pip" title="Cửa sổ nổi PiP (Alt+P)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><rect x="11" y="11" width="8" height="6" rx="1" fill="currentColor"/></svg>
        </button>
        <button type="button" class="ib lights" id="btn-lights" title="Tắt đèn">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        </button>
      </div>
      <div class="menu" id="menu"></div>
    </div>
    <div class="toast" id="toast"></div>
  `;

  (document.documentElement || document.body).appendChild(host);
  const wrap = shadow.getElementById('wrap');
  const btnClose = shadow.getElementById('btn-close');
  const btnDl = shadow.getElementById('btn-dl');
  const btnPip = shadow.getElementById('btn-pip');
  const btnLights = shadow.getElementById('btn-lights');
  const menu = shadow.getElementById('menu');
  const toastEl = shadow.getElementById('toast');
  const lightsLayer = shadow.getElementById('lights-layer');
  const lmTop = shadow.getElementById('lm-top');
  const lmBottom = shadow.getElementById('lm-bottom');
  const lmLeft = shadow.getElementById('lm-left');
  const lmRight = shadow.getElementById('lm-right');

  const ICON_MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  const ICON_SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.remove('show'), 2200);
  }

  function setLightsOff(on, video = activeVideo) {
    lightsOff = Boolean(on && video && video.isConnected);
    lightsVideo = lightsOff ? video : null;
    lightsLayer.classList.toggle('on', lightsOff);
    btnLights.classList.toggle('active', lightsOff);
    btnLights.innerHTML = lightsOff ? ICON_SUN : ICON_MOON;
    btnLights.title = lightsOff ? 'Bật đèn (Esc)' : 'Tắt đèn';
    if (lightsOff) updateLightsMask(lightsVideo);
  }

  function updateLightsMask(video) {
    if (!lightsOff || !video || !video.isConnected || document.fullscreenElement) {
      if (lightsOff) setLightsOff(false);
      return;
    }
    const r = video.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const top = Math.max(0, Math.round(r.top));
    const left = Math.max(0, Math.round(r.left));
    const right = Math.min(vw, Math.round(r.right));
    const bottom = Math.min(vh, Math.round(r.bottom));
    lmTop.style.cssText = `top:0;left:0;width:${vw}px;height:${top}px;`;
    lmBottom.style.cssText = `top:${bottom}px;left:0;width:${vw}px;height:${Math.max(0, vh - bottom)}px;`;
    lmLeft.style.cssText = `top:${top}px;left:0;width:${left}px;height:${Math.max(0, bottom - top)}px;`;
    lmRight.style.cssText = `top:${top}px;left:${right}px;width:${Math.max(0, vw - right)}px;height:${Math.max(0, bottom - top)}px;`;
  }

  for (const m of [lmTop, lmBottom, lmLeft, lmRight]) {
    m.addEventListener('click', (e) => {
      e.stopPropagation();
      setLightsOff(false);
    });
  }

  function getMergedItems() {
    const out = [];
    const seen = new Set();
    for (const it of [...pageItems, ...bgItems]) {
      if (!it || !it.url) continue;
      const k = `${it.category || 'video'}:${it.url.slice(0, 120)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const isHls = it.type === 'hls' || /\.m3u8(\?|$)/i.test(it.url);
      out.push({
        ...it,
        category: it.category || 'video',
        tier: it.tier || (isHls ? 'Luồng HLS' : 'HD'),
        quality: it.quality || (isHls ? 'HLS' : 'MP4'),
        ext: it.ext || (isHls ? '.mp4' : (it.type ? `.${it.type}` : '.mp4')),
        useNativeMulti: it.useNativeMulti !== undefined ? it.useNativeMulti : !isHls
      });
    }
    return out;
  }

  function renderMenu() {
    const items = getMergedItems();
    menu.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'm-head';
    head.innerHTML = '<span style="display:inline-flex;align-items:center;gap:7px;"><svg width="18" height="18" viewBox="0 0 128 128" style="flex-shrink:0"><rect x="4" y="4" width="120" height="120" rx="28" fill="#2563eb"/><path d="M64 26v44" stroke="#fff" stroke-width="14" stroke-linecap="round"/><path d="M40 54l24 24 24-24" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/><path d="M32 96h64" stroke="#fff" stroke-width="12" stroke-linecap="round"/></svg><span>Chọn tệp để tải</span></span><button type="button" title="Đóng">✕</button>';
    head.querySelector('button').onclick = () => { menuOpen = false; menu.classList.remove('open'); };
    menu.appendChild(head);

    if (!items.length) {
      const e = document.createElement('div');
      e.className = 'm-empty';
      e.textContent = 'Chưa phát hiện tệp tải xuống. Hãy phát video vài giây rồi bấm lại.';
      menu.appendChild(e);
      return;
    }

    const groups = [
      { key: 'video', label: 'VIDEO' },
      { key: 'audio', label: 'AUDIO' },
      { key: 'sub', label: 'PHỤ ĐỀ' },
    ];
    for (const g of groups) {
      const rows = items.filter((x) => x.category === g.key);
      if (!rows.length) continue;
      const sec = document.createElement('div');
      sec.className = 'm-sec';
      sec.textContent = g.label;
      menu.appendChild(sec);
      for (const item of rows) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'm-row';
        const qText = item.sizeLabel ? `${item.quality} • ${item.sizeLabel}` : item.quality;
        btn.innerHTML = '<span class="m-tier"></span><span class="m-q"></span><span class="m-ext"></span>';
        btn.querySelector('.m-tier').textContent = item.tier;
        btn.querySelector('.m-q').textContent = qText;
        btn.querySelector('.m-ext').textContent = item.ext;
        btn.onclick = () => {
          menuOpen = false;
          menu.classList.remove('open');
          triggerDownload(item);
        };
        menu.appendChild(btn);
      }
    }
  }

  function triggerDownload(item) {
    const isHls = item.type === 'hls' || /\.m3u8(\?|$)/i.test(item.url || '');
    if (!isHls && (item.useNativeMulti || /\.(mp4|webm|mov|mkv|m4a|vtt)(\?|$)/i.test(item.url || ''))) {
      chrome.runtime.sendMessage({
        action: 'crbMultiDownload',
        url: item.url,
        audioUrl: item.audioUrl || '',
        filename: item.filename || item.title || '',
        referer: item.referer || location.href,
        connections: 16
      }, () => showToast('Đã gửi sang trình tải xuống'));
      return;
    }
    chrome.runtime.sendMessage({ action: 'startDownloadJob', item }, (res) => {
      if (res && res.success) showToast('Đang tải luồng video ngầm...');
      else showToast('Không bắt đầu được lượt tải');
    });
  }

  function findBestVideo() {
    const vids = [...document.querySelectorAll('video')].filter((v) => {
      if (!v.isConnected || dismissed.has(v)) return false;
      const st = getComputedStyle(v);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) === 0) return false;
      const r = v.getBoundingClientRect();
      return r.width >= MIN_W && r.height >= MIN_H && r.bottom > 40 && r.top < window.innerHeight - 40 && r.right > 40 && r.left < window.innerWidth - 40;
    });
    if (!vids.length) return null;
    if (IS_YOUTUBE) {
      const main = vids.find((v) => v.classList.contains('html5-main-video'));
      if (main) return main;
    }
    return vids.find((v) => !v.paused) || vids.sort((a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return (rb.width * rb.height) - (ra.width * ra.height);
    })[0];
  }

  function updatePosition() {
    if (IS_TIKTOK) {
      wrap.classList.remove('visible');
      if (lightsOff) setLightsOff(false);
      return;
    }
    const v = findBestVideo();
    if (!v) {
      activeVideo = null;
      wrap.classList.remove('visible');
      menuOpen = false;
      menu.classList.remove('open');
      if (lightsOff) setLightsOff(false);
      return;
    }
    activeVideo = v;
    const r = v.getBoundingClientRect();
    const isFs = Boolean(document.fullscreenElement);
    // Đặt thanh nổi PHÍA TRÊN video để không che nội dung; chỉ rơi vào trong khi sát mép trên hoặc toàn màn hình.
    const aboveSpace = r.top;
    const top = (!isFs && aboveSpace >= BAR_H + BAR_GAP + 6)
      ? r.top - BAR_H - BAR_GAP
      : Math.max(8, Math.min(window.innerHeight - 46, r.top + 8));
    const left = Math.max(8, Math.min(window.innerWidth - 150, r.left));
    wrap.style.top = `${Math.round(top)}px`;
    wrap.style.left = `${Math.round(left)}px`;
    wrap.classList.toggle('menu-up', window.innerHeight - (top + BAR_H) < 220 && top > 240);
    btnDl.classList.toggle('empty', getMergedItems().length === 0);
    wrap.classList.add('visible');
    if (lightsOff) updateLightsMask(v);
  }

  function pollBgLinks() {
    if (IS_TIKTOK) return;
    try {
      chrome.runtime.sendMessage({ action: 'getLinksForFrame' }, (res) => {
        if (res && Array.isArray(res.links)) {
          bgItems = res.links;
          if (menuOpen) renderMenu();
          btnDl.classList.toggle('empty', getMergedItems().length === 0);
        }
      });
    } catch {}
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || !ev.data || ev.data.type !== 'crb-sfp:page-media') return;
    pageItems = Array.isArray(ev.data.items) ? ev.data.items : [];
    try {
      chrome.runtime.sendMessage({
        action: 'setPageLinks',
        title: ev.data.title || '',
        items: pageItems
      }).catch(() => {});
    } catch {}
    if (menuOpen) renderMenu();
    updatePosition();
  });

  btnClose.onclick = (e) => {
    e.stopPropagation();
    if (activeVideo) dismissed.add(activeVideo);
    menuOpen = false;
    menu.classList.remove('open');
    setLightsOff(false);
    wrap.classList.remove('visible');
  };
  btnDl.onclick = (e) => {
    e.stopPropagation();
    if (!menuOpen) {
      window.postMessage({ type: 'crb-sfp:rescan' }, '*');
      pollBgLinks();
      renderMenu();
    }
    menuOpen = !menuOpen;
    menu.classList.toggle('open', menuOpen);
  };
  btnPip.onclick = (e) => {
    e.stopPropagation();
    menuOpen = false;
    menu.classList.remove('open');
    setLightsOff(false);
    window.dispatchEvent(new CustomEvent('crb:open-pip', { cancelable: true, detail: { video: activeVideo } }));
  };
  btnLights.onclick = (e) => {
    e.stopPropagation();
    menuOpen = false;
    menu.classList.remove('open');
    setLightsOff(!lightsOff, activeVideo);
  };

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (lightsOff) setLightsOff(false);
      if (menuOpen) { menuOpen = false; menu.classList.remove('open'); }
    }
  });
  document.addEventListener('click', (e) => {
    if (menuOpen && !e.composedPath().includes(host)) {
      menuOpen = false;
      menu.classList.remove('open');
    }
  }, true);

  window.addEventListener('scroll', updatePosition, { passive: true, capture: true });
  window.addEventListener('resize', updatePosition, { passive: true });
  document.addEventListener('fullscreenchange', updatePosition);
  setInterval(updatePosition, 500);
  setInterval(pollBgLinks, 3000);
  setTimeout(() => { updatePosition(); pollBgLinks(); }, 500);
})();
