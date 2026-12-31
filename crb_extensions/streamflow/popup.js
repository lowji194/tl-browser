// popup.js - Popup modal mặc định: danh sách video, tiến trình tải ngầm và nút mở thanh bên
document.addEventListener('DOMContentLoaded', async () => {
  const emptyState = document.getElementById('emptyState');
  const linksList = document.getElementById('linksList');
  const tabStatus = document.getElementById('tabStatus');
  const clearBtn = document.getElementById('clearBtn');
  const openSidePanelBtn = document.getElementById('openSidePanelBtn');
  const jobsSection = document.getElementById('jobsSection');
  const jobsList = document.getElementById('jobsList');
  const clearJobsBtn = document.getElementById('clearJobsBtn');
  const toast = document.getElementById('toast');

  let currentTabId = null;
  let currentLinks = [];

  // Mở thanh bên chỉ khi người dùng nhấn nút
  if (openSidePanelBtn) {
    openSidePanelBtn.addEventListener('click', () => {
      if (chrome.sidePanel && chrome.sidePanel.open) {
        chrome.windows.getCurrent((win) => {
          const target = win && win.id ? { windowId: win.id } : (currentTabId ? { tabId: currentTabId } : null);
          if (!target) return;
          chrome.sidePanel.open(target)
            .then(() => window.close())
            .catch(() => showToast('Không thể mở thanh bên'));
        });
      } else {
        showToast('Trình duyệt không hỗ trợ thanh bên');
      }
    });
  }

  // Nạp danh sách tiến trình tải nền
  chrome.runtime.sendMessage({ action: 'getDownloadJobs' }, (res) => {
    renderJobs((res && Array.isArray(res.jobs)) ? res.jobs : []);
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (!message) return;
    if (message.action === 'downloadJobsUpdated' && Array.isArray(message.jobs)) {
      renderJobs(message.jobs);
      return;
    }
    if (message.tabId === currentTabId && (message.action === 'newLinkCaptured' || message.action === 'linksUpdated')) {
      if (Array.isArray(message.links)) {
        currentLinks = message.links;
        renderLinks(currentLinks);
      }
    }
  });

  clearJobsBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'clearFinishedJobs' });
  });

  try {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!activeTab || !activeTab.id) {
      tabStatus.textContent = 'Không tìm thấy tab hiện tại';
      return;
    }
    currentTabId = activeTab.id;

    chrome.runtime.sendMessage({ action: 'getLinks', tabId: currentTabId }, (response) => {
      currentLinks = (response && Array.isArray(response.links)) ? response.links : [];
      renderLinks(currentLinks);
    });
  } catch (err) {
    tabStatus.textContent = 'Lỗi kết nối';
  }

  clearBtn.addEventListener('click', () => {
    if (!currentTabId) return;
    chrome.runtime.sendMessage({ action: 'clearLinks', tabId: currentTabId }, () => {
      currentLinks = [];
      renderLinks([]);
      showToast('Đã xóa danh sách!');
    });
  });

  function formatFileSize(bytes) {
    if (!bytes || bytes <= 0) return '';
    const mb = bytes / (1024 * 1024);
    if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
    return `${mb.toFixed(1)} MB`;
  }

  function getDirectMetaLabel(item) {
    const parts = [];
    if (item.qualityLabel) parts.push(item.qualityLabel);
    const sizeStr = formatFileSize(item.contentLength);
    if (sizeStr) parts.push(sizeStr);
    return parts.length > 0 ? parts.join(' • ') : 'Tải trực tiếp';
  }

  function getJobStatusText(job) {
    switch (job.status) {
      case 'preparing':
        return 'Đang chuẩn bị...';
      case 'downloading':
        if (job.total > 0) return `Đang tải ${job.done || 0}/${job.total} đoạn`;
        return 'Đang tải về...';
      case 'muxing':
        return 'Đang hoàn tất video...';
      case 'saving':
        return 'Đang lưu vào Downloads...';
      case 'paused':
        return 'Đã tạm dừng';
      case 'completed':
        return 'Hoàn tất';
      case 'cancelled':
        return 'Đã hủy';
      case 'error':
        return job.error ? `Lỗi: ${job.error}` : 'Lỗi tải video';
      default:
        return 'Đang xử lý...';
    }
  }

  function renderJobs(jobs) {
    if (!jobs || jobs.length === 0) {
      jobsSection.style.display = 'none';
      jobsList.innerHTML = '';
      return;
    }

    jobsSection.style.display = 'flex';
    jobsList.innerHTML = '';

    for (const job of jobs) {
      const card = document.createElement('div');
      card.className = 'job-card';

      const pct = Math.max(0, Math.min(100, job.percent || 0));
      const isActive = ['preparing', 'downloading', 'muxing', 'saving', 'paused'].includes(job.status);
      const canPause = job.status === 'downloading' || job.status === 'paused';
      const barClass = job.status === 'error' ? 'error' : (job.status === 'paused' ? 'paused' : '');
      const sizeStr = formatFileSize(job.downloadedBytes);
      const speedStr = job.speedMBs > 0 ? `${job.speedMBs.toFixed(1)} MB/s` : '';
      const metaRight = [sizeStr, speedStr, (job.status === 'downloading' && job.etaText && job.etaText !== '--:--') ? job.etaText : '']
        .filter(Boolean)
        .join(' • ');

      card.innerHTML = `
        <div class="job-top">
          <div class="job-title" title="${escapeHtml(job.title || 'video')}">${escapeHtml(job.title || 'video')}</div>
          <span class="job-pct">${job.status === 'completed' ? '100%' : `${pct}%`}</span>
        </div>
        <div class="job-bar-wrap">
          <div class="job-bar ${barClass}" style="width: ${job.status === 'completed' ? 100 : pct}%;"></div>
        </div>
        <div class="job-meta">
          <span>${escapeHtml(getJobStatusText(job))}</span>
          <span>${escapeHtml(metaRight)}</span>
        </div>
        <div class="job-controls">
          ${canPause ? `<button class="btn-job btn-job-pause" data-job-action="${job.status === 'paused' ? 'resume' : 'pause'}" data-job-id="${escapeAttr(job.jobId)}">${job.status === 'paused' ? 'Tiếp tục' : 'Tạm dừng'}</button>` : ''}
          ${isActive ? `<button class="btn-job btn-job-cancel" data-job-action="cancel" data-job-id="${escapeAttr(job.jobId)}">Hủy</button>` : `<button class="btn-job btn-job-pause" data-job-action="remove" data-job-id="${escapeAttr(job.jobId)}">Ẩn</button>`}
        </div>
      `;

      jobsList.appendChild(card);
    }

    jobsList.querySelectorAll('[data-job-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-job-action');
        const jobId = btn.getAttribute('data-job-id');
        if (!jobId) return;
        const msgMap = {
          pause: 'pauseDownloadJob',
          resume: 'resumeDownloadJob',
          cancel: 'cancelDownloadJob',
          remove: 'removeDownloadJob'
        };
        const msgAction = msgMap[action];
        if (msgAction) {
          chrome.runtime.sendMessage({ action: msgAction, jobId });
        }
      });
    });
  }

  function deduplicateLinks(links) {
    const seen = new Set();
    const result = [];
    for (const item of links) {
      const key = item.normalizedKey || item.url;
      if (!seen.has(key)) {
        seen.add(key);
        result.push(item);
      }
    }
    return result;
  }

  function ensureStreamHeaders(urls, referer, origin) {
    if (!referer && !origin) return Promise.resolve();
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { action: 'ensureStreamHeaders', urls, referer: referer || null, origin: origin || null },
        () => resolve()
      );
    });
  }

  function renderLinks(rawLinks) {
    const links = deduplicateLinks(rawLinks || []);
    if (links.length === 0) {
      emptyState.style.display = 'flex';
      linksList.style.display = 'none';
      tabStatus.textContent = '0 video';
      return;
    }

    emptyState.style.display = 'none';
    linksList.style.display = 'flex';
    linksList.innerHTML = '';
    tabStatus.textContent = `Phát hiện ${links.length} video`;

    const itemsById = new Map();
    links.forEach((item) => {
      itemsById.set(String(item.id), item);
      const card = document.createElement('div');
      card.className = 'link-card';
      card.id = `popup_card_${item.id}`;

      const isDirect = Boolean(item.isDirect);
      const isDash = item.format.includes('DASH');
      const badgeClass = isDirect ? 'badge-mp4' : (isDash ? 'badge-dash' : 'badge-hls');
      const metaText = isDirect ? getDirectMetaLabel(item) : '⏱ Đang tính...';
      const displayTitle = (item.title || '').replace(/\.(m3u8?|mpd)$/i, '');

      card.innerHTML = `
        <div class="card-top">
          <div class="badge-group">
            <span class="badge ${badgeClass}">${escapeHtml(item.format)}</span>
            <span class="duration-tag" id="dur_${item.id}">${escapeHtml(metaText)}</span>
          </div>
          <span class="time-stamp">${escapeHtml(item.time || '')}</span>
        </div>
        <div class="card-title" title="${escapeHtml(displayTitle)}">${escapeHtml(displayTitle)}</div>
        <div class="quality-row" id="quality_row_${item.id}" style="display: none;">
          <label>Chất lượng:</label>
          <select class="quality-select" id="select_${item.id}"></select>
        </div>
        <div class="card-actions">
          <button class="btn btn-download-direct" data-action="download-direct" data-id="${escapeAttr(String(item.id))}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><polyline points="7 11 12 16 17 11"/><path d="M4 20h16"/></svg>
            Tải xuống
          </button>
          <button class="btn btn-primary" data-action="copy-link" data-id="${escapeAttr(String(item.id))}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            Sao chép
          </button>
          <button class="btn btn-ffmpeg" data-action="copy-ffmpeg" data-id="${escapeAttr(String(item.id))}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>
            FFmpeg
          </button>
          <button class="btn btn-ytdlp" data-action="copy-ytdlp" data-id="${escapeAttr(String(item.id))}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            yt-dlp
          </button>
        </div>
      `;

      linksList.appendChild(card);

      if (!isDirect && typeof parseM3U8Info === 'function') {
        ensureStreamHeaders([item.url], item.referer, item.origin)
          .then(() => parseM3U8Info(item.url))
          .then((info) => {
            if (info.isValid === false || info.isVideo === false) {
              card.remove();
              if (currentTabId) {
                chrome.runtime.sendMessage({ action: 'removeInvalidLink', tabId: currentTabId, linkId: item.id });
              }
              const remaining = linksList.querySelectorAll('.link-card').length;
              tabStatus.textContent = remaining > 0 ? `Phát hiện ${remaining} video` : '0 video';
              if (remaining === 0) {
                emptyState.style.display = 'flex';
                linksList.style.display = 'none';
              }
              return;
            }
            const durEl = document.getElementById(`dur_${item.id}`);
            if (durEl) {
              const bestRes = info.variants && info.variants[0] && info.variants[0].res !== 'Tự động' ? info.variants[0].res : '';
              durEl.textContent = bestRes ? `⏱ ${info.durationStr} • ${bestRes}` : `⏱ ${info.durationStr}`;
              if (info.totalSegments > 0) durEl.title = `Tổng: ${info.totalSegments} đoạn`;
            }
            const qualityRow = document.getElementById(`quality_row_${item.id}`);
            const qualitySelect = document.getElementById(`select_${item.id}`);
            if (info.isMaster && Array.isArray(info.variants) && info.variants.length > 0 && qualityRow && qualitySelect) {
              qualityRow.style.display = 'flex';
              qualitySelect.innerHTML = '';
              info.variants.forEach((v) => {
                const opt = document.createElement('option');
                opt.value = v.url;
                if (v.audioUrl) opt.dataset.audioUrl = v.audioUrl;
                opt.textContent = `${v.res}${v.bw ? ` (${Math.round(v.bw / 1000)} kbps)` : ''}`;
                qualitySelect.appendChild(opt);
              });
            }
          })
          .catch(() => {
            const durEl = document.getElementById(`dur_${item.id}`);
            if (durEl) durEl.textContent = isDash ? '⏱ Video DASH' : '⏱ Video HLS';
          });
      }
    });

    linksList.querySelectorAll('.btn').forEach((btn) => {
      btn.addEventListener('click', (e) => handleActionClick(e, itemsById));
    });
  }

  function handleActionClick(e, itemsById) {
    const btn = e.currentTarget;
    const action = btn.getAttribute('data-action');
    const id = btn.getAttribute('data-id');
    const item = itemsById ? itemsById.get(id) : null;
    if (!item) return;

    const url = item.url;
    const title = item.title || 'video';
    const referer = item.referer || '';

    if (action === 'download-direct') {
      const qualitySelect = document.getElementById(`select_${item.id}`);
      let variantUrl = null;
      let audioUrl = null;
      if (qualitySelect && qualitySelect.value) {
        variantUrl = qualitySelect.value;
        const selectedOpt = qualitySelect.selectedOptions && qualitySelect.selectedOptions[0];
        if (selectedOpt && selectedOpt.dataset.audioUrl) {
          audioUrl = selectedOpt.dataset.audioUrl;
        }
      }

      if (item.useNativeMulti && item.type !== 'hls' && item.type !== 'dash') {
        btn.disabled = true;
        chrome.runtime.sendMessage({
          action: 'crbMultiDownload',
          url: item.url,
          audioUrl: item.audioUrl || '',
          filename: item.filename || item.title || '',
          referer: item.referer || '',
          connections: 16
        }, () => {
          btn.disabled = false;
          showToast('Đã gửi sang trình tải xuống!');
        });
        return;
      }

      btn.disabled = true;
      chrome.runtime.sendMessage(
        { action: 'startDownloadJob', item, variantUrl, audioUrl },
        (res) => {
          btn.disabled = false;
          if (res && res.success) {
            showToast('Đang tải video ở nền!');
          } else {
            showToast('Không thể bắt đầu tải!');
          }
        }
      );
    } else if (action === 'copy-link') {
      copyToClipboard(url, 'Đã copy URL!');
    } else if (action === 'copy-ffmpeg') {
      const safeName = title.replace(/[\\/:*?"<>|]/g, '_').replace(/\.(m3u8?|mp4|webm|mov|mkv|ogv)$/i, '') || 'video';
      const refFlag = referer ? `-headers "Referer: ${referer}\\r\\n" ` : '';
      const cmd = `ffmpeg ${refFlag}-i "${url}" -c copy "${safeName}.mp4"`;
      copyToClipboard(cmd, 'Đã copy lệnh FFmpeg!');
    } else if (action === 'copy-ytdlp') {
      const refFlag = referer ? `--referer "${referer}" ` : '';
      const cmd = `yt-dlp ${refFlag}"${url}" -o "video.mp4"`;
      copyToClipboard(cmd, 'Đã copy lệnh yt-dlp!');
    }
  }

  function copyToClipboard(text, successMessage) {
    navigator.clipboard.writeText(text).then(() => {
      showToast(successMessage);
    }).catch(() => {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      showToast(successMessage);
    });
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2000);
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function escapeAttr(str) {
    if (!str) return '';
    return String(str).replace(/"/g, '&quot;');
  }
});
