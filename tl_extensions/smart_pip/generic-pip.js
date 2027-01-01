// generic-pip.js - Trình phát PiP gọn gàng cho Facebook & mọi trang video khác
// (KHÔNG có giao diện drama, KHÔNG có danh sách phát).
(function () {
  'use strict';
  if (window.__CRB_GENERIC_PIP_READY__) return;
  window.__CRB_GENERIC_PIP_READY__ = true;

  const host = location.hostname;
  if (host.includes('tiktok.com') || host.includes('youtube.com')) return;

  const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
  const ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5Z"/></svg>';
  const ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>';
  const ICON_VOL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.8a9 9 0 0 1 0 12.4"/></svg>';
  const ICON_MUTE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="m22 9-6 6M16 9l6 6"/></svg>';
  const ICON_FIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
  const ICON_BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
  const ICON_CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';
  const ICON_GRIP = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M14 6 6 14M14 10.5 10.5 14"/></svg>';

  const LOCKED_CSS =
    'width:100%!important;height:100%!important;max-width:100%!important;max-height:100%!important;' +
    'position:static!important;left:0!important;top:0!important;transform:none!important;margin:0!important;object-fit:contain!important;display:block!important;background:#000!important;';

  let activePip = null, activeVideo = null;
  let origParent = null, origNext = null, origStyle = null, styleObserver = null;
  let resizeTimer = null, ignoreUntil = 0, lastW = 0, lastH = 0;

  function fmt(sec) {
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
  function getRatio(v) {
    return (v && v.videoWidth > 0 && v.videoHeight > 0) ? (v.videoWidth / v.videoHeight) : (16 / 9);
  }
  function pickBestVideo() {
    const vids = [...document.querySelectorAll('video')].filter((v) => {
      const r = v.getBoundingClientRect();
      return r.width >= 200 && r.height >= 120;
    });
    return vids.find((v) => !v.paused) || vids[0] || null;
  }

  function restoreVideo() {
    clearTimeout(resizeTimer);
    if (styleObserver) { styleObserver.disconnect(); styleObserver = null; }
    if (activeVideo) {
      if (origStyle === null) activeVideo.removeAttribute('style');
      else activeVideo.setAttribute('style', origStyle);
      if (origParent) { try { origParent.insertBefore(activeVideo, origNext || null); } catch {} }
    }
    activeVideo = null; origParent = null; origNext = null; origStyle = null; activePip = null;
  }

  function fit(pipWin, video, desiredW) {
    if (!pipWin || pipWin.closed) return;
    const ratio = getRatio(video);
    const ctrl = pipWin.document.querySelector('.crb-pip-controls');
    const chromeH = ctrl ? ctrl.offsetHeight : 66;
    const fw = Math.max(0, pipWin.outerWidth - pipWin.innerWidth);
    const fh = Math.max(0, pipWin.outerHeight - pipWin.innerHeight);
    const maxW = Math.max(360, (screen.availWidth || 1920) - 80 - fw);
    const maxH = Math.max(250, (screen.availHeight || 1080) - 80 - fh);
    let tw = Math.max(ratio < 1 ? 290 : 380, Math.min(maxW, Math.round(desiredW)));
    let th = Math.round(tw / ratio) + chromeH;
    if (th > maxH) { th = maxH; tw = Math.round(Math.max(160, th - chromeH) * ratio); }
    lastW = tw; lastH = th; ignoreUntil = Date.now() + 260;
    try { pipWin.resizeTo(Math.round(tw + fw), Math.round(th + fh)); } catch {}
  }

  function buildSpeedDropdown(doc, video) {
    const wrap = doc.createElement('div');
    wrap.className = 'crb-dd';
    const btn = doc.createElement('button');
    btn.type = 'button'; btn.className = 'crb-dd-btn'; btn.title = 'Tốc độ phát';
    const lbl = doc.createElement('span'); lbl.textContent = `${video.playbackRate}x`;
    btn.appendChild(lbl);
    btn.insertAdjacentHTML('beforeend', ICON_CHEVRON);
    const menu = doc.createElement('div'); menu.className = 'crb-dd-menu';
    const opts = RATES.map((r) => {
      const o = doc.createElement('button'); o.type = 'button'; o.className = 'crb-dd-opt'; o.textContent = `${r}x`;
      o.onclick = (e) => { e.stopPropagation(); video.playbackRate = r; wrap.classList.remove('open'); syncRate(); };
      menu.appendChild(o);
      return { r, el: o };
    });
    const syncRate = () => {
      const cur = video.playbackRate;
      lbl.textContent = `${cur}x`;
      for (const it of opts) it.el.classList.toggle('is-selected', Math.abs(it.r - cur) < 0.01);
    };
    btn.onclick = (e) => { e.stopPropagation(); wrap.classList.toggle('open'); };
    wrap.appendChild(btn); wrap.appendChild(menu); syncRate();
    return { wrap, syncRate, close: () => wrap.classList.remove('open') };
  }

  async function openGenericPiP(video) {
    if (!video) return;
    if (activePip) { try { activePip.close(); } catch {} return; }
    if (!window.documentPictureInPicture || !window.documentPictureInPicture.requestWindow) {
      try { await video.requestPictureInPicture(); } catch {}
      return;
    }

    const ratio = getRatio(video);
    const w = ratio < 1 ? 370 : 540;
    const h = Math.max(260, Math.min((screen.availHeight || 900) - 80, Math.round(w / ratio) + 66));
    let pipWin;
    try {
      pipWin = await window.documentPictureInPicture.requestWindow({ width: w, height: h });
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

    const stage = pipWin.document.createElement('div');
    stage.className = 'crb-pip-stage';
    origParent = video.parentNode; origNext = video.nextSibling; origStyle = video.getAttribute('style');
    activeVideo = video; activePip = pipWin;
    video.setAttribute('style', LOCKED_CSS);
    styleObserver = new MutationObserver(() => {
      if (video.getAttribute('style') !== LOCKED_CSS) video.setAttribute('style', LOCKED_CSS);
    });
    styleObserver.observe(video, { attributes: true, attributeFilter: ['style'] });
    stage.appendChild(video);
    pipWin.document.body.appendChild(stage);

    const controls = pipWin.document.createElement('div'); controls.className = 'crb-pip-controls';
    const seekRow = pipWin.document.createElement('div'); seekRow.className = 'crb-seek-row';
    const tCur = pipWin.document.createElement('span'); tCur.className = 'crb-time'; tCur.textContent = fmt(video.currentTime);
    const seek = pipWin.document.createElement('input'); seek.type = 'range'; seek.className = 'crb-seek'; seek.min = '0'; seek.max = '1000'; seek.value = '0';
    const tDur = pipWin.document.createElement('span'); tDur.className = 'crb-time end'; tDur.textContent = fmt(video.duration);
    let draggingSeek = false;
    seek.oninput = () => {
      draggingSeek = true;
      paintRange(seek, Number(seek.value) / 10, '#ff4f6d');
      if (Number.isFinite(video.duration)) tCur.textContent = fmt((Number(seek.value) / 1000) * video.duration);
    };
    seek.onchange = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) video.currentTime = (Number(seek.value) / 1000) * video.duration;
      draggingSeek = false;
    };
    seekRow.appendChild(tCur); seekRow.appendChild(seek); seekRow.appendChild(tDur);
    controls.appendChild(seekRow);

    const bar = pipWin.document.createElement('div'); bar.className = 'crb-pip-bar';
    const left = pipWin.document.createElement('div'); left.className = 'crb-pip-grp';
    const right = pipWin.document.createElement('div'); right.className = 'crb-pip-grp';
    const mk = (html, title, cls = '') => {
      const b = pipWin.document.createElement('button');
      b.type = 'button'; b.className = 'crb-pip-btn' + (cls ? ' ' + cls : ''); b.innerHTML = html; b.title = title;
      return b;
    };

    const bPlay = mk(video.paused ? ICON_PLAY : ICON_PAUSE, 'Phát / Tạm dừng (Space)', 'play icon-only');
    bPlay.onclick = () => { if (video.paused) video.play().catch(() => {}); else video.pause(); };
    left.appendChild(bPlay);

    const speedDd = buildSpeedDropdown(pipWin.document, video);

    const volWrap = pipWin.document.createElement('div'); volWrap.className = 'crb-vol-wrap';
    const bMute = mk(video.muted ? ICON_MUTE : ICON_VOL, 'Bật / Tắt tiếng (M)', 'mute icon-only' + (video.muted ? ' is-muted' : ''));
    const volSlider = pipWin.document.createElement('input');
    volSlider.type = 'range'; volSlider.className = 'crb-volume'; volSlider.min = '0'; volSlider.max = '100'; volSlider.step = '1';
    volSlider.value = String(video.muted ? 0 : Math.round(video.volume * 100));
    paintRange(volSlider, (video.muted ? 0 : video.volume) * 100, '#38bdf8');
    let lastVol = video.volume > 0 ? video.volume : 0.8;
    bMute.onclick = () => {
      if (video.muted || video.volume === 0) { video.muted = false; video.volume = lastVol; }
      else { lastVol = video.volume; video.muted = true; }
    };
    volSlider.oninput = () => {
      const v = Number(volSlider.value) / 100;
      video.volume = v; video.muted = v === 0;
      if (v > 0) lastVol = v;
      paintRange(volSlider, v * 100, '#38bdf8');
    };
    volWrap.appendChild(bMute); volWrap.appendChild(volSlider);

    const bFit = mk(ICON_FIT, 'Căn khít tỉ lệ gốc (R)', 'fit icon-only');
    bFit.onclick = () => fit(pipWin, video, pipWin.innerWidth);
    const bBack = mk(ICON_BACK, 'Quay lại trang', 'back icon-only');
    bBack.onclick = () => pipWin.close();
    right.appendChild(speedDd.wrap); right.appendChild(volWrap); right.appendChild(bFit); right.appendChild(bBack);
    bar.appendChild(left); bar.appendChild(right);
    controls.appendChild(bar);
    pipWin.document.body.appendChild(controls);

    pipWin.document.addEventListener('click', () => speedDd.close());

    const grip = pipWin.document.createElement('div'); grip.className = 'crb-pip-grip'; grip.innerHTML = ICON_GRIP;
    pipWin.document.body.appendChild(grip);
    let dragG = false, sx = 0, sy = 0, sw = 0, sr = ratio;
    grip.addEventListener('pointerdown', (e) => { e.preventDefault(); dragG = true; sx = e.screenX; sy = e.screenY; sw = pipWin.innerWidth; sr = getRatio(video); grip.setPointerCapture(e.pointerId); });
    pipWin.addEventListener('pointermove', (e) => { if (!dragG) return; const dx = e.screenX - sx, dy = e.screenY - sy; fit(pipWin, video, sw + (Math.abs(dx) >= Math.abs(dy * sr) ? dx : dy * sr)); });
    pipWin.addEventListener('pointerup', () => { dragG = false; });

    pipWin.addEventListener('resize', () => {
      if (dragG || Date.now() < ignoreUntil) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const dw = Math.abs(pipWin.innerWidth - lastW), dh = Math.abs(pipWin.innerHeight - lastH);
        if (dw < 4 && dh < 4) return;
        const ch = controls.offsetHeight || 66;
        fit(pipWin, video, dw >= dh ? pipWin.innerWidth : Math.round((pipWin.innerHeight - ch) * getRatio(video)));
      }, 140);
    });

    const syncIcon = () => { bPlay.innerHTML = video.paused ? ICON_PLAY : ICON_PAUSE; };
    const syncTime = () => {
      if (!draggingSeek && Number.isFinite(video.duration) && video.duration > 0) {
        const pct = (video.currentTime / video.duration) * 100;
        seek.value = String(Math.round(pct * 10));
        paintRange(seek, pct, '#ff4f6d');
        tCur.textContent = fmt(video.currentTime);
        tDur.textContent = fmt(video.duration);
      }
    };
    const syncVol = () => {
      const muted = video.muted || video.volume === 0;
      bMute.innerHTML = muted ? ICON_MUTE : ICON_VOL;
      bMute.classList.toggle('is-muted', muted);
      const pct = muted ? 0 : Math.round(video.volume * 100);
      volSlider.value = String(pct);
      paintRange(volSlider, pct, '#38bdf8');
    };
    video.addEventListener('play', syncIcon);
    video.addEventListener('pause', syncIcon);
    video.addEventListener('timeupdate', syncTime);
    video.addEventListener('volumechange', syncVol);
    video.addEventListener('ratechange', speedDd.syncRate);
    syncTime();
    setTimeout(() => fit(pipWin, video, pipWin.innerWidth), 120);

    pipWin.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { speedDd.close(); return; }
      if (e.code === 'Space') { e.preventDefault(); bPlay.click(); }
      else if (e.key === 'ArrowLeft') { video.currentTime = Math.max(0, video.currentTime - 5); }
      else if (e.key === 'ArrowRight') { video.currentTime = Math.min(video.duration || 0, video.currentTime + 5); }
      else if (e.key.toLowerCase() === 'r') bFit.click();
      else if (e.key.toLowerCase() === 'm') bMute.click();
    });

    pipWin.addEventListener('pagehide', () => {
      video.removeEventListener('play', syncIcon);
      video.removeEventListener('pause', syncIcon);
      video.removeEventListener('timeupdate', syncTime);
      video.removeEventListener('volumechange', syncVol);
      video.removeEventListener('ratechange', speedDd.syncRate);
      restoreVideo();
    });
  }

  window.addEventListener('crb:open-pip', (e) => {
    const v = (e.detail && e.detail.video) || pickBestVideo();
    if (!v) return;
    e.preventDefault();
    openGenericPiP(v);
  });
  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      openGenericPiP(pickBestVideo());
    }
  });
})();
