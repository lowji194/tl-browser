// youtube-pip.js - Trình phát PiP tối ưu riêng cho YouTube:
// - Chỉ hiển thị ngăn danh sách phát + nút Trước/Sau khi đang xem Playlist.
// - Video đơn chỉ hiển thị PiP gọn gàng (không drama, không lồng tiếng).
(function () {
  'use strict';
  if (window.__CRB_YT_PIP_READY__) return;
  window.__CRB_YT_PIP_READY__ = true;

  const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
  const ICON_PIP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><rect x="11" y="11" width="8" height="6" rx="1" fill="currentColor"/></svg>';
  const ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5Z"/></svg>';
  const ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>';
  const ICON_PREV = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2.4v14H6V5Zm3.8 7L19 5.5v13L9.8 12Z"/></svg>';
  const ICON_NEXT = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.6 5H18v14h-2.4V5ZM5 18.5v-13L14.2 12 5 18.5Z"/></svg>';
  const ICON_LIST = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>';
  const ICON_FIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
  const ICON_BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';

  let activePip = null;
  let originalParent = null;
  let originalNext = null;
  let activeVideo = null;
  let currentRateIdx = 1;

  function getPlaylistItems() {
    const hasListParam = new URLSearchParams(location.search).has('list');
    const nodes = [...document.querySelectorAll('ytd-playlist-panel-video-renderer')];
    if (!hasListParam && nodes.length === 0) return [];
    return nodes.map((el, idx) => {
      const a = el.querySelector('a#wc-endpoint');
      const t = el.querySelector('#video-title');
      return {
        index: idx,
        title: (t ? t.textContent : `Video ${idx + 1}`).trim(),
        el,
        href: a ? a.href : '',
        selected: el.hasAttribute('selected')
      };
    });
  }

  function clickPlaylistOffset(delta) {
    const items = getPlaylistItems();
    if (!items.length) return;
    let cur = items.findIndex((i) => i.selected);
    if (cur < 0) cur = 0;
    const next = items[cur + delta];
    if (next && next.el) {
      const link = next.el.querySelector('a#wc-endpoint') || next.el;
      link.click();
    }
  }

  function fitPipAspect(pipWin, video) {
    if (!pipWin || !video || !video.videoWidth || !video.videoHeight) return;
    const ratio = video.videoWidth / video.videoHeight;
    const w = Math.max(320, Math.min(720, pipWin.outerWidth || 480));
    const chromeH = Math.max(48, (pipWin.outerHeight - pipWin.innerHeight) + 64);
    const h = Math.round(w / ratio + chromeH);
    try { pipWin.resizeTo(w, h); } catch {}
  }

  function restoreVideo() {
    if (activeVideo && originalParent) {
      try { originalParent.insertBefore(activeVideo, originalNext || null); } catch {}
    }
    originalParent = null;
    originalNext = null;
    activeVideo = null;
    activePip = null;
  }

  async function openSmartYouTubePiP() {
    if (activePip) {
      try { activePip.close(); } catch {}
      return;
    }
    const video = document.querySelector('video.html5-main-video') || document.querySelector('video');
    if (!video) return;

    if (!window.documentPictureInPicture || !window.documentPictureInPicture.requestWindow) {
      try { await video.requestPictureInPicture(); } catch {}
      return;
    }

    const playlistItems = getPlaylistItems();
    const isPlaylist = playlistItems.length > 0;
    const ratio = video.videoWidth && video.videoHeight ? (video.videoWidth / video.videoHeight) : (16 / 9);
    const initW = 480;
    const initH = Math.round(initW / ratio) + (isPlaylist ? 82 : 44);

    let pipWin;
    try {
      pipWin = await window.documentPictureInPicture.requestWindow({ width: initW, height: Math.max(220, initH) });
    } catch {
      try { await video.requestPictureInPicture(); } catch {}
      return;
    }

    // Copy stylesheet into Document PiP
    const link = pipWin.document.createElement('link');
    link.rel = 'stylesheet';
    link.href = chrome.runtime.getURL('generic-pip.css');
    pipWin.document.head.appendChild(link);
    pipWin.document.body.className = 'crb-pip-body';

    const titleEl = pipWin.document.createElement('div');
    titleEl.className = 'crb-pip-title';
    const refreshTitle = () => {
      const h1 = document.querySelector('ytd-watch-metadata h1 yt-formatted-string, h1.title');
      titleEl.textContent = (h1 ? h1.textContent : document.title).replace(/\s*-\s*YouTube$/i, '').trim();
    };
    refreshTitle();
    pipWin.document.body.appendChild(titleEl);

    const stage = pipWin.document.createElement('div');
    stage.className = 'crb-pip-stage';
    originalParent = video.parentNode;
    originalNext = video.nextSibling;
    activeVideo = video;
    activePip = pipWin;
    stage.appendChild(video);
    pipWin.document.body.appendChild(stage);

    const bar = pipWin.document.createElement('div');
    bar.className = 'crb-pip-bar';
    const leftGrp = pipWin.document.createElement('div');
    leftGrp.className = 'crb-pip-grp';
    const rightGrp = pipWin.document.createElement('div');
    rightGrp.className = 'crb-pip-grp';

    const mkBtn = (html, title, cls = '') => {
      const b = pipWin.document.createElement('button');
      b.type = 'button';
      b.className = 'crb-pip-btn' + (cls ? ' ' + cls : '');
      b.innerHTML = html;
      b.title = title;
      return b;
    };

    const btnPlay = mkBtn(video.paused ? ICON_PLAY : ICON_PAUSE, 'Phát / Tạm dừng');
    btnPlay.onclick = () => { if (video.paused) video.play().catch(() => {}); else video.pause(); };
    const syncPlayIcon = () => { btnPlay.innerHTML = video.paused ? ICON_PLAY : ICON_PAUSE; };
    video.addEventListener('play', syncPlayIcon);
    video.addEventListener('pause', syncPlayIcon);

    const btnBack5 = mkBtn('-5s', 'Tua lùi 5 giây');
    btnBack5.onclick = () => { video.currentTime = Math.max(0, video.currentTime - 5); };
    const btnFwd5 = mkBtn('+5s', 'Tua tới 5 giây');
    btnFwd5.onclick = () => { video.currentTime = Math.min(video.duration || 0, video.currentTime + 5); };

    if (isPlaylist) {
      const btnPrev = mkBtn(ICON_PREV, 'Video trước trong danh sách phát');
      btnPrev.onclick = () => clickPlaylistOffset(-1);
      leftGrp.appendChild(btnPrev);
    }
    leftGrp.appendChild(btnPlay);
    if (isPlaylist) {
      const btnNext = mkBtn(ICON_NEXT, 'Video tiếp theo trong danh sách phát');
      btnNext.onclick = () => clickPlaylistOffset(1);
      leftGrp.appendChild(btnNext);
    }
    leftGrp.appendChild(btnBack5);
    leftGrp.appendChild(btnFwd5);

    currentRateIdx = Math.max(0, RATES.indexOf(video.playbackRate));
    const btnRate = mkBtn(`${video.playbackRate}x`, 'Đổi tốc độ phát');
    btnRate.onclick = () => {
      currentRateIdx = (currentRateIdx + 1) % RATES.length;
      video.playbackRate = RATES[currentRateIdx];
      btnRate.textContent = `${RATES[currentRateIdx]}x`;
    };
    rightGrp.appendChild(btnRate);

    let drawer = null;
    if (isPlaylist) {
      drawer = pipWin.document.createElement('div');
      drawer.className = 'crb-pip-drawer';
      const renderDrawer = () => {
        const list = getPlaylistItems();
        drawer.innerHTML = '';
        for (const it of list) {
          const row = pipWin.document.createElement('button');
          row.type = 'button';
          row.className = 'crb-pl-item' + (it.selected ? ' active' : '');
          row.innerHTML = `<span class="crb-pl-idx">${it.index + 1}</span><span class="crb-pl-name"></span>`;
          row.querySelector('.crb-pl-name').textContent = it.title;
          row.onclick = () => {
            const linkEl = it.el.querySelector('a#wc-endpoint') || it.el;
            linkEl.click();
            setTimeout(() => { refreshTitle(); renderDrawer(); }, 700);
          };
          drawer.appendChild(row);
        }
      };
      renderDrawer();
      const btnList = mkBtn(ICON_LIST, 'Danh sách phát');
      btnList.onclick = () => {
        renderDrawer();
        const open = drawer.classList.toggle('open');
        btnList.classList.toggle('active', open);
      };
      rightGrp.appendChild(btnList);
    }

    const btnFit = mkBtn(ICON_FIT, 'Căn khít tỉ lệ video (R)');
    btnFit.onclick = () => fitPipAspect(pipWin, video);
    const btnReturn = mkBtn(ICON_BACK, 'Quay lại tab YouTube');
    btnReturn.onclick = () => pipWin.close();
    rightGrp.appendChild(btnFit);
    rightGrp.appendChild(btnReturn);

    bar.appendChild(leftGrp);
    bar.appendChild(rightGrp);
    pipWin.document.body.appendChild(bar);
    if (drawer) pipWin.document.body.appendChild(drawer);

    pipWin.addEventListener('keydown', (e) => {
      if (e.code === 'Space') { e.preventDefault(); btnPlay.click(); }
      else if (e.key === 'ArrowLeft') btnBack5.click();
      else if (e.key === 'ArrowRight') btnFwd5.click();
      else if (e.key.toLowerCase() === 'r') btnFit.click();
    });

    const onEnd = () => { if (isPlaylist) setTimeout(() => clickPlaylistOffset(1), 400); };
    video.addEventListener('ended', onEnd);

    pipWin.addEventListener('pagehide', () => {
      video.removeEventListener('play', syncPlayIcon);
      video.removeEventListener('pause', syncPlayIcon);
      video.removeEventListener('ended', onEnd);
      restoreVideo();
    });
  }

  function injectYouTubeButton() {
    // 1. Inside player control bar (visible on hover / fullscreen)
    const controls = document.querySelector('.ytp-right-controls');
    if (controls && !controls.querySelector('#crb-yt-pip-btn')) {
      const btn = document.createElement('button');
      btn.id = 'crb-yt-pip-btn';
      btn.className = 'ytp-button';
      btn.title = 'Cửa sổ nổi PiP (Alt+P)';
      btn.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;width:44px;height:100%;vertical-align:top;';
      btn.innerHTML = ICON_PIP.replace('<svg ', '<svg width="22" height="22" ');
      btn.onclick = (e) => { e.stopPropagation(); openSmartYouTubePiP(); };
      controls.insertBefore(btn, controls.firstChild);
    }

    // 2. Always-visible crisp PiP button right next to Share / Download / Save
    const actionsRow = document.querySelector('ytd-watch-metadata #actions ytd-menu-renderer #top-level-buttons-computed') ||
      document.querySelector('ytd-watch-metadata #top-level-buttons-computed');
    if (actionsRow) {
      let ab = actionsRow.querySelector('#crb-yt-pip-action-btn');
      const isPl = getPlaylistItems().length > 0 || new URLSearchParams(location.search).has('list');
      const wantLabel = isPl ? 'PiP • DS' : 'PiP';
      if (!ab) {
        ab = document.createElement('button');
        ab.id = 'crb-yt-pip-action-btn';
        ab.type = 'button';
        ab.title = isPl ? 'Mở cửa sổ nổi kèm danh sách phát (Alt+P)' : 'Mở cửa sổ nổi PiP (Alt+P)';
        ab.style.cssText = [
          'display:inline-flex',
          'align-items:center',
          'gap:6px',
          'height:36px',
          'padding:0 14px',
          'margin-left:8px',
          'border:none',
          'border-radius:18px',
          'background:#2563eb',
          'color:#fff',
          'font-family:"Segoe UI Variable Text","Segoe UI",Roboto,Arial,sans-serif',
          'font-size:13px',
          'font-weight:600',
          'cursor:pointer',
          'white-space:nowrap',
          'flex-shrink:0'
        ].join(';');
        ab.innerHTML = `${ICON_PIP.replace('<svg ', '<svg width="16" height="16" ')}<span>${wantLabel}</span>`;
        ab.onmouseenter = () => { ab.style.background = '#1d4ed8'; };
        ab.onmouseleave = () => { ab.style.background = '#2563eb'; };
        ab.onclick = (e) => { e.preventDefault(); e.stopPropagation(); openSmartYouTubePiP(); };
        actionsRow.appendChild(ab);
      } else {
        const sp = ab.querySelector('span');
        if (sp && sp.textContent !== wantLabel) sp.textContent = wantLabel;
      }
    }

    // 3. Also show compact floating PiP badge in top-right corner of #movie_player on hover
    const player = document.querySelector('#movie_player');
    if (player && !player.querySelector('#crb-yt-pip-corner')) {
      const cb = document.createElement('button');
      cb.id = 'crb-yt-pip-corner';
      cb.type = 'button';
      cb.title = 'Cửa sổ nổi PiP (Alt+P)';
      cb.style.cssText = [
        'position:absolute',
        'top:12px',
        'right:12px',
        'z-index:60',
        'height:30px',
        'padding:0 10px',
        'border-radius:999px',
        'border:1px solid #363c4a',
        'background:rgba(24,27,34,0.92)',
        'color:#f3f4f6',
        'font-family:"Segoe UI",Roboto,sans-serif',
        'font-size:12px',
        'font-weight:600',
        'display:inline-flex',
        'align-items:center',
        'gap:5px',
        'cursor:pointer',
        'opacity:0',
        'transition:opacity .15s ease'
      ].join(';');
      cb.innerHTML = `${ICON_PIP.replace('<svg ', '<svg width="14" height="14" ')}<span>PiP</span>`;
      cb.onclick = (e) => { e.preventDefault(); e.stopPropagation(); openSmartYouTubePiP(); };
      player.addEventListener('pointerenter', () => { cb.style.opacity = '1'; });
      player.addEventListener('pointerleave', () => { cb.style.opacity = '0'; });
      player.appendChild(cb);
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      openSmartYouTubePiP();
    }
  });

  setInterval(injectYouTubeButton, 1200);
  window.addEventListener('yt-navigate-finish', () => setTimeout(injectYouTubeButton, 400));
})();
