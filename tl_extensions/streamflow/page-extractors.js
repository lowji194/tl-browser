// page-extractors.js - Phát hiện luồng Video / Audio / HLS (.m3u8) / Phụ đề trực tiếp trên trang
// (YouTube InnerTube ANDROID_VR/ANDROID/IOS không bị mã hóa chữ ký + fallback #movie_player, TikTok, og:video).
(function () {
  'use strict';
  if (window.__CRB_PAGE_EXTRACTOR_READY__) return;
  window.__CRB_PAGE_EXTRACTOR_READY__ = true;

  let lastSig = '';
  let lastYtVid = '';
  let fetchingYt = false;

  const YT_CLIENTS = [
    {
      name: 'ANDROID_VR',
      context: {
        client: {
          clientName: 'ANDROID_VR',
          clientVersion: '1.60.19',
          deviceMake: 'Oculus',
          deviceModel: 'Quest 3',
          osName: 'Android',
          osVersion: '12L',
          hl: 'vi'
        }
      }
    },
    {
      name: 'ANDROID',
      context: {
        client: {
          clientName: 'ANDROID',
          clientVersion: '20.10.38',
          androidSdkVersion: 34,
          osName: 'Android',
          osVersion: '14',
          hl: 'vi'
        }
      }
    },
    {
      name: 'IOS',
      context: {
        client: {
          clientName: 'IOS',
          clientVersion: '20.10.4',
          deviceMake: 'Apple',
          deviceModel: 'iPhone16,2',
          osName: 'iOS',
          osVersion: '18.3.0.22D63',
          hl: 'vi'
        }
      }
    }
  ];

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
    if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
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

  function getCurrentYouTubeVideoId() {
    try {
      const mp = document.querySelector('#movie_player');
      if (mp && typeof mp.getVideoData === 'function') {
        const vd = mp.getVideoData();
        if (vd && vd.video_id) return String(vd.video_id);
      }
    } catch {}
    const u = new URL(location.href);
    if (u.pathname.startsWith('/watch')) return u.searchParams.get('v') || '';
    const m = u.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{6,})/);
    return m ? m[1] : '';
  }

  function getLiveYouTubePlayerResponse() {
    try {
      const mp = document.querySelector('#movie_player');
      if (mp && typeof mp.getPlayerResponse === 'function') {
        const live = mp.getPlayerResponse();
        if (live && (live.streamingData || live.captions)) return live;
      }
    } catch {}
    return window.ytInitialPlayerResponse || null;
  }

  function parsePlayerResponseToItems(pr, captionPr, videoId) {
    const sd = (pr && pr.streamingData) || {};
    const title = cleanTitle(
      pr?.videoDetails?.title ||
      captionPr?.videoDetails?.title ||
      document.title
    );
    const items = [];

    const adaptive = Array.isArray(sd.adaptiveFormats) ? sd.adaptiveFormats : [];
    const audios = adaptive
      .filter((f) => f && f.url && String(f.mimeType || '').startsWith('audio/'))
      .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
    const bestAudio = audios.find((a) => String(a.mimeType || '').includes('mp4a')) || audios[0] || null;

    // 1. Direct muxed formats (video + audio sẵn sàng)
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
        id: `yt-muxed-${videoId}-${f.itag || q}`,
        category: 'video',
        tier: qualityTierName(h),
        url: f.url,
        type: ext,
        ext: `.${ext}`,
        format: ext.toUpperCase(),
        isDirect: true,
        quality: q,
        qualityLabel: `${qualityTierName(h)} ${q}`,
        height: h,
        title: `${title} (${q})`,
        filename: `${title} (${q}).${ext}`,
        referer: location.href,
        contentLength: Number(f.contentLength || 0),
        size: Number(f.contentLength || 0),
        sizeLabel: formatSize(f.contentLength),
        useNativeMulti: true,
        source: 'youtube'
      });
    }

    // 2. Adaptive HD video (4K/2K/1080p/720p/...) + tự ghép audio tốt nhất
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
        id: `yt-hd-${videoId}-${v.itag || q}`,
        category: 'video',
        tier: qualityTierName(h),
        url: v.url,
        audioUrl: bestAudio ? bestAudio.url : '',
        type: 'mp4',
        ext: '.mp4',
        format: 'MP4',
        isDirect: true,
        quality: q,
        qualityLabel: `${qualityTierName(h)} ${q}`,
        height: h,
        title: `${title} (${q})`,
        filename: `${title} (${q}).mp4`,
        referer: location.href,
        contentLength: totalSize,
        size: totalSize,
        sizeLabel: formatSize(totalSize),
        useNativeMulti: true,
        source: 'youtube'
      });
    }

    items.sort((a, b) => (b.height || 0) - (a.height || 0));

    // 3. HLS Manifest (.m3u8) nếu có (IOS / livestream)
    if (sd.hlsManifestUrl) {
      items.push({
        id: `yt-hls-${videoId}`,
        category: 'video',
        tier: 'Luồng HLS',
        url: sd.hlsManifestUrl,
        type: 'hls',
        ext: '.m3u8',
        format: 'HLS',
        isDirect: false,
        quality: 'HLS',
        qualityLabel: 'HLS đa chất lượng',
        height: 100,
        title: `${title} (HLS)`,
        filename: `${title}.mp4`,
        referer: location.href,
        useNativeMulti: false,
        source: 'youtube'
      });
    }

    // 4. Audio-only
    if (bestAudio && bestAudio.url) {
      const kbps = bestAudio.bitrate ? `${Math.round(bestAudio.bitrate / 1000)}kbps` : 'HD';
      const isWebm = String(bestAudio.mimeType || '').includes('webm');
      const ext = isWebm ? 'webm' : 'm4a';
      items.push({
        id: `yt-audio-${videoId}-${bestAudio.itag || 'best'}`,
        category: 'audio',
        tier: 'Âm thanh',
        url: bestAudio.url,
        type: ext,
        ext: `.${ext}`,
        format: ext.toUpperCase(),
        isDirect: true,
        quality: kbps,
        qualityLabel: `Audio ${kbps}`,
        title: `${title} (Audio)`,
        filename: `${title}.${ext}`,
        referer: location.href,
        contentLength: Number(bestAudio.contentLength || 0),
        size: Number(bestAudio.contentLength || 0),
        sizeLabel: formatSize(bestAudio.contentLength),
        useNativeMulti: true,
        source: 'youtube'
      });
    }

    // 5. Phụ đề (.vtt)
    const tracks =
      pr?.captions?.playerCaptionsTracklistRenderer?.captionTracks ||
      captionPr?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
    if (Array.isArray(tracks)) {
      const seenLang = new Set();
      for (const tr of tracks) {
        if (!tr || !tr.baseUrl || seenLang.has(tr.languageCode)) continue;
        seenLang.add(tr.languageCode);
        const langName = tr.name?.simpleText || tr.name?.runs?.[0]?.text || tr.languageCode || 'Phụ đề';
        const vttUrl = tr.baseUrl.includes('fmt=') ? tr.baseUrl : `${tr.baseUrl}&fmt=vtt`;
        items.push({
          id: `yt-sub-${videoId}-${tr.languageCode}`,
          category: 'sub',
          tier: langName,
          url: vttUrl,
          type: 'vtt',
          ext: '.vtt',
          format: 'VTT',
          isDirect: true,
          quality: tr.languageCode || '',
          qualityLabel: langName,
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

  async function fetchInnerTubePlayer(videoId) {
    for (const cli of YT_CLIENTS) {
      try {
        const res = await fetch('/youtubei/v1/player?prettyPrint=false', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            videoId,
            context: cli.context,
            contentCheckOk: true,
            racyCheckOk: true
          })
        });
        if (!res.ok) continue;
        const json = await res.json();
        const sd = json && json.streamingData;
        const hasUrl =
          sd &&
          ((Array.isArray(sd.formats) && sd.formats.some((f) => f && f.url)) ||
            (Array.isArray(sd.adaptiveFormats) && sd.adaptiveFormats.some((f) => f && f.url)) ||
            Boolean(sd.hlsManifestUrl));
        if (hasUrl) return json;
      } catch {}
    }
    return null;
  }

  async function extractYouTube(force = false) {
    if (!location.hostname.includes('youtube.com')) return null;
    if (!location.pathname.startsWith('/watch') && !location.pathname.startsWith('/shorts/')) {
      lastYtVid = '';
      return { items: [], title: '' };
    }
    const videoId = getCurrentYouTubeVideoId();
    if (!videoId) return null;
    if (!force && videoId === lastYtVid && lastSig) return null;
    if (fetchingYt) return null;
    fetchingYt = true;
    try {
      const captionPr = getLiveYouTubePlayerResponse();
      const apiPr = await fetchInnerTubePlayer(videoId);
      if (getCurrentYouTubeVideoId() !== videoId) return null;
      const merged = apiPr || captionPr;
      if (!merged) return null;
      lastYtVid = videoId;
      return parsePlayerResponseToItems(merged, captionPr, videoId);
    } finally {
      fetchingYt = false;
    }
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
          format: 'MP4',
          isDirect: true,
          quality: `${h}p`,
          qualityLabel: `${qualityTierName(h)} ${h}p`,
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
        ext: isHls ? '.m3u8' : '.mp4',
        format: isHls ? 'HLS' : 'MP4',
        isDirect: !isHls,
        quality: isHls ? 'HLS' : 'HD',
        qualityLabel: isHls ? 'Luồng HLS' : 'Video HD',
        title,
        filename: `${title}.mp4`,
        referer: location.href,
        useNativeMulti: !isHls,
        source: 'meta'
      }]
    };
  }

  async function scan(force = false) {
    let res = null;
    if (location.hostname.includes('youtube.com')) {
      res = await extractYouTube(force);
    } else {
      res = extractTikTok() || extractMetaVideo();
    }
    if (!res) return;
    const sig = res.items.map((x) => `${x.id}:${(x.url || '').slice(0, 48)}`).join('|');
    if (!force && sig === lastSig) return;
    lastSig = sig;
    window.postMessage({
      type: 'crb-sfp:page-media',
      title: res.title,
      items: res.items
    }, '*');
  }

  window.addEventListener('yt-navigate-finish', () => { lastSig = ''; lastYtVid = ''; setTimeout(() => scan(true), 450); });
  window.addEventListener('popstate', () => { lastSig = ''; lastYtVid = ''; setTimeout(() => scan(true), 450); });
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.type === 'crb-sfp:rescan') {
      lastSig = '';
      scan(true);
    }
  });
  setTimeout(() => scan(true), 450);
  setInterval(() => scan(false), 3000);
})();
