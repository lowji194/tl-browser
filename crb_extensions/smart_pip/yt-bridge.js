// yt-bridge.js - Đồng bộ hai chiều âm lượng thực (0-100%) và chất lượng với #movie_player của YouTube.
(function () {
  'use strict';
  if (window.__CRB_YT_VOL_BRIDGE__) return;
  window.__CRB_YT_VOL_BRIDGE__ = true;

  function getPlayer() {
    const mp = document.querySelector('#movie_player');
    if (mp && typeof mp.getVolume === 'function' && typeof mp.setVolume === 'function') return mp;
    return null;
  }

  function pushState() {
    const mp = getPlayer();
    if (!mp) return;
    try {
      const vol = Number(mp.getVolume());
      const muted = Boolean(mp.isMuted && mp.isMuted());
      if (Number.isFinite(vol)) {
        window.postMessage({ type: 'crb-yt:volume-state', volume: vol, muted }, '*');
      }
    } catch {}
  }

  function pushQuality() {
    const mp = getPlayer();
    if (!mp) return;
    try {
      const levels = typeof mp.getAvailableQualityLevels === 'function'
        ? (mp.getAvailableQualityLevels() || []).filter(Boolean)
        : [];
      const current = typeof mp.getPlaybackQuality === 'function'
        ? String(mp.getPlaybackQuality() || 'auto')
        : 'auto';
      window.postMessage({ type: 'crb-yt:quality-state', levels, current }, '*');
    } catch {}
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'crb-yt:get-volume') {
      pushState();
    } else if (e.data.type === 'crb-yt:set-volume') {
      const mp = getPlayer();
      if (!mp) return;
      try {
        if (typeof e.data.volume === 'number' && Number.isFinite(e.data.volume)) {
          const v = Math.max(0, Math.min(100, Math.round(e.data.volume)));
          mp.setVolume(v);
        }
        if (typeof e.data.muted === 'boolean') {
          if (e.data.muted && typeof mp.mute === 'function') mp.mute();
          else if (!e.data.muted && typeof mp.unMute === 'function') mp.unMute();
        }
      } catch {}
      pushState();
    } else if (e.data.type === 'crb-yt:get-quality') {
      pushQuality();
    } else if (e.data.type === 'crb-yt:set-quality') {
      const mp = getPlayer();
      if (!mp) return;
      const q = String(e.data.quality || 'auto');
      try {
        if (typeof mp.setPlaybackQualityRange === 'function') {
          mp.setPlaybackQualityRange(q, q);
        }
        if (typeof mp.setPlaybackQuality === 'function') {
          mp.setPlaybackQuality(q);
        }
      } catch {}
      setTimeout(pushQuality, 180);
    }
  });
})();
