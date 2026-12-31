// content-overlay.js - Thanh ghim gọn chuẩn Cốc Cốc trên góc trên-trái mỗi video:
// [ × | ↓ Tải (menu VIDEO/AUDIO/PHỤ ĐỀ) | ⧉ PiP ]
(function () {
  'use strict';
  if (window.__STREAMFLOW_PRO_OVERLAY_LOADED__) return;
  window.__STREAMFLOW_PRO_OVERLAY_LOADED__ = true;

  const MIN_W = 200;
  const MIN_H = 120;
  const IS_TIKTOK = location.hostname.includes('tiktok.com');
  const IS_YOUTUBE = location.hostname.includes('youtube.com');

  let pageItems = [];
  let bgItems = [];
  let activeVideo = null;
  let menuOpen = false;
  const dismissed = new WeakSet();

  const host = document.createElement('div');
  host.setAttribute('data-sfp-overlay', '1');
  host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host { all: initial; }
      * { box-sizing: border-box; font-family: "Segoe UI Variable Text", "Segoe UI", Roboto, Arial, sans-serif; }
      .wrap { position: fixed; top: 0; left: 0; z-index: 2147483647; pointer-events: none; opacity: 0; transition: opacity 0.14s ease; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
      .wrap.visible { opacity: 1; pointer-events: auto; }
      .bar {
        display: flex; align-items: center; gap: 2px; height: 32px; padding: 3px 4px;
        background: #1b1f27; border: 1px solid #323947; border-radius: 8px;
        box-shadow: 0 4px 14px rgba(0,0,0,0.42);
      }
      .ib {
        width: 26px; height: 24px; border: none; border-radius: 6px;
        background: transparent; color: #e5e7eb; cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center;
        transition: background 0.12s ease;
      }
      .ib:hover { background: #2d3544; color: #fff; }
      .ib.dl {
        width: 26px; height: 26px; border-radius: 999px;
        background: #16a34a; color: #fff;
      }
      .ib.dl:hover { background: #15803d; }
      .ib.dl.empty { background: #3f4859; color: #cbd5e1; }
      .ib svg { width: 14px; height: 14px; display: block; }
      .menu {
        display: none; flex-direction: column; min-width: 238px; max-width: 310px; max-height: 360px; overflow-y: auto;
        background: #fff; color: #111827; border: 1px solid #e2e5ea; border-radius: 10px;
        box-shadow: 0 12px 28px rgba(0,0,0,0.28); padding: 6px 0;
      }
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
        background: #111827; color: #fff; font-size: 12px; font-weight: 500;
        padding: 7px 14px; border-radius: 999px; box-shadow: 0 8px 20px rgba(0,0,0,0.3);
        display: none; z-index: 2147483647;
      }
      .toast.show { display: block; }
    </style>
    <div class="wrap" id="wrap">
      <div class="bar">
        <button type="button" class="ib" id="btn-close" title="Ẩn trên video này">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
        <button type="button" class="ib dl" id="btn-dl" title="Chọn tệp để tải xuống">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v11"/><polyline points="7 12 12 17 17 12"/></svg>
        </button>
        <button type="button" class="ib" id="btn-pip" title="Cửa sổ nổi PiP (Alt+P)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><rect x="11" y="11" width="8" height="6" rx="1" fill="currentColor"/></svg>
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
  const menu = shadow.getElementById('menu');
  const toastEl = shadow.getElementById('toast');

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.remove('show'), 2200);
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
    head.innerHTML = '<span>Chọn tệp để tải</span><button type="button" title="Đóng">✕</button>';
    head.querySelector('button').onclick = () => { menuOpen = false; menu.classList.remove('open'); };
    menu.appendChild(head);

    if (!items.length) {
      const e = document.createElement('div');
      e.className = 'm-empty';
      e.textContent = 'Chưa phát hiện luồng tải trực tiếp cho video này. Hãy phát video vài giây rồi bấm lại.';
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
    if (IS_TIKTOK) { wrap.classList.remove('visible'); return; }
    const v = findBestVideo();
    if (!v) {
      activeVideo = null;
      wrap.classList.remove('visible');
      menuOpen = false;
      menu.classList.remove('open');
      return;
    }
    activeVideo = v;
    const r = v.getBoundingClientRect();
    const top = Math.max(8, Math.min(window.innerHeight - 44, r.top + 8));
    const left = Math.max(8, Math.min(window.innerWidth - 110, r.left + 8));
    wrap.style.top = `${Math.round(top)}px`;
    wrap.style.left = `${Math.round(left)}px`;
    btnDl.classList.toggle('empty', getMergedItems().length === 0);
    wrap.classList.add('visible');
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
    if (menuOpen) renderMenu();
    updatePosition();
  });

  btnClose.onclick = (e) => {
    e.stopPropagation();
    if (activeVideo) dismissed.add(activeVideo);
    menuOpen = false;
    menu.classList.remove('open');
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
    window.dispatchEvent(new CustomEvent('crb:open-pip', { detail: { video: activeVideo } }));
  };

  document.addEventListener('click', (e) => {
    if (menuOpen && !e.composedPath().includes(host)) {
      menuOpen = false;
      menu.classList.remove('open');
    }
  }, true);

  window.addEventListener('scroll', updatePosition, { passive: true, capture: true });
  window.addEventListener('resize', updatePosition, { passive: true });
  setInterval(updatePosition, 650);
  setInterval(pollBgLinks, 3000);
  setTimeout(() => { updatePosition(); pollBgLinks(); }, 500);
})();
