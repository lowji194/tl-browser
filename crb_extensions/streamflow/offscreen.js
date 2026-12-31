// offscreen.js - Chạy tải và đóng gói video MP4 ở nền không mở tab mới
(function () {
  'use strict';

  const activeControllers = new Map();
  const blobUrlsByJob = new Map();

  function emitJobUpdate(payload) {
    try {
      chrome.runtime.sendMessage({
        action: 'workerJobUpdate',
        ...payload
      }).catch(() => {});
    } catch (e) {}
  }

  function formatEta(totalSegs, doneSegs, startTime) {
    if (!doneSegs || !totalSegs || doneSegs >= totalSegs) return '00:00';
    const elapsedSec = (Date.now() - startTime) / 1000;
    if (elapsedSec <= 0) return '--:--';
    const remSec = Math.max(0, Math.round(((totalSegs - doneSegs) * elapsedSec) / doneSegs));
    const m = Math.floor(remSec / 60);
    const s = remSec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  async function runHlsJob(job) {
    const jobId = job.jobId;
    const controller = HLSDownloader.createController();
    activeControllers.set(jobId, controller);

    const startTime = Date.now();
    let totalBytes = 0;
    let bytesSinceTick = 0;
    let lastEmitTime = 0;
    let doneSegs = 0;
    let totalSegs = 0;
    let lastSpeedTime = Date.now();
    let lastSpeedMBs = 0;

    emitJobUpdate({
      jobId,
      status: 'preparing',
      percent: 0,
      done: 0,
      total: 0,
      downloadedBytes: 0,
      speedMBs: 0,
      etaText: '--:--'
    });

    const speedTimer = setInterval(() => {
      if (controller.isPaused || controller.isCancelled) return;
      const now = Date.now();
      const dt = Math.max(0.25, (now - lastSpeedTime) / 1000);
      lastSpeedMBs = (bytesSinceTick / (1024 * 1024)) / dt;
      bytesSinceTick = 0;
      lastSpeedTime = now;

      if (totalSegs > 0) {
        emitJobUpdate({
          jobId,
          status: 'downloading',
          percent: Math.min(99, Math.round((doneSegs / totalSegs) * 100)),
          done: doneSegs,
          total: totalSegs,
          downloadedBytes: totalBytes,
          speedMBs: Number(lastSpeedMBs.toFixed(2)),
          etaText: formatEta(totalSegs, doneSegs, startTime)
        });
      }
    }, 700);

    try {
      const result = await HLSDownloader.downloadAndBuildMp4({
        playlistUrl: job.targetUrl,
        audioPlaylistUrl: job.audioUrl || null,
        title: job.title || 'video',
        referer: job.referer || null,
        origin: job.origin || null,
        controller,
        onStage: (stage, total) => {
          totalSegs = total || totalSegs;
          if (stage === 'downloading') {
            emitJobUpdate({
              jobId,
              status: 'downloading',
              percent: 0,
              done: 0,
              total: totalSegs,
              downloadedBytes: totalBytes,
              speedMBs: 0,
              etaText: '--:--'
            });
          } else if (stage === 'muxing') {
            emitJobUpdate({
              jobId,
              status: 'muxing',
              percent: 100,
              done: totalSegs,
              total: totalSegs,
              downloadedBytes: totalBytes,
              speedMBs: 0,
              etaText: '00:00'
            });
          }
        },
        onProgress: (done, total, byteDelta) => {
          doneSegs = done;
          totalSegs = total;
          totalBytes += byteDelta || 0;
          bytesSinceTick += byteDelta || 0;

          const now = Date.now();
          if (now - lastEmitTime >= 250 || done >= total) {
            lastEmitTime = now;
            emitJobUpdate({
              jobId,
              status: controller.isPaused ? 'paused' : 'downloading',
              percent: total > 0 ? Math.min(99, Math.round((done / total) * 100)) : 0,
              done,
              total,
              downloadedBytes: totalBytes,
              speedMBs: Number(lastSpeedMBs.toFixed(2)),
              etaText: formatEta(total, done, startTime)
            });
          }
        }
      });

      clearInterval(speedTimer);
      activeControllers.delete(jobId);

      if (!result || controller.isCancelled) {
        emitJobUpdate({
          jobId,
          status: 'cancelled',
          speedMBs: 0,
          etaText: '--:--'
        });
        return;
      }

      const blobUrl = URL.createObjectURL(result.blob);
      blobUrlsByJob.set(jobId, blobUrl);

      emitJobUpdate({
        jobId,
        status: 'saving',
        percent: 100,
        done: totalSegs,
        total: totalSegs,
        downloadedBytes: result.blob.size,
        speedMBs: 0,
        etaText: '00:00',
        filename: result.filename
      });

      chrome.runtime.sendMessage({
        action: 'workerSaveBlob',
        jobId,
        blobUrl,
        filename: result.filename,
        totalBytes: result.blob.size
      }).catch(() => {});

      // Dự phòng giải phóng bộ nhớ nếu sự kiện hoàn tất tải không về kịp
      setTimeout(() => {
        const stored = blobUrlsByJob.get(jobId);
        if (stored === blobUrl) {
          URL.revokeObjectURL(blobUrl);
          blobUrlsByJob.delete(jobId);
        }
      }, 120000);
    } catch (err) {
      clearInterval(speedTimer);
      activeControllers.delete(jobId);
      if (controller.isCancelled) {
        emitJobUpdate({ jobId, status: 'cancelled', speedMBs: 0, etaText: '--:--' });
        return;
      }
      emitJobUpdate({
        jobId,
        status: 'error',
        error: err && err.message ? err.message : 'Lỗi tải video',
        speedMBs: 0,
        etaText: '--:--'
      });
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.target !== 'offscreen') return;

    if (message.action === 'startHlsJob' && message.job && message.job.jobId) {
      runHlsJob(message.job);
      sendResponse({ accepted: true });
      return true;
    }

    if (message.action === 'pauseJob' && message.jobId) {
      const ctrl = activeControllers.get(message.jobId);
      if (ctrl) {
        ctrl.pause();
        emitJobUpdate({ jobId: message.jobId, status: 'paused', speedMBs: 0 });
      }
      sendResponse({ success: Boolean(ctrl) });
      return true;
    }

    if (message.action === 'resumeJob' && message.jobId) {
      const ctrl = activeControllers.get(message.jobId);
      if (ctrl) {
        ctrl.resume();
        emitJobUpdate({ jobId: message.jobId, status: 'downloading' });
      }
      sendResponse({ success: Boolean(ctrl) });
      return true;
    }

    if (message.action === 'cancelJob' && message.jobId) {
      const ctrl = activeControllers.get(message.jobId);
      if (ctrl) {
        ctrl.cancel();
      }
      sendResponse({ success: Boolean(ctrl) });
      return true;
    }

    if (message.action === 'revokeBlob' && message.jobId) {
      const blobUrl = blobUrlsByJob.get(message.jobId);
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
        blobUrlsByJob.delete(message.jobId);
      }
      sendResponse({ success: true });
      return true;
    }

    if (message.action === 'pingOffscreen') {
      sendResponse({
        ok: true,
        activeCount: activeControllers.size,
        blobCount: blobUrlsByJob.size
      });
      return true;
    }
  });
})();
