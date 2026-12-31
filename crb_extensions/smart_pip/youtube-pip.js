// youtube-pip.js - Trình phát PiP tối ưu riêng cho YouTube (chuẩn giao diện TikDrama):
// - Khóa CSS video bằng MutationObserver để tránh YouTube ghi đè kích thước.
// - Tự mở đúng tỉ lệ gốc và tự khóa tỉ lệ fit chuẩn cao-rộng khi kéo cạnh/góc.
// - Select tốc độ phát, thanh kéo âm lượng inline, màu sắc đồng bộ extension gốc.
// - Danh sách phát dạng modal phủ toàn khung (chỉ hiện khi đang xem Playlist / Mix).
(function () {
  'use strict';
  if (window.__CRB_YT_PIP_READY__) return;
  window.__CRB_YT_PIP_READY__ = true;

  const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
  const CHUNK_SIZE = 30;
  const ICON_PIP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><rect x="11" y="11" width="8" height="6" rx="1" fill="currentColor"/></svg>';
  const ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5Z"/></svg>';
  const ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>';
  const ICON_PREV = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2.4v14H6V5Zm3.8 7L19 5.5v13L9.8 12Z"/></svg>';
  const ICON_NEXT = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.6 5H18v14h-2.4V5ZM5 18.5v-13L14.2 12 5 18.5Z"/></svg>';
  const ICON_LIST = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>';
  const ICON_VOL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.8a9 9 0 0 1 0 12.4"/></svg>';
  const ICON_MUTE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="m22 9-6 6M16 9l6 6"/></svg>';
  const ICON_FIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
  const ICON_BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
  const ICON_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  const ICON_CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';
  const ICON_GRIP = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M14 6 6 14M14 10.5 10.5 14"/></svg>';

  const LOCKED_VIDEO_CSS =
    'width:100%!important;height:100%!important;max-width:100%!important;max-height:100%!important;' +
    'min-width:0!important;min-height:0!important;position:static!important;left:0!important;top:0!important;' +
    'transform:none!important;margin:0!important;padding:0!important;object-fit:contain!important;display:block!important;background:#000!important;';

  let activePip = null;
  let activeVideo = null;
  let origParent = null;
  let origNext = null;
  let origStyle = null;
  let styleObserver = null;
  let lastW = 0, lastH = 0, lastRatio = 16 / 9;
  let ignoreResizeUntil = 0;
  let resizeTimer = null;

  function fmtTime(sec) {
    const n = Number.isFinite(sec) && sec > 0 ? Math.floor(sec) : 0;
    const h = Math.floor(n / 3600);
    const m = Math.floor((n % 3600) / 60);
    const s = n % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function paintRange(el, pct, color) {
    const p = Math.max(0, Math.min(100, pct));
    el.style.background = `linear-gradient(to right, ${color} ${p}%, #272b38 ${p}%)`;
  }

  function getVideoRatio(v) {
    return (v && v.videoWidth > 0 && v.videoHeight > 0) ? (v.videoWidth / v.videoHeight) : (16 / 9);
  }

  function getPlaylistItems() {
    const nodes = [...document.querySelectorAll('ytd-playlist-panel-video-renderer')];
    if (!nodes.length) return [];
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

  function enforceVideoStyle(video) {
    if (video && video.getAttribute('style') !== LOCKED_VIDEO_CSS) {
      video.setAttribute('style', LOCKED_VIDEO_CSS);
    }
  }

  function restoreVideo() {
    clearTimeout(resizeTimer);
    if (styleObserver) {
      styleObserver.disconnect();
      styleObserver = null;
    }
    if (activeVideo) {
      if (origStyle === null) activeVideo.removeAttribute('style');
      else activeVideo.setAttribute('style', origStyle);
      if (origParent) {
        try { origParent.insertBefore(activeVideo, origNext || null); } catch {}
      }
    }
    activeVideo = null;
    origParent = null;
    origNext = null;
    origStyle = null;
    activePip = null;
  }

  function getChromeHeight(pipWin) {
    const tb = pipWin.document.querySelector('.crb-pip-titlebar');
    const ctrl = pipWin.document.querySelector('.crb-pip-controls');
    return (tb ? tb.offsetHeight : 30) + (ctrl ? ctrl.offsetHeight : 68);
  }

  function resizeToWidth(pipWin, video, desiredInnerW) {
    if (!pipWin || pipWin.closed) return;
    const ratio = getVideoRatio(video);
    const chromeH = getChromeHeight(pipWin);
    const frameW = Math.max(0, pipWin.outerWidth - pipWin.innerWidth);
    const frameH = Math.max(0, pipWin.outerHeight - pipWin.innerHeight);
    const maxInnerW = Math.max(380, (screen.availWidth || 1920) - 80 - frameW);
    const maxInnerH = Math.max(260, (screen.availHeight || 1080) - 80 - frameH);
    const minInnerW = ratio < 1 ? 300 : 410;
    const minVideoH = 170;

    let targetW = Math.max(minInnerW, Math.min(maxInnerW, Math.round(desiredInnerW)));
    let targetH = Math.round(targetW / ratio) + chromeH;

    if (targetH > maxInnerH) {
      targetH = maxInnerH;
      targetW = Math.round(Math.max(minVideoH, targetH - chromeH) * ratio);
    }
    if (targetH - chromeH < minVideoH) {
      targetH = minVideoH + chromeH;
      targetW = Math.round(minVideoH * ratio);
    }

    lastRatio = ratio;
    lastW = targetW;
    lastH = targetH;
    ignoreResizeUntil = Date.now() + 260;
    try {
      pipWin.resizeTo(Math.round(targetW + frameW), Math.round(targetH + frameH));
    } catch {}
  }

  function fitWindow(pipWin, video, driver = 'auto', force = false) {
    if (!pipWin || pipWin.closed) return;
    const ratio = getVideoRatio(video);
    const chromeH = getChromeHeight(pipWin);
    const curW = pipWin.innerWidth;
    const curH = pipWin.innerHeight;
    let useDriver = driver;
    if (useDriver === 'auto') {
      const dw = Math.abs(curW - lastW);
      const dh = Math.abs(curH - lastH);
      if (!force && dw < 4 && dh < 4) return;
      useDriver = dw >= dh ? 'width' : 'height';
    }
    const desiredW = useDriver === 'height'
      ? Math.round(Math.max(170, curH - chromeH) * ratio)
      : curW;
    resizeToWidth(pipWin, video, desiredW);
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
    const ratio = getVideoRatio(video);
    const initChromeH = 30 + 68;
    const initW = ratio < 1 ? 390 : 580;
    const initH = Math.round(initW / ratio) + initChromeH;

    let pipWin;
    try {
      pipWin = await window.documentPictureInPicture.requestWindow({
        width: initW,
        height: Math.min((screen.availHeight || 900) - 80, Math.max(270, initH))
      });
    } catch {
      try { await video.requestPictureInPicture(); } catch {}
      return;
    }

    const link = pipWin.document.createElement('link');
    link.rel = 'stylesheet';
    link.href = chrome.runtime.getURL('generic-pip.css');
    pipWin.document.head.appendChild(link);
    pipWin.document.documentElement.classList.add('crb-pip-html');
    pipWin.document.body.className = 'crb-pip-body';

    // Top titlebar
    const titlebar = pipWin.document.createElement('div');
    titlebar.className = 'crb-pip-titlebar';
    const titleEl = pipWin.document.createElement('div');
    titleEl.className = 'crb-pip-title';
    const badgeEl = pipWin.document.createElement('span');
    badgeEl.className = 'crb-pip-badge';
    titlebar.appendChild(titleEl);
    if (isPlaylist) titlebar.appendChild(badgeEl);
    pipWin.document.body.appendChild(titlebar);

    const refreshHeader = () => {
      const h1 = document.querySelector('ytd-watch-metadata h1 yt-formatted-string, h1.title');
      titleEl.textContent = (h1 ? h1.textContent : document.title).replace(/\s*-\s*YouTube$/i, '').trim();
      if (isPlaylist) {
        const list = getPlaylistItems();
        const cur = list.findIndex((i) => i.selected);
        badgeEl.textContent = list.length ? `${cur >= 0 ? cur + 1 : 1}/${list.length}` : 'Danh sách';
      }
    };
    refreshHeader();

    // Stage + locked video
    const stage = pipWin.document.createElement('div');
    stage.className = 'crb-pip-stage';
    origParent = video.parentNode;
    origNext = video.nextSibling;
    origStyle = video.getAttribute('style');
    activeVideo = video;
    activePip = pipWin;
    enforceVideoStyle(video);
    styleObserver = new MutationObserver(() => enforceVideoStyle(video));
    styleObserver.observe(video, { attributes: true, attributeFilter: ['style'] });
    stage.appendChild(video);
    pipWin.document.body.appendChild(stage);

    // Controls container
    const controls = pipWin.document.createElement('div');
    controls.className = 'crb-pip-controls';

    const seekRow = pipWin.document.createElement('div');
    seekRow.className = 'crb-seek-row';
    const tCur = pipWin.document.createElement('span'); tCur.className = 'crb-time'; tCur.textContent = fmtTime(video.currentTime);
    const seek = pipWin.document.createElement('input'); seek.type = 'range'; seek.className = 'crb-seek'; seek.min = '0'; seek.max = '1000'; seek.value = '0';
    const tDur = pipWin.document.createElement('span'); tDur.className = 'crb-time end'; tDur.textContent = fmtTime(video.duration);
    let draggingSeek = false;
    seek.oninput = () => {
      draggingSeek = true;
      paintRange(seek, Number(seek.value) / 10, '#ff4f6d');
      if (Number.isFinite(video.duration) && video.duration > 0) {
        tCur.textContent = fmtTime((Number(seek.value) / 1000) * video.duration);
      }
    };
    seek.onchange = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = (Number(seek.value) / 1000) * video.duration;
      }
      draggingSeek = false;
    };
    seekRow.appendChild(tCur); seekRow.appendChild(seek); seekRow.appendChild(tDur);
    controls.appendChild(seekRow);

    const bar = pipWin.document.createElement('div'); bar.className = 'crb-pip-bar';
    const leftGrp = pipWin.document.createElement('div'); leftGrp.className = 'crb-pip-grp';
    const rightGrp = pipWin.document.createElement('div'); rightGrp.className = 'crb-pip-grp';
    const mkBtn = (html, title, cls = '') => {
      const b = pipWin.document.createElement('button');
      b.type = 'button'; b.className = 'crb-pip-btn' + (cls ? ' ' + cls : ''); b.innerHTML = html; b.title = title;
      return b;
    };

    const btnPlay = mkBtn(video.paused ? ICON_PLAY : ICON_PAUSE, 'Phát / Tạm dừng (Space)', 'play icon-only');
    btnPlay.onclick = () => { if (video.paused) video.play().catch(() => {}); else video.pause(); };

    if (isPlaylist) {
      const btnPrev = mkBtn(ICON_PREV, 'Video trước', 'nav icon-only');
      btnPrev.onclick = () => clickPlaylistOffset(-1);
      leftGrp.appendChild(btnPrev);
    }
    leftGrp.appendChild(btnPlay);
    if (isPlaylist) {
      const btnNext = mkBtn(ICON_NEXT, 'Video tiếp theo', 'nav icon-only');
      btnNext.onclick = () => clickPlaylistOffset(1);
      leftGrp.appendChild(btnNext);
    }

    // Full overlay Playlist Modal (only for YouTube playlists / mixes)
    let modal = null;
    let btnList = null;
    if (isPlaylist) {
      modal = pipWin.document.createElement('div');
      modal.className = 'crb-pip-modal';
      const mHead = pipWin.document.createElement('div'); mHead.className = 'crb-modal-head';
      const mTitle = pipWin.document.createElement('h3'); mTitle.className = 'crb-modal-title';
      const mClose = mkBtn(ICON_CLOSE, 'Đóng (Esc)', 'icon-only');
      mHead.appendChild(mTitle);
      mHead.appendChild(mClose);
      const mBody = pipWin.document.createElement('div'); mBody.className = 'crb-modal-body';
      modal.appendChild(mHead);
      modal.appendChild(mBody);

      let activeChunk = -1;
      const renderModal = () => {
        const list = getPlaylistItems();
        const total = list.length;
        mTitle.textContent = `Chọn video (${total} video)`;
        mBody.innerHTML = '';

        const curIdx = Math.max(0, list.findIndex((i) => i.selected));
        const chunkCount = Math.ceil(total / CHUNK_SIZE);
        if (activeChunk < 0 || activeChunk >= chunkCount) {
          activeChunk = Math.floor(curIdx / CHUNK_SIZE);
        }

        if (chunkCount > 1) {
          const rangeRow = pipWin.document.createElement('div');
          rangeRow.className = 'crb-range-row';
          for (let c = 0; c < chunkCount; c++) {
            const start = c * CHUNK_SIZE + 1;
            const end = Math.min(total, (c + 1) * CHUNK_SIZE);
            const chip = pipWin.document.createElement('button');
            chip.type = 'button';
            chip.className = 'crb-range-chip' + (c === activeChunk ? ' is-active' : '');
            chip.textContent = `${start}-${end}`;
            chip.onclick = () => { activeChunk = c; renderModal(); };
            rangeRow.appendChild(chip);
          }
          mBody.appendChild(rangeRow);
        }

        const listEl = pipWin.document.createElement('div');
        listEl.className = 'crb-pl-list';
        const sliceStart = chunkCount > 1 ? activeChunk * CHUNK_SIZE : 0;
        const sliceEnd = chunkCount > 1 ? Math.min(total, sliceStart + CHUNK_SIZE) : total;
        for (let i = sliceStart; i < sliceEnd; i++) {
          const it = list[i];
          const row = pipWin.document.createElement('button');
          row.type = 'button';
          row.className = 'crb-pl-item' + (it.selected ? ' active' : '');
          row.innerHTML = `<span class="crb-pl-idx">${it.index + 1}</span><span class="crb-pl-name"></span>`;
          row.querySelector('.crb-pl-name').textContent = it.title;
          row.onclick = () => {
            const linkEl = it.el.querySelector('a#wc-endpoint') || it.el;
            linkEl.click();
            modal.classList.remove('open');
            btnList.classList.remove('active');
            setTimeout(refreshHeader, 700);
          };
          listEl.appendChild(row);
        }
        mBody.appendChild(listEl);
      };

      const closeModal = () => {
        modal.classList.remove('open');
        if (btnList) btnList.classList.remove('active');
      };
      mClose.onclick = closeModal;

      btnList = mkBtn(`${ICON_LIST}<span>Danh sách</span>`, 'Mở danh sách phát (E)', 'list');
      btnList.onclick = () => {
        const willOpen = !modal.classList.contains('open');
        if (willOpen) {
          activeChunk = -1;
          renderModal();
        }
        modal.classList.toggle('open', willOpen);
        btnList.classList.toggle('active', willOpen);
      };
      leftGrp.appendChild(btnList);
    }

    // Speed <select> (amber TikDrama style)
    const rateWrap = pipWin.document.createElement('div');
    rateWrap.className = 'crb-select-wrap';
    const selRate = pipWin.document.createElement('select');
    selRate.className = 'crb-select';
    selRate.title = 'Tốc độ phát';
    for (const r of RATES) {
      const opt = pipWin.document.createElement('option');
      opt.value = String(r);
      opt.textContent = `${r}x`;
      if (Math.abs(video.playbackRate - r) < 0.01) opt.selected = true;
      selRate.appendChild(opt);
    }
    if (!RATES.some((r) => Math.abs(video.playbackRate - r) < 0.01)) {
      selRate.value = '1';
    }
    selRate.onchange = () => { video.playbackRate = Number(selRate.value) || 1; };
    const arrow = pipWin.document.createElement('span');
    arrow.className = 'crb-select-arrow';
    arrow.innerHTML = ICON_CHEVRON;
    rateWrap.appendChild(selRate);
    rateWrap.appendChild(arrow);

    // Volume Mute button + inline slider
    const volWrap = pipWin.document.createElement('div');
    volWrap.className = 'crb-vol-wrap';
    const btnMute = mkBtn(video.muted ? ICON_MUTE : ICON_VOL, 'Bật / Tắt tiếng (M)', 'mute icon-only' + (video.muted ? ' is-muted' : ''));
    const volSlider = pipWin.document.createElement('input');
    volSlider.type = 'range';
    volSlider.className = 'crb-volume';
    volSlider.min = '0';
    volSlider.max = '1';
    volSlider.step = '0.05';
    volSlider.value = String(video.muted ? 0 : video.volume);
    volSlider.title = 'Âm lượng';
    paintRange(volSlider, (video.muted ? 0 : video.volume) * 100, '#38bdf8');
    let lastNonZeroVol = video.volume > 0 ? video.volume : 0.8;
    btnMute.onclick = () => {
      if (video.muted || video.volume === 0) {
        video.muted = false;
        video.volume = lastNonZeroVol;
      } else {
        lastNonZeroVol = video.volume;
        video.muted = true;
      }
    };
    volSlider.oninput = () => {
      const v = Number(volSlider.value);
      video.volume = v;
      video.muted = v === 0;
      if (v > 0) lastNonZeroVol = v;
      paintRange(volSlider, v * 100, '#38bdf8');
    };
    volWrap.appendChild(btnMute);
    volWrap.appendChild(volSlider);

    const btnFit = mkBtn(ICON_FIT, 'Căn khít tỉ lệ gốc (R)', 'fit icon-only');
    btnFit.onclick = () => fitWindow(pipWin, video, 'width', true);
    const btnBack = mkBtn(ICON_BACK, 'Quay lại tab YouTube', 'back icon-only');
    btnBack.onclick = () => pipWin.close();

    rightGrp.appendChild(rateWrap);
    rightGrp.appendChild(volWrap);
    rightGrp.appendChild(btnFit);
    rightGrp.appendChild(btnBack);
    bar.appendChild(leftGrp);
    bar.appendChild(rightGrp);
    controls.appendChild(bar);
    pipWin.document.body.appendChild(controls);
    if (modal) pipWin.document.body.appendChild(modal);

    // Corner resize grip locked to aspect ratio
    const grip = pipWin.document.createElement('div');
    grip.className = 'crb-pip-grip';
    grip.innerHTML = ICON_GRIP;
    grip.title = 'Kéo để đổi kích thước khóa tỉ lệ';
    pipWin.document.body.appendChild(grip);
    let dragging = false, sx = 0, sy = 0, sw = 0, sr = 16 / 9;
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      dragging = true; sx = e.screenX; sy = e.screenY; sw = pipWin.innerWidth; sr = getVideoRatio(video);
      grip.setPointerCapture(e.pointerId);
    });
    pipWin.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.screenX - sx, dy = e.screenY - sy;
      const proj = Math.abs(dx) >= Math.abs(dy * sr) ? dx : dy * sr;
      resizeToWidth(pipWin, video, sw + proj);
    });
    pipWin.addEventListener('pointerup', () => { dragging = false; });

    pipWin.addEventListener('resize', () => {
      if (dragging || Date.now() < ignoreResizeUntil) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => fitWindow(pipWin, video, 'auto', false), 140);
    });

    const syncPlay = () => { btnPlay.innerHTML = video.paused ? ICON_PLAY : ICON_PAUSE; };
    const syncTime = () => {
      if (!draggingSeek && Number.isFinite(video.duration) && video.duration > 0) {
        const pct = (video.currentTime / video.duration) * 100;
        seek.value = String(Math.round(pct * 10));
        paintRange(seek, pct, '#ff4f6d');
        tCur.textContent = fmtTime(video.currentTime);
        tDur.textContent = fmtTime(video.duration);
      }
    };
    const syncMeta = () => {
      syncTime();
      refreshHeader();
      const nextRatio = getVideoRatio(video);
      if (Math.abs(nextRatio - lastRatio) > 0.03) fitWindow(pipWin, video, 'width', true);
    };
    const syncVol = () => {
      const muted = video.muted || video.volume === 0;
      btnMute.innerHTML = muted ? ICON_MUTE : ICON_VOL;
      btnMute.classList.toggle('is-muted', muted);
      const val = muted ? 0 : video.volume;
      volSlider.value = String(val);
      paintRange(volSlider, val * 100, '#38bdf8');
    };
    const syncRate = () => {
      const match = RATES.find((r) => Math.abs(video.playbackRate - r) < 0.01);
      if (match) selRate.value = String(match);
    };
    const onEnd = () => { if (isPlaylist) setTimeout(() => clickPlaylistOffset(1), 400); };

    video.addEventListener('play', syncPlay);
    video.addEventListener('pause', syncPlay);
    video.addEventListener('timeupdate', syncTime);
    video.addEventListener('loadedmetadata', syncMeta);
    video.addEventListener('volumechange', syncVol);
    video.addEventListener('ratechange', syncRate);
    video.addEventListener('ended', onEnd);
    syncTime();

    pipWin.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal && modal.classList.contains('open')) {
        modal.classList.remove('open');
        if (btnList) btnList.classList.remove('active');
        return;
      }
      if (e.target && e.target.tagName === 'SELECT') return;
      if (e.code === 'Space') { e.preventDefault(); btnPlay.click(); }
      else if (e.key === 'ArrowLeft') { video.currentTime = Math.max(0, video.currentTime - 5); }
      else if (e.key === 'ArrowRight') { video.currentTime = Math.min(video.duration || 0, video.currentTime + 5); }
      else if (e.key.toLowerCase() === 'r') btnFit.click();
      else if (e.key.toLowerCase() === 'm') btnMute.click();
      else if (e.key.toLowerCase() === 'e' && btnList) btnList.click();
    });

    setTimeout(() => fitWindow(pipWin, video, 'width', true), 120);

    pipWin.addEventListener('pagehide', () => {
      video.removeEventListener('play', syncPlay);
      video.removeEventListener('pause', syncPlay);
      video.removeEventListener('timeupdate', syncTime);
      video.removeEventListener('loadedmetadata', syncMeta);
      video.removeEventListener('volumechange', syncVol);
      video.removeEventListener('ratechange', syncRate);
      video.removeEventListener('ended', onEnd);
      restoreVideo();
    });
  }

  function injectYouTubeButton() {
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
        ab.style.cssText = 'display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;margin-left:8px;border:none;border-radius:18px;background:#2563eb;color:#fff;font-family:"Segoe UI Variable Text","Segoe UI",Roboto,Arial,sans-serif;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;flex-shrink:0;';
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
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      openSmartYouTubePiP();
    }
  });
  window.addEventListener('crb:open-pip', (e) => {
    e.preventDefault();
    openSmartYouTubePiP();
  });

  setInterval(injectYouTubeButton, 1200);
  window.addEventListener('yt-navigate-finish', () => setTimeout(injectYouTubeButton, 400));
})();
