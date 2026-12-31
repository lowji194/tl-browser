// generic-pip.js - Trình phát PiP chuẩn TikDrama gọn gàng cho Facebook & mọi trang video khác
// (KHÔNG có giao diện drama, KHÔNG có danh sách phát).
(function () {
  'use strict';
  if (window.__CRB_GENERIC_PIP_READY__) return;
  window.__CRB_GENERIC_PIP_READY__ = true;

  const host = location.hostname;
  if (host.includes('tiktok.com') || host.includes('youtube.com')) return;

  const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
  const ICON_PIP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><rect x="11" y="11" width="8" height="6" rx="1" fill="currentColor"/></svg>';
  const ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5Z"/></svg>';
  const ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>';
  const ICON_VOL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.8a9 9 0 0 1 0 12.4"/></svg>';
  const ICON_MUTE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="m22 9-6 6M16 9l6 6"/></svg>';
  const ICON_FIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
  const ICON_BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
  const ICON_GRIP = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M14 6 6 14M14 10.5 10.5 14"/></svg>';

  const LOCKED_CSS =
    'width:100%!important;height:100%!important;max-width:100%!important;max-height:100%!important;' +
    'position:static!important;left:0!important;top:0!important;transform:none!important;margin:0!important;object-fit:contain!important;display:block!important;background:#000!important;';

  let hoveredVideo = null, activePip = null, activeVideo = null;
  let origParent = null, origNext = null, origStyle = null, styleObserver = null;
  let hideTimer = null, resizeTimer = null, ignoreUntil = 0, lastW = 0, lastH = 0;

  const btnFloat = document.createElement('button');
  btnFloat.type = 'button';
  btnFloat.className = 'crb-float-pip-btn';
  btnFloat.innerHTML = `${ICON_PIP}<span>PiP</span>`;
  btnFloat.title = 'Mở cửa sổ nổi (Alt+P)';
  (document.documentElement || document.body).appendChild(btnFloat);

  function fmt(sec) {
    const n = Number.isFinite(sec) && sec > 0 ? Math.floor(sec) : 0;
    return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  }
  function getRatio(v) {
    return (v && v.videoWidth > 0 && v.videoHeight > 0) ? (v.videoWidth / v.videoHeight) : (16 / 9);
  }

  function positionFor(video) {
    const r = video.getBoundingClientRect();
    if (r.width < 200 || r.height < 120 || r.bottom < 0 || r.top > window.innerHeight) {
      btnFloat.classList.remove('visible');
      return;
    }
    btnFloat.style.top = `${Math.max(8, r.top + 10)}px`;
    btnFloat.style.left = `${Math.max(8, r.right - 72)}px`;
    btnFloat.classList.add('visible');
  }

  function pickBestVideo() {
    if (hoveredVideo && hoveredVideo.isConnected) return hoveredVideo;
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
    const chromeH = ctrl ? ctrl.offsetHeight : 64;
    const fw = Math.max(0, pipWin.outerWidth - pipWin.innerWidth);
    const fh = Math.max(0, pipWin.outerHeight - pipWin.innerHeight);
    const maxW = Math.max(340, (screen.availWidth || 1920) - 80 - fw);
    const maxH = Math.max(240, (screen.availHeight || 1080) - 80 - fh);
    let tw = Math.max(ratio < 1 ? 260 : 340, Math.min(maxW, Math.round(desiredW)));
    let th = Math.round(tw / ratio) + chromeH;
    if (th > maxH) { th = maxH; tw = Math.round(Math.max(150, th - chromeH) * ratio); }
    lastW = tw; lastH = th; ignoreUntil = Date.now() + 260;
    try { pipWin.resizeTo(Math.round(tw + fw), Math.round(th + fh)); } catch {}
  }

  async function openGenericPiP(video) {
    if (!video) return;
    if (activePip) { try { activePip.close(); } catch {} return; }
    if (!window.documentPictureInPicture || !window.documentPictureInPicture.requestWindow) {
      try { await video.requestPictureInPicture(); } catch {}
      return;
    }

    const ratio = getRatio(video);
    const w = ratio < 1 ? 360 : 520;
    const h = Math.max(250, Math.min((screen.availHeight || 900) - 80, Math.round(w / ratio) + 64));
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
    seek.oninput = () => { draggingSeek = true; if (Number.isFinite(video.duration)) tCur.textContent = fmt((Number(seek.value) / 1000) * video.duration); };
    seek.onchange = () => { if (Number.isFinite(video.duration) && video.duration > 0) video.currentTime = (Number(seek.value) / 1000) * video.duration; draggingSeek = false; };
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

    const bPlay = mk(video.paused ? ICON_PLAY : ICON_PAUSE, 'Phát / Tạm dừng', 'play');
    bPlay.onclick = () => { if (video.paused) video.play().catch(() => {}); else video.pause(); };
    left.appendChild(bPlay);

    let rIdx = Math.max(0, RATES.indexOf(video.playbackRate));
    const bRate = mk(`${video.playbackRate}x`, 'Tốc độ phát', 'rate');
    bRate.onclick = () => { rIdx = (rIdx + 1) % RATES.length; video.playbackRate = RATES[rIdx]; bRate.textContent = `${RATES[rIdx]}x`; };
    const bMute = mk(video.muted ? ICON_MUTE : ICON_VOL, 'Bật / Tắt tiếng');
    bMute.onclick = () => { video.muted = !video.muted; bMute.innerHTML = video.muted ? ICON_MUTE : ICON_VOL; };
    const bFit = mk(ICON_FIT, 'Căn khít tỉ lệ gốc (R)');
    bFit.onclick = () => fit(pipWin, video, pipWin.innerWidth);
    const bBack = mk(ICON_BACK, 'Quay lại trang', 'back');
    bBack.onclick = () => pipWin.close();
    right.appendChild(bRate); right.appendChild(bMute); right.appendChild(bFit); right.appendChild(bBack);
    bar.appendChild(left); bar.appendChild(right);
    controls.appendChild(bar);
    pipWin.document.body.appendChild(controls);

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
        const ch = controls.offsetHeight || 64;
        fit(pipWin, video, dw >= dh ? pipWin.innerWidth : Math.round((pipWin.innerHeight - ch) * getRatio(video)));
      }, 140);
    });

    const syncIcon = () => { bPlay.innerHTML = video.paused ? ICON_PLAY : ICON_PAUSE; };
    const syncTime = () => {
      if (!draggingSeek && Number.isFinite(video.duration) && video.duration > 0) {
        seek.value = String(Math.round((video.currentTime / video.duration) * 1000));
        tCur.textContent = fmt(video.currentTime);
        tDur.textContent = fmt(video.duration);
      }
    };
    const syncVol = () => { bMute.innerHTML = video.muted ? ICON_MUTE : ICON_VOL; };
    video.addEventListener('play', syncIcon);
    video.addEventListener('pause', syncIcon);
    video.addEventListener('timeupdate', syncTime);
    video.addEventListener('volumechange', syncVol);
    setTimeout(() => fit(pipWin, video, pipWin.innerWidth), 120);

    pipWin.addEventListener('pagehide', () => {
      video.removeEventListener('play', syncIcon);
      video.removeEventListener('pause', syncIcon);
      video.removeEventListener('timeupdate', syncTime);
      video.removeEventListener('volumechange', syncVol);
      restoreVideo();
    });
  }

  document.addEventListener('pointerover', (e) => {
    const v = e.target && e.target.closest ? e.target.closest('video') : null;
    if (v) { hoveredVideo = v; clearTimeout(hideTimer); positionFor(v); }
  }, true);
  document.addEventListener('pointerout', (e) => {
    if (e.target && e.target.tagName === 'VIDEO') {
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => { if (!btnFloat.matches(':hover')) btnFloat.classList.remove('visible'); }, 1500);
    }
  }, true);
  btnFloat.addEventListener('click', (e) => { e.stopPropagation(); btnFloat.classList.remove('visible'); openGenericPiP(pickBestVideo()); });
  document.addEventListener('keydown', (e) => { if (e.altKey && e.key.toLowerCase() === 'p') { e.preventDefault(); openGenericPiP(pickBestVideo()); } });
})();
