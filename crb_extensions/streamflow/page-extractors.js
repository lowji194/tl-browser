// page-extractors.js - Phát hiện luồng Video / Audio / Phụ đề trực tiếp trên trang
// (YouTube SPA-safe qua #movie_player.getPlayerResponse(), TikTok, Facebook, og:video).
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
    if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    return `${Math.round(n / 1024)} KB`;
  }

  function qualityTierName(height) {
    if (height >= 2160) return '4K';
    if (height >= 1440) return '2K';
    if (height >= 1080) return 'Full HD';
    if (height >= 720) return 'HD';
    if (height >= 480) return 'Tiêu chuẩn';
    if (height >= 360) return 'Trung bình';
    if (height >= 240) return 'Thấp';
    return 'Di động';
  }

  function getLiveYouTubePlayerResponse() {
    try {
      const mp = document.querySelector('#movie_player');
      if (mp && typeof mp.getPlayerResponse === 'function') {
        const live = mp.getPlayerResponse();
        if (live && live.streamingData) return live;
      }
    } catch {}
    const pr = window.ytInitialPlayerResponse;
    if (pr && pr.streamingData) return pr;
    return null;
  }

  function extractYouTube() {
    if (!location.hostname.includes('youtube.com')) return null;
    if (!location.pathname.startsWith('/watch') &&
        !location.pathname.startsWith('/shorts/')) {
      return { items: [], title: '' };
    }
    const pr = getLiveYouTubePlayerResponse();
    if (!pr) return null;
    const sd = pr.streamingData || {};
    const title = cleanTitle(pr?.videoDetails?.title || document.title);
    const items = [];

    // 1. Best audio track (used both for Audio download and merging with adaptive HD video)
    const adaptive = Array.isArray(sd.adaptiveFormats) ? sd.adaptiveFormats : [];
    const audios = adaptive
      .filter((f) => f && f.url && String(f.mimeType || '').startsWith('audio/'))
      .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
    const bestAudio = audios.find((a) => String(a.mimeType || '').includes('mp4a')) || audios[0] || null;

    // 2. Direct muxed formats (video + audio ready)
    const seenRes = new Set();
    const muxed = Array.isArray(sd.formats) ? sd.formats : [];
    for (const f of muxed) {
      if (!f || !f.url) continue;
      const mime = String(f.mimeType || '').split(';')[0] || 'video/mp4';
      const ext = mime.includes('webm') ? 'webm' : 'mp4';
      const h = Number(f.height) || parseInt(f.qualityLabel, 10) || 360;
      const q = f.qualityLabel || `${h}p`;
      seenRes.add(h);
      items.push({
        id: `yt-muxed-${f.itag || q}`,
        category: 'video',
        tier: qualityTierName(h),
        url: f.url,
        type: ext,
        ext: `.${ext}`,
        quality: q,
        height: h,
        title: `${title} (${q})`,
        filename: `${title} (${q}).${ext}`,
        referer: location.href,
        size: Number(f.contentLength || 0),
        sizeLabel: formatSize(f.contentLength),
        useNativeMulti: true,
        source: 'youtube'
      });
    }

    // 3. Adaptive HD video + auto-merge best audio
    const videos = adaptive
      .filter((f) => f && f.url && String(f.mimeType || '').startsWith('video/mp4'))
      .sort((a, b) => (Number(b.height) || 0) - (Number(a.height) || 0));
    for (const v of videos) {
      const h = Number(v.height) || parseInt(v.qualityLabel, 10) || 0;
      if (h < 144 || seenRes.has(h)) continue;
      seenRes.add(h);
      const q = v.qualityLabel || `${h}p`;
      const totalSize = (Number(v.contentLength) || 0) + (bestAudio ? Number(bestAudio.contentLength) || 0 : 0);
      items.push({
        id: `yt-hd-${v.itag || q}`,
        category: 'video',
        tier: qualityTierName(h),
        url: v.url,
        audioUrl: bestAudio ? bestAudio.url : '',
        type: 'mp4',
        ext: '.mp4',
        quality: q,
        height: h,
        title: `${title} (${q})`,
        filename: `${title} (${q}).mp4`,
        referer: location.href,
        size: totalSize,
        sizeLabel: formatSize(totalSize),
        useNativeMulti: true,
        source: 'youtube'
      });
    }

    items.sort((a, b) => (b.height || 0) - (a.height || 0));

    // 4. Audio-only entry
    if (bestAudio && bestAudio.url) {
      const kbps = bestAudio.bitrate ? `${Math.round(bestAudio.bitrate / 1000)}kbps` : 'HD';
      const isWebm = String(bestAudio.mimeType || '').includes('webm');
      const ext = isWebm ? 'webm' : 'm4a';
      items.push({
        id: `yt-audio-${bestAudio.itag || 'best'}`,
        category: 'audio',
        tier: 'Âm thanh',
        url: bestAudio.url,
        type: ext,
        ext: `.${ext}`,
        quality: kbps,
        title: `${title} (Audio)`,
        filename: `${title}.${ext}`,
        referer: location.href,
        size: Number(bestAudio.contentLength || 0),
        sizeLabel: formatSize(bestAudio.contentLength),
        useNativeMulti: true,
        source: 'youtube'
      });
    }

    // 5. Subtitles / Captions (SRT/VTT)
    const tracks = pr?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    if (Array.isArray(tracks)) {
      const seenLang = new Set();
      for (const tr of tracks) {
        if (!tr || !tr.baseUrl || seenLang.has(tr.languageCode)) continue;
        seenLang.add(tr.languageCode);
        const langName = tr.name?.simpleText || tr.name?.runs?.[0]?.text || tr.languageCode || 'Phụ đề';
        const vttUrl = tr.baseUrl.includes('fmt=') ? tr.baseUrl : `${tr.baseUrl}&fmt=vtt`;
        items.push({
          id: `yt-sub-${tr.languageCode}`,
          category: 'sub',
          tier: langName,
          url: vttUrl,
          type: 'vtt',
          ext: '.vtt',
          quality: tr.languageCode || '',
          title: `${title}.${tr.languageCode || 'sub'}`,
          filename: `${title}.${tr.languageCode || 'sub'}.vtt`,
          referer: location.href,
          useNativeMulti: true,
          source: 'youtube'
        });
        if (seenLang.size >= 4) break;
      }
    }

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
      const h = Number(item.video.height) || 720;
      return {
        title,
        items: [{
          id: `tt-${item.id || 'main'}`,
          category: 'video',
          tier: qualityTierName(h),
          url,
          type: 'mp4',
          ext: '.mp4',
          quality: `${h}p`,
          height: h,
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
        category: 'video',
        tier: isHls ? 'Luồng HLS' : 'HD',
        url,
        type: isHls ? 'hls' : 'mp4',
        ext: '.mp4',
        quality: isHls ? 'HLS' : 'HD',
        title,
        filename: `${title}.mp4`,
        referer: location.href,
        useNativeMulti: !isHls,
        source: 'meta'
      }]
    };
  }

  function scan() {
    const res = extractYouTube() || extractTikTok() || extractMetaVideo();
    if (!res) return;
    const sig = res.items.map((x) => `${x.id}:${(x.url || '').slice(0, 64)}`).join('|');
    if (sig === lastSig) return;
    lastSig = sig;
    window.postMessage({
      type: 'crb-sfp:page-media',
      title: res.title,
      items: res.items
    }, '*');
  }

  window.addEventListener('yt-navigate-finish', () => { lastSig = ''; setTimeout(scan, 500); });
  window.addEventListener('popstate', () => { lastSig = ''; setTimeout(scan, 500); });
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.type === 'crb-sfp:rescan') {
      lastSig = '';
      scan();
    }
  });
  setTimeout(scan, 600);
  setInterval(scan, 2500);
})();
