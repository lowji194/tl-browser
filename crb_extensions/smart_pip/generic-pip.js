// generic-pip.js - Trình phát PiP gọn gàng cho Facebook & mọi trang video khác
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
  const ICON_FIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
  const ICON_BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';

  let hoveredVideo = null;
  let activePip = null;
  let originalParent = null;
  let originalNext = null;
  let activeVideo = null;
  let hideTimer = null;

  const btnFloat = document.createElement('button');
  btnFloat.type = 'button';
  btnFloat.className = 'crb-float-pip-btn';
  btnFloat.innerHTML = `${ICON_PIP}<span>PiP</span>`;
  btnFloat.title = 'Mở cửa sổ nổi (Alt+P)';
  (document.documentElement || document.body).appendChild(btnFloat);

  function positionFor(video) {
    const r = video.getBoundingClientRect();
    if (r.width < 200 || r.height < 120 || r.bottom < 0 || r.top > window.innerHeight) {
      btnFloat.classList.remove('visible');
      return;
    }
    btnFloat.style.top = `${Math.max(8, r.top + 10)}px`;
    btnFloat.style.left = `${Math.max(8, r.right - 68)}px`;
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
    if (activeVideo && originalParent) {
      try { originalParent.insertBefore(activeVideo, originalNext || null); } catch {}
    }
    activeVideo = null;
    originalParent = null;
    originalNext = null;
    activePip = null;
  }

  async function openGenericPiP(video) {
    if (!video) return;
    if (activePip) {
      try { activePip.close(); } catch {}
      return;
    }
    if (!window.documentPictureInPicture || !window.documentPictureInPicture.requestWindow) {
      try { await video.requestPictureInPicture(); } catch {}
      return;
    }

    const ratio = video.videoWidth && video.videoHeight ? (video.videoWidth / video.videoHeight) : (16 / 9);
    const w = 440;
    const h = Math.max(220, Math.min(680, Math.round(w / ratio) + 44));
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
    originalParent = video.parentNode;
    originalNext = video.nextSibling;
    activeVideo = video;
    activePip = pipWin;
    stage.appendChild(video);
    pipWin.document.body.appendChild(stage);

    const bar = pipWin.document.createElement('div');
    bar.className = 'crb-pip-bar';
    const left = pipWin.document.createElement('div'); left.className = 'crb-pip-grp';
    const right = pipWin.document.createElement('div'); right.className = 'crb-pip-grp';
    const mk = (html, title) => {
      const b = pipWin.document.createElement('button');
      b.type = 'button'; b.className = 'crb-pip-btn'; b.innerHTML = html; b.title = title;
      return b;
    };

    const bPlay = mk(video.paused ? ICON_PLAY : ICON_PAUSE, 'Phát / Tạm dừng');
    bPlay.onclick = () => { if (video.paused) video.play().catch(() => {}); else video.pause(); };
    const syncIcon = () => { bPlay.innerHTML = video.paused ? ICON_PLAY : ICON_PAUSE; };
    video.addEventListener('play', syncIcon);
    video.addEventListener('pause', syncIcon);

    const bBack = mk('-5s', 'Tua lùi 5 giây');
    bBack.onclick = () => { video.currentTime = Math.max(0, video.currentTime - 5); };
    const bFwd = mk('+5s', 'Tua tới 5 giây');
    bFwd.onclick = () => { video.currentTime = Math.min(video.duration || 0, video.currentTime + 5); };
    left.appendChild(bPlay); left.appendChild(bBack); left.appendChild(bFwd);

    let rIdx = Math.max(0, RATES.indexOf(video.playbackRate));
    const bRate = mk(`${video.playbackRate}x`, 'Tốc độ phát');
    bRate.onclick = () => {
      rIdx = (rIdx + 1) % RATES.length;
      video.playbackRate = RATES[rIdx];
      bRate.textContent = `${RATES[rIdx]}x`;
    };
    const bFit = mk(ICON_FIT, 'Căn khít tỉ lệ (R)');
    bFit.onclick = () => {
      if (!video.videoWidth || !video.videoHeight) return;
      const cw = Math.max(300, Math.min(720, pipWin.outerWidth || 440));
      const chromeH = Math.max(44, (pipWin.outerHeight - pipWin.innerHeight) + 44);
      try { pipWin.resizeTo(cw, Math.round(cw / (video.videoWidth / video.videoHeight) + chromeH)); } catch {}
    };
    const bClose = mk(ICON_BACK, 'Quay lại trang');
    bClose.onclick = () => pipWin.close();
    right.appendChild(bRate); right.appendChild(bFit); right.appendChild(bClose);

    bar.appendChild(left); bar.appendChild(right);
    pipWin.document.body.appendChild(bar);
    pipWin.addEventListener('pagehide', () => {
      video.removeEventListener('play', syncIcon);
      video.removeEventListener('pause', syncIcon);
      restoreVideo();
    });
  }

  document.addEventListener('pointerover', (e) => {
    const v = e.target && e.target.closest ? e.target.closest('video') : null;
    if (v) {
      hoveredVideo = v;
      clearTimeout(hideTimer);
      positionFor(v);
    }
  }, true);

  document.addEventListener('pointerout', (e) => {
    if (e.target && e.target.tagName === 'VIDEO') {
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => {
        if (!btnFloat.matches(':hover')) btnFloat.classList.remove('visible');
      }, 1500);
    }
  }, true);

  btnFloat.addEventListener('click', (e) => {
    e.stopPropagation();
    btnFloat.classList.remove('visible');
    openGenericPiP(pickBestVideo());
  });

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      openGenericPiP(pickBestVideo());
    }
  });
})();
