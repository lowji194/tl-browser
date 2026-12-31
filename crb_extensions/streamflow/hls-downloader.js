// hls-downloader.js - Bộ tải phân đoạn HLS chuẩn (BYTERANGE, AES-128, Audio rời, Transmux MP4)
(function (root) {
  'use strict';

  async function fetchBufferWithRange(url, byteRange, signal) {
    const headers = {};
    if (byteRange) {
      headers.Range = `bytes=${byteRange.start}-${byteRange.end}`;
    }
    const res = await fetch(url, { headers, signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    // Nếu server không hỗ trợ 206 Partial Content mà trả full file (200) thì tự cắt slice theo byteRange
    if (byteRange && res.status === 200 && buf.byteLength > byteRange.end) {
      return buf.subarray(byteRange.start, byteRange.end + 1).slice();
    }
    return buf;
  }

  async function ensureHeaders(urls, referer, origin) {
    if (!referer && !origin) return;
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.sendMessage) return;
    const list = Array.isArray(urls) ? urls.filter(Boolean) : [urls].filter(Boolean);
    if (list.length === 0) return;

    const uniqueByDir = [];
    const seenDirs = new Set();
    for (const u of list) {
      try {
        const parsed = new URL(u);
        const lastSlash = parsed.pathname.lastIndexOf('/');
        const dirKey = `${parsed.origin}${lastSlash > 0 ? parsed.pathname.slice(0, lastSlash + 1) : '/'}`;
        if (!seenDirs.has(dirKey)) {
          seenDirs.add(dirKey);
          uniqueByDir.push(u);
        }
      } catch (e) {}
    }
    if (uniqueByDir.length === 0) return;

    await new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          { action: 'ensureStreamHeaders', urls: uniqueByDir, referer: referer || null, origin: origin || null },
          () => resolve()
        );
      } catch (e) {
        resolve();
      }
    });
  }

  async function downloadTrackSegments({
    segments,
    initSegmentUrl,
    initByteRange,
    concurrency = 5,
    referer,
    origin,
    controller,
    onProgress,
    onLog
  }) {
    const discoveredUrls = [];
    if (initSegmentUrl) discoveredUrls.push(initSegmentUrl);
    for (let i = 0; i < segments.length; i++) {
      if (segments[i].url) discoveredUrls.push(segments[i].url);
      if (segments[i].key && segments[i].key.uri) discoveredUrls.push(segments[i].key.uri);
    }
    await ensureHeaders(discoveredUrls, referer, origin);

    const keyCache = new Map();

    async function getKeyBytes(uri) {
      if (keyCache.has(uri)) {
        return keyCache.get(uri);
      }
      const promise = (async () => {
        const res = await fetch(uri);
        if (!res.ok) throw new Error(`Không tải được key mã hóa (HTTP ${res.status})`);
        return new Uint8Array(await res.arrayBuffer());
      })();
      keyCache.set(uri, promise);
      return promise;
    }

    let initChunk = null;
    if (initSegmentUrl) {
      if (onLog) onLog('Đang tải Init Segment fMP4...');
      initChunk = await fetchBufferWithRange(initSegmentUrl, initByteRange, null);
      if (onProgress) onProgress(0, segments.length, initChunk.byteLength, true);
    }

    const total = segments.length;
    const downloaded = new Array(total);
    let nextIndex = 0;
    let completed = 0;
    let failedError = null;

    async function worker() {
      while (nextIndex < total && !controller.isCancelled && !failedError) {
        if (controller.isPaused) {
          await controller.waitIfPaused();
        }
        if (controller.isCancelled || failedError) break;

        const idx = nextIndex++;
        const seg = segments[idx];

        let success = false;
        let lastErr = null;
        const maxRetries = 5;

        for (let attempt = 1; attempt <= maxRetries && !controller.isCancelled; attempt++) {
          try {
            let bytes = await fetchBufferWithRange(seg.url, seg.byteRange, null);

            if (seg.key && seg.key.method && seg.key.method !== 'NONE') {
              if (seg.key.method === 'AES-128' && seg.key.uri) {
                const rawKey = await getKeyBytes(seg.key.uri);
                bytes = await root.MP4Muxer.decryptAes128(
                  bytes,
                  { rawKey, iv: seg.key.iv },
                  seg.sequence
                );
              } else {
                throw new Error(`Không hỗ trợ phương thức mã hóa ${seg.key.method}`);
              }
            }

            downloaded[idx] = {
              data: bytes,
              discontinuity: Boolean(seg.discontinuity),
              duration: seg.duration
            };
            completed++;
            success = true;
            if (onProgress) onProgress(completed, total, bytes.byteLength, false);
            break;
          } catch (err) {
            lastErr = err;
            if (attempt < maxRetries) {
              await new Promise((r) => setTimeout(r, attempt * 400));
            }
          }
        }

        if (!success && !controller.isCancelled) {
          failedError = new Error(`Không thể tải phân đoạn #${idx + 1}: ${lastErr ? lastErr.message : 'Lỗi mạng'}`);
          if (onLog) onLog(failedError.message);
        }
      }
    }

    const workers = [];
    for (let w = 0; w < concurrency; w++) {
      workers.push(worker());
    }
    await Promise.all(workers);

    if (controller.isCancelled) {
      return null;
    }
    if (failedError) {
      throw failedError;
    }

    return { initChunk, segments: downloaded };
  }

  async function downloadAndBuildMp4({
    playlistUrl,
    audioPlaylistUrl,
    title,
    preParsedInfo,
    referer,
    origin,
    controller,
    onStage,
    onProgress,
    onLog
  }) {
    await ensureHeaders([playlistUrl, audioPlaylistUrl].filter(Boolean), referer, origin);

    const videoInfo = preParsedInfo || await root.parseSinglePlaylist(playlistUrl);
    if (!videoInfo || !videoInfo.segments || videoInfo.segments.length === 0) {
      throw new Error('Không tìm thấy phân đoạn video trong playlist.');
    }

    let audioInfo = null;
    if (audioPlaylistUrl) {
      try {
        audioInfo = await root.parseSinglePlaylist(audioPlaylistUrl);
        if (!audioInfo || !audioInfo.segments || audioInfo.segments.length === 0) {
          audioInfo = null;
        }
      } catch (e) {
        if (onLog) onLog(`Bỏ qua audio rời do lỗi đọc playlist: ${e.message}`);
        audioInfo = null;
      }
    }

    const totalSegCount = videoInfo.segments.length + (audioInfo ? audioInfo.segments.length : 0);
    let doneSegCount = 0;

    if (onStage) onStage('downloading', totalSegCount);

    const videoRes = await downloadTrackSegments({
      segments: videoInfo.segments,
      initSegmentUrl: videoInfo.initSegmentUrl,
      initByteRange: videoInfo.initByteRange,
      concurrency: 5,
      referer,
      origin,
      controller,
      onLog,
      onProgress: (_done, _total, byteDelta, isInit) => {
        if (!isInit) doneSegCount++;
        if (onProgress) onProgress(doneSegCount, totalSegCount, byteDelta);
      }
    });

    if (!videoRes || controller.isCancelled) return null;

    let audioRes = null;
    if (audioInfo) {
      if (onLog) onLog(`Đang tải ${audioInfo.segments.length} phân đoạn audio...`);
      audioRes = await downloadTrackSegments({
        segments: audioInfo.segments,
        initSegmentUrl: audioInfo.initSegmentUrl,
        initByteRange: audioInfo.initByteRange,
        concurrency: 5,
        referer,
        origin,
        controller,
        onLog,
        onProgress: (_done, _total, byteDelta, isInit) => {
          if (!isInit) doneSegCount++;
          if (onProgress) onProgress(doneSegCount, totalSegCount, byteDelta);
        }
      });
      if (!audioRes || controller.isCancelled) return null;
    }

    if (onStage) onStage('muxing', totalSegCount);
    if (onLog) onLog('Đang chuyển đổi và đóng gói MP4 chuẩn để tua mượt...');

    // Nhường 1 tick để UI kịp cập nhật text "Đang đóng gói MP4..."
    await new Promise((r) => setTimeout(r, 20));

    const muxResult = root.MP4Muxer.transmuxToMp4Parts({
      initChunk: videoRes.initChunk,
      videoSegments: videoRes.segments,
      audioInitChunk: audioRes ? audioRes.initChunk : null,
      audioSegments: audioRes ? audioRes.segments : null
    });

    const blob = new Blob(muxResult.parts, { type: muxResult.mimeType });
    const cleanBase = (title || 'video')
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\.(m3u8?|mpd|ts|mp4)$/i, '') || 'video';
    const filename = cleanBase + muxResult.extension;

    if (onLog) {
      onLog(`Đóng gói hoàn tất (${muxResult.mode}) - ${(blob.size / (1024 * 1024)).toFixed(2)} MB`);
    }

    return {
      blob,
      filename,
      mode: muxResult.mode,
      videoInfo
    };
  }

  function createController() {
    const ctrl = {
      isPaused: false,
      isCancelled: false,
      _pauseResolvers: [],
      pause() {
        ctrl.isPaused = true;
      },
      resume() {
        ctrl.isPaused = false;
        const resolvers = ctrl._pauseResolvers.splice(0);
        resolvers.forEach((r) => r());
      },
      cancel() {
        ctrl.isCancelled = true;
        ctrl.resume();
      },
      waitIfPaused() {
        if (!ctrl.isPaused) return Promise.resolve();
        return new Promise((resolve) => {
          ctrl._pauseResolvers.push(resolve);
        });
      }
    };
    return ctrl;
  }

  root.HLSDownloader = {
    downloadAndBuildMp4,
    createController,
    ensureHeaders
  };
})(typeof self !== 'undefined' ? self : globalThis);
