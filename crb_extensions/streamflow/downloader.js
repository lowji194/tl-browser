// downloader.js - Bộ điều khiển tải video HLS đa luồng và đóng gói MP4 chuẩn
document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  const targetUrl = params.get('url');
  const videoTitle = params.get('title') || 'video';
  const streamReferer = params.get('referer') || null;
  const streamOrigin = params.get('origin') || null;
  const presetAudioUrl = params.get('audioUrl') || null;
  const autoStart = params.get('autostart') === '1';

  const videoTitleEl = document.getElementById('videoTitle');
  const videoDurationEl = document.getElementById('videoDuration');
  const videoSegmentsEl = document.getElementById('videoSegments');
  const videoEstimatedSizeEl = document.getElementById('videoEstimatedSize');
  const qualitySelectionBox = document.getElementById('qualitySelectionBox');
  const qualitySelect = document.getElementById('qualitySelect');
  const startDownloadBtn = document.getElementById('startDownloadBtn');

  const statusText = document.getElementById('statusText');
  const progressPercent = document.getElementById('progressPercent');
  const progressBar = document.getElementById('progressBar');

  const downloadedSegmentsEl = document.getElementById('downloadedSegments');
  const downloadedSizeEl = document.getElementById('downloadedSize');
  const downloadSpeedEl = document.getElementById('downloadSpeed');
  const timeRemainingEl = document.getElementById('timeRemaining');

  const pauseResumeBtn = document.getElementById('pauseResumeBtn');
  const cancelBtn = document.getElementById('cancelBtn');
  const logBox = document.getElementById('logBox');

  if (!targetUrl) {
    statusText.textContent = 'Lỗi: Không tìm thấy URL video!';
    return;
  }

  videoTitleEl.textContent = videoTitle;
  log(`Bắt đầu phân tích: ${targetUrl}`);

  let controller = null;
  let totalBytes = 0;
  let bytesSinceLastCheck = 0;
  let speedInterval = null;
  let startTime = 0;
  let completedCount = 0;
  let totalSegsCount = 0;

  try {
    if (typeof HLSDownloader !== 'undefined' && HLSDownloader.ensureHeaders) {
      await HLSDownloader.ensureHeaders([targetUrl], streamReferer, streamOrigin);
    }
    const rawRes = await fetch(targetUrl);
    if (!rawRes.ok) throw new Error(`HTTP ${rawRes.status}`);
    const rawText = await rawRes.text();

    if (rawText.includes('#EXT-X-STREAM-INF')) {
      log('Phát hiện danh sách đa độ phân giải.');
      const variants = parseMasterVariantsList(rawText, targetUrl);

      if (variants.length > 0) {
        qualitySelectionBox.style.display = 'flex';
        qualitySelect.innerHTML = '';
        variants.forEach((v) => {
          const opt = document.createElement('option');
          opt.value = v.url;
          if (v.audioUrl) opt.dataset.audioUrl = v.audioUrl;
          opt.textContent = `${v.res} (${v.bw ? Math.round(v.bw / 1000) + ' kbps' : 'Chuẩn'})`;
          qualitySelect.appendChild(opt);
        });

        const variantUrls = [];
        variants.forEach((v) => {
          variantUrls.push(v.url);
          if (v.audioUrl) variantUrls.push(v.audioUrl);
        });
        if (typeof HLSDownloader !== 'undefined' && HLSDownloader.ensureHeaders) {
          await HLSDownloader.ensureHeaders(variantUrls, streamReferer, streamOrigin);
        }

        const sampleInfo = await parseSinglePlaylist(variants[0].url);
        videoDurationEl.textContent = sampleInfo.durationStr;
        videoSegmentsEl.textContent = `${sampleInfo.totalSegments} đoạn`;

        startDownloadBtn.addEventListener('click', () => {
          qualitySelectionBox.style.display = 'none';
          const selectedOpt = qualitySelect.selectedOptions && qualitySelect.selectedOptions[0];
          const audioUrl = selectedOpt ? selectedOpt.dataset.audioUrl : null;
          startPipeline(qualitySelect.value, audioUrl, null);
        });
        return;
      }
    }

    const singleInfo = parseSinglePlaylistText(rawText, targetUrl);
    videoDurationEl.textContent = singleInfo.durationStr;
    videoSegmentsEl.textContent = `${singleInfo.totalSegments} đoạn`;
    startPipeline(targetUrl, presetAudioUrl, singleInfo);
    if (autoStart) {
      log('Đã tự động bắt đầu tải từ thanh nổi.');
    }
  } catch (err) {
    log(`Lỗi phân tích: ${err.message}`);
    statusText.textContent = 'Không thể tải playlist m3u8!';
  }

  async function startPipeline(url, audioUrl, preParsedInfo) {
    controller = HLSDownloader.createController();
    pauseResumeBtn.disabled = false;
    cancelBtn.disabled = false;
    totalBytes = 0;
    bytesSinceLastCheck = 0;
    completedCount = 0;
    totalSegsCount = preParsedInfo ? preParsedInfo.segments.length : 0;
    startTime = Date.now();

    speedInterval = setInterval(() => {
      if (!controller || controller.isPaused || totalSegsCount === 0) return;
      const speedMB = (bytesSinceLastCheck / (1024 * 1024)) / 0.8;
      bytesSinceLastCheck = 0;
      downloadSpeedEl.textContent = `${speedMB.toFixed(2)} MB/s`;

      const remaining = totalSegsCount - completedCount;
      if (completedCount > 0) {
        const elapsedSec = (Date.now() - startTime) / 1000;
        const avgSecPerSeg = elapsedSec / completedCount;
        const etaSec = Math.round(remaining * avgSecPerSeg);
        const mins = Math.floor(etaSec / 60);
        const secs = etaSec % 60;
        timeRemainingEl.textContent = `${mins}:${String(secs).padStart(2, '0')}`;
      }
    }, 800);

    try {
      const result = await HLSDownloader.downloadAndBuildMp4({
        playlistUrl: url,
        audioPlaylistUrl: audioUrl,
        title: videoTitle,
        preParsedInfo,
        referer: streamReferer,
        origin: streamOrigin,
        controller,
        onStage: (stage, total) => {
          totalSegsCount = total;
          if (stage === 'downloading') {
            videoSegmentsEl.textContent = `${total} đoạn`;
            log(`Chuẩn bị tải ${total} phân đoạn...`);
          } else if (stage === 'muxing') {
            statusText.textContent = 'Đang tối ưu và đóng gói video MP4...';
            progressBar.style.width = '100%';
            progressPercent.textContent = '100%';
          }
        },
        onProgress: (done, total, byteDelta) => {
          completedCount = done;
          totalSegsCount = total;
          totalBytes += byteDelta;
          bytesSinceLastCheck += byteDelta;
          updateProgress(done, total);
        },
        onLog: (msg) => log(msg)
      });

      clearInterval(speedInterval);

      if (!result || controller.isCancelled) {
        statusText.textContent = 'Đã hủy quá trình tải.';
        log('Người dùng đã hủy quá trình tải.');
        return;
      }

      videoDurationEl.textContent = result.videoInfo.durationStr;
      const finalUrl = URL.createObjectURL(result.blob);
      log(`Kích thước file cuối: ${(result.blob.size / (1024 * 1024)).toFixed(2)} MB`);
      statusText.textContent = '✅ Tải hoàn tất! Đang lưu vào thư mục Downloads...';

      if (chrome.downloads && chrome.downloads.download) {
        chrome.downloads.download({
          url: finalUrl,
          filename: result.filename,
          saveAs: false
        }, (downloadId) => {
          log(`File đã lưu với mã tải: ${downloadId}`);
        });
      } else {
        const a = document.createElement('a');
        a.href = finalUrl;
        a.download = result.filename;
        a.click();
      }

      pauseResumeBtn.disabled = true;
      cancelBtn.disabled = true;
      downloadSpeedEl.textContent = '0.0 MB/s';
      timeRemainingEl.textContent = '00:00';
      setTimeout(() => URL.revokeObjectURL(finalUrl), 60000);
    } catch (err) {
      clearInterval(speedInterval);
      log(`Lỗi: ${err.message}`);
      statusText.textContent = `Lỗi tải: ${err.message}`;
      pauseResumeBtn.disabled = true;
      cancelBtn.disabled = true;
    }
  }

  function updateProgress(done, total) {
    const pct = Math.round((done / total) * 100);
    progressBar.style.width = `${pct}%`;
    progressPercent.textContent = `${pct}%`;
    statusText.textContent = `Đang tải phân đoạn ${done}/${total}...`;
    downloadedSegmentsEl.textContent = `${done} / ${total} seg`;

    const mb = (totalBytes / (1024 * 1024)).toFixed(1);
    downloadedSizeEl.textContent = `${mb} MB`;

    if (done > 5) {
      const estimatedTotalMB = ((totalBytes / done) * total / (1024 * 1024)).toFixed(1);
      videoEstimatedSizeEl.textContent = `~${estimatedTotalMB} MB`;
    }
  }

  pauseResumeBtn.addEventListener('click', () => {
    if (!controller) return;
    if (!controller.isPaused) {
      controller.pause();
      pauseResumeBtn.textContent = '▶ Tiếp tục';
      statusText.textContent = 'Đã tạm dừng tải.';
      log('Đã tạm dừng.');
    } else {
      controller.resume();
      pauseResumeBtn.textContent = '⏸ Tạm dừng';
      statusText.textContent = 'Đang tiếp tục tải...';
      log('Đang tiếp tục...');
    }
  });

  cancelBtn.addEventListener('click', () => {
    if (!controller) return;
    if (confirm('Bạn có chắc chắn muốn hủy quá trình tải này không?')) {
      controller.cancel();
      clearInterval(speedInterval);
      downloadSpeedEl.textContent = '0 MB/s';
      timeRemainingEl.textContent = '--:--';
      pauseResumeBtn.disabled = true;
      cancelBtn.disabled = true;
    }
  });

  function log(msg) {
    const time = new Date().toLocaleTimeString();
    const item = document.createElement('div');
    item.className = 'log-item';
    item.textContent = `[${time}] ${msg}`;
    logBox.appendChild(item);
    logBox.scrollTop = logBox.scrollHeight;
  }
});
