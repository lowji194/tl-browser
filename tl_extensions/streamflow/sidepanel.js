// sidepanel.js - Quản lý giao diện Thanh Bên (Side Panel) và tải video trực tiếp inline
document.addEventListener('DOMContentLoaded', async () => {
  const emptyState = document.getElementById('emptyState');
  const linksList = document.getElementById('linksList');
  const tabStatus = document.getElementById('tabStatus');
  const clearBtn = document.getElementById('clearBtn');
  const toast = document.getElementById('toast');

  let currentTabId = null;
  // Lưu trữ các phiên tải đang chạy để tránh bị gián đoạn
  const activeDownloads = new Map();
  // Lưu trạng thái danh sách đang hiển thị theo item.id
  const currentItems = new Map();

  async function init() {
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (activeTab && activeTab.id) {
        currentTabId = activeTab.id;
        loadLinksForTab(currentTabId);
      }
    } catch (e) {
      tabStatus.textContent = 'Lỗi kết nối';
    }
  }

  function loadLinksForTab(tabId) {
    chrome.runtime.sendMessage({ action: 'getLinks', tabId }, (response) => {
      const links = (response && Array.isArray(response.links)) ? response.links : [];
      renderLinks(links);
    });
  }

  // Lắng nghe khi người dùng chuyển tab trên trình duyệt
  chrome.tabs.onActivated.addListener(async (activeInfo) => {
    currentTabId = activeInfo.tabId;
    currentItems.clear();
    linksList.innerHTML = '';
    loadLinksForTab(currentTabId);
  });

  // Lắng nghe cập nhật danh sách link và tiến trình tải từ background theo thời gian thực
  chrome.runtime.onMessage.addListener((message) => {
    if (!message) return;
    if (message.action === 'downloadJobsUpdated' && Array.isArray(message.jobs)) {
      for (const job of message.jobs) {
        if (job.linkId && currentItems.has(job.linkId)) {
          applyJobToSidepanelCard(job.linkId, job);
        }
      }
      return;
    }
    if (message.tabId !== currentTabId) return;
    if (message.action === 'newLinkCaptured' || message.action === 'linksUpdated') {
      if (Array.isArray(message.links)) {
        renderLinks(message.links);
      } else {
        loadLinksForTab(currentTabId);
      }
    }
  });

  // Xóa danh sách video trên tab hiện tại
  clearBtn.addEventListener('click', () => {
    if (!currentTabId) return;
    chrome.runtime.sendMessage({ action: 'clearLinks', tabId: currentTabId }, () => {
      currentItems.clear();
      linksList.innerHTML = '';
      renderLinks([]);
      showToast('Đã xóa danh sách!');
    });
  });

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

  async function ensureStreamHeaders(urls, referer, origin) {
    if (typeof HLSDownloader !== 'undefined' && HLSDownloader.ensureHeaders) {
      await HLSDownloader.ensureHeaders(urls, referer, origin);
    }
  }

  function renderLinks(rawLinks) {
    const links = deduplicateLinks(rawLinks || []);

    if (links.length === 0) {
      currentItems.clear();
      linksList.innerHTML = '';
      emptyState.style.display = 'flex';
      linksList.style.display = 'none';
      tabStatus.textContent = '0 video';
      return;
    }

    emptyState.style.display = 'none';
    linksList.style.display = 'flex';
    tabStatus.textContent = `Phát hiện ${links.length} video`;

    const nextIds = new Set(links.map((item) => item.id));

    // Gỡ các card không còn trong danh sách mới (trừ card đang tải dở)
    for (const existingId of Array.from(currentItems.keys())) {
      if (!nextIds.has(existingId) && !activeDownloads.has(existingId)) {
        const oldCard = document.getElementById(`card_${existingId}`);
        if (oldCard) oldCard.remove();
        currentItems.delete(existingId);
      }
    }

    // Cập nhật card cũ hoặc tạo card mới
    links.forEach((item) => {
      if (currentItems.has(item.id)) {
        currentItems.set(item.id, item);
        const card = document.getElementById(`card_${item.id}`);
        if (card) {
          const tsEl = card.querySelector('.time-stamp');
          if (tsEl && item.time) tsEl.textContent = item.time;
          const titleEl = card.querySelector('.card-title');
          if (titleEl && item.title) {
            const displayTitle = item.title.replace(/\.(m3u8?|mpd)$/i, '');
            titleEl.textContent = displayTitle;
            titleEl.title = displayTitle;
          }
          if (item.isDirect) {
            const durEl = document.getElementById(`dur_${item.id}`);
            if (durEl) durEl.textContent = getDirectMetaLabel(item);
          }
        }
        return;
      }

      currentItems.set(item.id, item);
      const card = createVideoCard(item);
      linksList.appendChild(card);

      if (!item.isDirect) {
        parsePlaylistDetails(item);
      }
    });
  }

  function createVideoCard(item) {
    const card = document.createElement('div');
    card.className = 'video-card';
    card.id = `card_${item.id}`;

    const isDirect = Boolean(item.isDirect);
    const isDash = item.format.includes('DASH');
    const badgeClass = isDirect ? 'badge-mp4' : (isDash ? 'badge-dash' : 'badge-hls');
    const metaText = isDirect ? getDirectMetaLabel(item) : '⏱ Đang tính...';

    card.innerHTML = `
      <div class="card-top">
        <div class="badge-group">
          <span class="badge ${badgeClass}">${escapeHtml(item.format)}</span>
          <span class="duration-tag" id="dur_${item.id}">${escapeHtml(metaText)}</span>
        </div>
        <span class="time-stamp">${escapeHtml(item.time || '')}</span>
      </div>

      <div class="card-title" title="${escapeHtml((item.title || '').replace(/\.(m3u8?|mpd)$/i, ''))}">${escapeHtml((item.title || '').replace(/\.(m3u8?|mpd)$/i, ''))}</div>

      <!-- Dropdown chọn chất lượng (nếu là master playlist) -->
      <div class="quality-row" id="quality_row_${item.id}" style="display: none;">
        <label>Độ phân giải:</label>
        <select class="quality-select" id="select_${item.id}"></select>
      </div>

      <!-- Nút tải duy nhất -->
      <button class="btn-download-direct" id="btn_dl_${item.id}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><polyline points="7 11 12 16 17 11"/><path d="M4 20h16"/></svg>
        Tải video xuống
      </button>

      <!-- Khung tiến trình tải Inline (tải trực tiếp ngay trong thanh bên) -->
      <div class="inline-download-box" id="dl_box_${item.id}" style="display: none;">
        <div class="progress-header">
          <span class="status-label" id="status_lbl_${item.id}">Chuẩn bị tải...</span>
          <span class="percent-label" id="percent_lbl_${item.id}">0%</span>
        </div>

        <div class="progress-bar-wrapper">
          <div class="progress-bar" id="bar_${item.id}"></div>
        </div>

        <div class="stats-row">
          <span>Tốc độ: <strong id="speed_${item.id}">0.0 MB/s</strong></span>
          <span>Đã tải: <strong id="size_${item.id}">0.0 MB</strong></span>
          <span>Còn lại: <strong id="eta_${item.id}">--:--</strong></span>
        </div>

        <div class="inline-controls" id="ctrls_${item.id}">
          <button class="btn-inline btn-pause" id="pause_${item.id}">Tạm dừng</button>
          <button class="btn-inline btn-cancel" id="cancel_${item.id}">✖ Hủy</button>
        </div>

        <div class="complete-banner" id="done_banner_${item.id}" style="display: none;">
          ✅ Đã tải xong! Video đã lưu vào thư mục Downloads.
        </div>
      </div>
    `;

    const btnDl = card.querySelector(`#btn_dl_${item.id}`);
    btnDl.addEventListener('click', () => {
      const latestItem = currentItems.get(item.id) || item;
      if (latestItem.isDirect) {
        startDirectDownload(latestItem);
      } else {
        startInlineDownload(latestItem);
      }
    });

    return card;
  }

  function startDirectDownload(item) {
    const btnDl = document.getElementById(`btn_dl_${item.id}`);
    const boxDl = document.getElementById(`dl_box_${item.id}`);
    const statusLbl = document.getElementById(`status_lbl_${item.id}`);
    const percentLbl = document.getElementById(`percent_lbl_${item.id}`);
    const bar = document.getElementById(`bar_${item.id}`);
    const ctrls = document.getElementById(`ctrls_${item.id}`);
    const doneBanner = document.getElementById(`done_banner_${item.id}`);
    const statsRow = boxDl ? boxDl.querySelector('.stats-row') : null;

    if (btnDl) btnDl.disabled = true;
    if (boxDl) boxDl.style.display = 'flex';
    if (ctrls) ctrls.style.display = 'none';
    if (statsRow) statsRow.style.display = 'none';
    if (doneBanner) doneBanner.style.display = 'none';
    if (statusLbl) statusLbl.textContent = 'Đang gửi vào trình tải xuống...';
    if (percentLbl) percentLbl.textContent = '';
    if (bar) bar.style.width = '100%';

    chrome.runtime.sendMessage({ action: 'downloadDirect', item }, (response) => {
      if (btnDl) btnDl.disabled = false;
      if (response && response.success) {
        if (statusLbl) statusLbl.textContent = 'Đã bắt đầu tải!';
        if (doneBanner) {
          doneBanner.textContent = '✅ Video đang được tải về thư mục Downloads.';
          doneBanner.style.display = 'flex';
        }
        showToast('Đang tải video về Downloads!');
      } else {
        const errMsg = (response && response.error) ? response.error : 'Không thể bắt đầu tải';
        if (statusLbl) statusLbl.textContent = `Lỗi tải: ${errMsg}`;
        showToast('Không thể tải video!');
      }
    });
  }

  function rejectNonVideoItem(item) {
    if (!currentTabId) return;
    chrome.runtime.sendMessage({
      action: 'removeInvalidLink',
      tabId: currentTabId,
      linkId: item.id
    });
  }

  async function parsePlaylistDetails(item) {
    const durEl = document.getElementById(`dur_${item.id}`);
    try {
      await ensureStreamHeaders([item.url], item.referer, item.origin);
      const res = await fetch(item.url);
      if (!res.ok) {
        if (res.status === 404 || res.status === 410) {
          rejectNonVideoItem(item);
          return;
        }
        throw new Error(`HTTP ${res.status}`);
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (/^(image|font|audio|text\/html|text\/css|text\/vtt|application\/javascript)/i.test(contentType)) {
        rejectNonVideoItem(item);
        return;
      }

      const text = await res.text();

      if (/<MPD[\s>]/i.test(text)) {
        const mpdInfo = parseMpdInfo(text);
        if (!mpdInfo.isVideo) {
          rejectNonVideoItem(item);
          return;
        }
        if (durEl) durEl.textContent = `⏱ ${mpdInfo.durationStr}`;
        return;
      }

      if (!text.includes('#EXTM3U')) {
        rejectNonVideoItem(item);
        return;
      }

      const qualityRow = document.getElementById(`quality_row_${item.id}`);
      const qualitySelect = document.getElementById(`select_${item.id}`);

      if (text.includes('#EXT-X-STREAM-INF')) {
        // Master Playlist
        const variants = parseMasterVariantsList(text, item.url);
        if (variants.length === 0) {
          rejectNonVideoItem(item);
          return;
        }

        if (qualityRow && qualitySelect) {
          qualityRow.style.display = 'flex';
          qualitySelect.innerHTML = '';
          variants.forEach((v) => {
            const opt = document.createElement('option');
            opt.value = v.url;
            if (v.audioUrl) opt.dataset.audioUrl = v.audioUrl;
            opt.textContent = `${v.res} (${v.bw ? Math.round(v.bw / 1000) + ' kbps' : 'Gốc'})`;
            qualitySelect.appendChild(opt);
          });

          const variantUrls = [];
          variants.forEach((v) => {
            variantUrls.push(v.url);
            if (v.audioUrl) variantUrls.push(v.audioUrl);
          });
          await ensureStreamHeaders(variantUrls, item.referer, item.origin);

          const sampleInfo = await parseSinglePlaylist(variants[0].url);
          if (durEl) {
            const bestRes = variants[0].res && variants[0].res !== 'Tự động' ? variants[0].res : '';
            durEl.textContent = bestRes
              ? `⏱ ${sampleInfo.durationStr} • ${bestRes}`
              : `⏱ ${sampleInfo.durationStr}`;
            if (sampleInfo.totalSegments > 0) {
              durEl.title = `Tổng: ${sampleInfo.totalSegments} đoạn`;
            }
          }
        }
      } else {
        // Single Playlist
        const singleInfo = parseSinglePlaylistText(text, item.url);
        if (!singleInfo.isValid || !singleInfo.isVideo) {
          rejectNonVideoItem(item);
          return;
        }
        if (durEl) {
          durEl.textContent = `⏱ ${singleInfo.durationStr}`;
          durEl.title = `Tổng: ${singleInfo.totalSegments} đoạn`;
        }
      }
    } catch (err) {
      if (durEl) {
        durEl.textContent = item.format.includes('DASH') ? '⏱ Video DASH' : '⏱ Video HLS';
      }
    }
  }

  // Bộ tải video qua worker nền (đóng thanh bên vẫn tiếp tục tải)
  async function startInlineDownload(item) {
    const btnDl = document.getElementById(`btn_dl_${item.id}`);
    const boxDl = document.getElementById(`dl_box_${item.id}`);
    const qualitySelect = document.getElementById(`select_${item.id}`);
    const qualityRow = document.getElementById(`quality_row_${item.id}`);

    const statusLbl = document.getElementById(`status_lbl_${item.id}`);
    const percentLbl = document.getElementById(`percent_lbl_${item.id}`);
    const bar = document.getElementById(`bar_${item.id}`);
    const speedEl = document.getElementById(`speed_${item.id}`);
    const sizeEl = document.getElementById(`size_${item.id}`);
    const etaEl = document.getElementById(`eta_${item.id}`);
    const pauseBtn = document.getElementById(`pause_${item.id}`);
    const cancelBtn = document.getElementById(`cancel_${item.id}`);
    const ctrls = document.getElementById(`ctrls_${item.id}`);
    const doneBanner = document.getElementById(`done_banner_${item.id}`);

    btnDl.style.display = 'none';
    if (qualityRow) qualityRow.style.display = 'none';
    boxDl.style.display = 'flex';
    doneBanner.style.display = 'none';
    ctrls.style.display = 'flex';
    statusLbl.textContent = 'Đang chuẩn bị tải ngầm...';

    let variantUrl = null;
    let audioUrl = null;
    if (qualitySelect && qualitySelect.value) {
      variantUrl = qualitySelect.value;
      const selectedOpt = qualitySelect.selectedOptions && qualitySelect.selectedOptions[0];
      if (selectedOpt && selectedOpt.dataset.audioUrl) {
        audioUrl = selectedOpt.dataset.audioUrl;
      }
    }

    chrome.runtime.sendMessage({ action: 'startDownloadJob', item, variantUrl, audioUrl }, (res) => {
      if (!res || !res.success || !res.jobId) {
        statusLbl.textContent = `Lỗi tải: ${(res && res.error) || 'Không thể bắt đầu'}`;
        btnDl.style.display = 'flex';
        ctrls.style.display = 'none';
        return;
      }
      const jobId = res.jobId;
      activeDownloads.set(item.id, { jobId, isPaused: false });
      pauseBtn.onclick = () => {
        const st = activeDownloads.get(item.id);
        const pausedNow = Boolean(st && st.isPaused);
        chrome.runtime.sendMessage({ action: pausedNow ? 'resumeDownloadJob' : 'pauseDownloadJob', jobId });
      };
      cancelBtn.onclick = () => {
        chrome.runtime.sendMessage({ action: 'cancelDownloadJob', jobId });
      };
      applyJobToSidepanelCard(item.id, { status: 'preparing', percent: 0, downloadedBytes: 0, speedMBs: 0, etaText: '--:--' }, {
        btnDl, boxDl, qualityRow, qualitySelect, statusLbl, percentLbl, bar, speedEl, sizeEl, etaEl, pauseBtn, ctrls, doneBanner
      });
    });
  }

  function applyJobToSidepanelCard(itemId, job, cachedEls) {
    const btnDl = (cachedEls && cachedEls.btnDl) || document.getElementById(`btn_dl_${itemId}`);
    const boxDl = (cachedEls && cachedEls.boxDl) || document.getElementById(`dl_box_${itemId}`);
    const qualityRow = (cachedEls && cachedEls.qualityRow) || document.getElementById(`quality_row_${itemId}`);
    const qualitySelect = (cachedEls && cachedEls.qualitySelect) || document.getElementById(`select_${itemId}`);
    const statusLbl = (cachedEls && cachedEls.statusLbl) || document.getElementById(`status_lbl_${itemId}`);
    const percentLbl = (cachedEls && cachedEls.percentLbl) || document.getElementById(`percent_lbl_${itemId}`);
    const bar = (cachedEls && cachedEls.bar) || document.getElementById(`bar_${itemId}`);
    const speedEl = (cachedEls && cachedEls.speedEl) || document.getElementById(`speed_${itemId}`);
    const sizeEl = (cachedEls && cachedEls.sizeEl) || document.getElementById(`size_${itemId}`);
    const etaEl = (cachedEls && cachedEls.etaEl) || document.getElementById(`eta_${itemId}`);
    const pauseBtn = (cachedEls && cachedEls.pauseBtn) || document.getElementById(`pause_${itemId}`);
    const ctrls = (cachedEls && cachedEls.ctrls) || document.getElementById(`ctrls_${itemId}`);
    const doneBanner = (cachedEls && cachedEls.doneBanner) || document.getElementById(`done_banner_${itemId}`);
    if (!boxDl || !statusLbl) return;

    const pct = Math.max(0, Math.min(100, job.percent || 0));
    boxDl.style.display = 'flex';
    if (btnDl) btnDl.style.display = 'none';
    if (qualityRow) qualityRow.style.display = 'none';
    if (bar) bar.style.width = `${job.status === 'completed' ? 100 : pct}%`;
    if (percentLbl) percentLbl.textContent = `${job.status === 'completed' ? 100 : pct}%`;
    if (speedEl) speedEl.textContent = `${(job.speedMBs || 0).toFixed(2)} MB/s`;
    if (sizeEl) sizeEl.textContent = `${((job.downloadedBytes || 0) / (1024 * 1024)).toFixed(1)} MB`;
    if (etaEl) etaEl.textContent = job.etaText || '--:--';

    const stateRef = activeDownloads.get(itemId);
    if (stateRef) stateRef.isPaused = job.status === 'paused';

    if (job.status === 'preparing') {
      statusLbl.textContent = 'Đang chuẩn bị tải ngầm...';
      if (ctrls) ctrls.style.display = 'flex';
      if (doneBanner) doneBanner.style.display = 'none';
    } else if (job.status === 'downloading') {
      statusLbl.textContent = job.total > 0 ? `Đang tải: ${job.done || 0}/${job.total} đoạn` : 'Đang tải về...';
      if (pauseBtn) pauseBtn.textContent = 'Tạm dừng';
      if (ctrls) ctrls.style.display = 'flex';
      if (doneBanner) doneBanner.style.display = 'none';
    } else if (job.status === 'paused') {
      statusLbl.textContent = 'Đã tạm dừng tải.';
      if (pauseBtn) pauseBtn.textContent = 'Tiếp tục';
      if (ctrls) ctrls.style.display = 'flex';
    } else if (job.status === 'muxing' || job.status === 'saving') {
      statusLbl.textContent = 'Đang hoàn tất video...';
      if (ctrls) ctrls.style.display = 'none';
    } else if (job.status === 'completed') {
      statusLbl.textContent = '✅ Đã hoàn tất!';
      if (ctrls) ctrls.style.display = 'none';
      if (doneBanner) doneBanner.style.display = 'flex';
      activeDownloads.delete(itemId);
    } else if (job.status === 'cancelled') {
      boxDl.style.display = 'none';
      if (btnDl) btnDl.style.display = 'flex';
      if (qualityRow && qualitySelect && qualitySelect.children.length > 0) qualityRow.style.display = 'flex';
      activeDownloads.delete(itemId);
    } else if (job.status === 'error') {
      statusLbl.textContent = `Lỗi tải: ${job.error || 'Không rõ'}`;
      if (ctrls) ctrls.style.display = 'none';
      if (btnDl) btnDl.style.display = 'flex';
      activeDownloads.delete(itemId);
    }
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2000);
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  init();
});
