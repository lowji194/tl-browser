// page-extractors.js - Phát hiện luồng video chất lượng cao trực tiếp trên trang
// (YouTube non-DRM, TikTok, Facebook, og:video). Chạy trong MAIN world.
(function () {
  'use strict';
  if (window.__CRB_PAGE_EXTRACTOR_READY__) return;
  window.__CRB_PAGE_EXTRACTOR_READY__ = true;

  let lastSig = '';

  function cleanTitle(t) {
    return String(t || document.title || 'video')
      .replace(/\s*-\s*YouTube$/i, '')
      .replace(/[\\/:*?"<>|]/g, '_')
      .trim()
      .slice(0, 120) || 'video';
  }

  function formatSize(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n <= 0) return '';
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function extractYouTube() {
    const host = location.hostname;
    if (!host.includes('youtube.com')) return null;
    if (!location.pathname.startsWith('/watch') &&
        !location.pathname.startsWith('/shorts/')) {
      return { items: [], title: '' };
    }
    const pr = window.ytInitialPlayerResponse;
    const sd = pr && pr.streamingData;
    if (!sd) return null;
    const title = cleanTitle(pr?.videoDetails?.title || document.title);
    const items = [];

    // 1. Direct muxed formats (video + audio, instant download)
    const muxed = Array.isArray(sd.formats) ? sd.formats : [];
    for (const f of muxed) {
      if (!f || !f.url) continue; // skip DRM / ciphered streams cleanly
      const mime = String(f.mimeType || '').split(';')[0] || 'video/mp4';
      const ext = mime.includes('webm') ? 'webm' : 'mp4';
      const label = f.qualityLabel || `${f.height || 360}p`;
      items.push({
        id: `yt-muxed-${f.itag || label}`,
        url: f.url,
        type: ext,
        quality: label,
        title: `${title} (${label})`,
        filename: `${title}.${ext}`,
        referer: location.href,
        size: Number(f.contentLength || 0),
        sizeLabel: formatSize(f.contentLength),
        useNativeMulti: true,
        source: 'youtube'
      });
    }

    // 2. Adaptive video-only + best audio (lossless ffmpeg merge in CRBrowser)
    const adaptive = Array.isArray(sd.adaptiveFormats) ? sd.adaptiveFormats : [];
    const audios = adaptive
      .filter((f) => f && f.url && String(f.mimeType || '').startsWith('audio/'))
      .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
    const bestAudio = audios.find((a) => String(a.mimeType || '').includes('mp4a')) || audios[0] || null;

    const videos = adaptive
      .filter((f) => f && f.url && String(f.mimeType || '').startsWith('video/mp4'))
      .sort((a, b) => (Number(b.height) || 0) - (Number(a.height) || 0));
    const seenRes = new Set(items.map((x) => x.quality));
    for (const v of videos) {
      const label = v.qualityLabel || `${v.height || 0}p`;
      if (seenRes.has(label) || (Number(v.height) || 0) < 360) continue;
      seenRes.add(label);
      const totalSize = (Number(v.contentLength) || 0) + (bestAudio ? Number(bestAudio.contentLength) || 0 : 0);
      items.push({
        id: `yt-hd-${v.itag || label}`,
        url: v.url,
        audioUrl: bestAudio ? bestAudio.url : '',
        type: 'mp4',
        quality: label,
        title: `${title} (${label})`,
        filename: `${title} (${label}).mp4`,
        referer: location.href,
        size: totalSize,
        sizeLabel: formatSize(totalSize),
        useNativeMulti: true,
        source: 'youtube'
      });
    }

    // Sort highest quality first
    items.sort((a, b) => parseInt(b.quality, 10) - parseInt(a.quality, 10));
    return { items, title };
  }

  function extractTikTok() {
    if (!location.hostname.includes('tiktok.com')) return null;
    try {
      const el = document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__');
      if (!el || !el.textContent) return null;
      const data = JSON.parse(el.textContent);
      const item = data?.__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct;
      if (!item || !item.video) return null;
      const url = item.video.playAddr || item.video.downloadAddr;
      if (!url || !/^https?:\/\//.test(url)) return null;
      const title = cleanTitle(item.desc || `tiktok_${item.id || 'video'}`);
      return {
        title,
        items: [{
          id: `tt-${item.id || 'main'}`,
          url,
          type: 'mp4',
          quality: item.video.height ? `${item.video.height}p` : 'HD',
          title,
          filename: `${title}.mp4`,
          referer: location.href,
          useNativeMulti: true,
          source: 'tiktok'
        }]
      };
    } catch {
      return null;
    }
  }

  function extractMetaVideo() {
    const meta = document.querySelector('meta[property="og:video:secure_url"], meta[property="og:video"]');
    const url = meta && meta.content ? meta.content.trim() : '';
    if (!url || !/^https?:\/\//.test(url)) return null;
    const isHls = /\.m3u8(\?|$)/i.test(url);
    const title = cleanTitle(document.title);
    return {
      title,
      items: [{
        id: 'meta-og-video',
        url,
        type: isHls ? 'hls' : 'mp4',
        quality: isHls ? 'HLS' : 'HD',
        title,
        filename: `${title}.${isHls ? 'mp4' : 'mp4'}`,
        referer: location.href,
        useNativeMulti: !isHls,
        source: 'meta'
      }]
    };
  }

  function scan() {
    const res = extractYouTube() || extractTikTok() || extractMetaVideo();
    if (!res) return;
    const sig = res.items.map((x) => `${x.id}:${x.url.slice(0, 80)}`).join('|');
    if (sig === lastSig) return;
    lastSig = sig;
    window.postMessage({
      type: 'crb-sfp:page-media',
      title: res.title,
      items: res.items
    }, '*');
  }

  window.addEventListener('yt-navigate-finish', () => setTimeout(scan, 600));
  window.addEventListener('popstate', () => setTimeout(scan, 600));
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.type === 'crb-sfp:rescan') {
      lastSig = '';
      scan();
    }
  });
  setTimeout(scan, 800);
  setInterval(scan, 3500);
})();
