(() => {
  if (window.__rpmContentReady) return;
  window.__rpmContentReady = true;

  const STORAGE_SETTINGS = "rpm_settings";
  const STORAGE_HISTORY = "rpm_history";
  const RANGE_SIZE = 30;
  const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
  const LANGUAGES = [
    { code: "vi-VN", label: "Tiếng Việt", short: "Tiếng Việt" },
    { code: "en", label: "English", short: "English" },
    { code: "th-TH", label: "ภาษาไทย", short: "Thái" },
    { code: "id-ID", label: "Indonesia", short: "Indonesia" },
    { code: "ko-KR", label: "한국어", short: "Hàn" },
    { code: "ja-JP", label: "日本語", short: "Nhật" },
    { code: "", label: "Bản gốc", short: "Bản gốc" },
  ];

  const ICONS = {
    film: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 4v16M17 4v16M2 9h5M2 15h5M17 9h5M17 15h5"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5Z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.5" height="14" rx="1.2"/><rect x="13.5" y="5" width="4.5" height="14" rx="1.2"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2.4v14H6V5Zm3.8 7L19 5.5v13L9.8 12Z"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.6 5H18v14h-2.4V5ZM5 18.5v-13L14.2 12 5 18.5Z"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
    pip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><rect x="11" y="11" width="8" height="6" rx="1" fill="currentColor"/></svg>',
    volHigh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.8a9 9 0 0 1 0 12.4"/></svg>',
    volMute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="m22 9-6 6M16 9l6 6"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    chevronDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    returnIn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
    backHost: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
    fitRatio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
    grip: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M14 6 6 14M14 10.5 10.5 14"/></svg>',
  };

  const DEFAULT_SETTINGS = {
    language: "vi-VN",
    playbackRate: 1.25,
    volume: 0.85,
    muted: false,
    autoNext: true,
    autoOpen: false,
  };

  const state = {
    settings: { ...DEFAULT_SETTINGS },
    history: {},
    pageContext: null,
    seriesId: "",
    seriesTitle: "",
    creatorId: "",
    creatorHandle: "",
    coverUrl: "",
    totalEpisodes: 0,
    episodes: [],
    episodeCache: new Map(),
    recommendations: [],
    currentIndex: 0,
    currentRange: 0,
    sideTab: "episodes",
    isOpen: false,
    isPipOpen: false,
    pipWindow: null,
    userPaused: false,
    autoAdvancing: false,
    candidateUrls: [],
    candidateIdx: 0,
    didRefreshCurrent: false,
    lastProgressSave: 0,
    pendingResumeTime: 0,
    toastTimer: null,
    autoOpenedKey: "",
    preloadVideo: null,
    preloadedUrl: "",
    lastRateWriteAt: 0,
    lastPipW: 0,
    lastPipH: 0,
    lastPipRatio: 0,
    ignorePipResizeUntil: 0,
    pipResizeTimer: null,
  };

  let dom = null;

  function storageGet(keys) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(keys, (res) => resolve(res || {}));
      } catch {
        resolve({});
      }
    });
  }

  function storageSet(obj) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set(obj, () => resolve());
      } catch {
        resolve();
      }
    });
  }

  function formatTime(sec) {
    const n = Number.isFinite(sec) && sec > 0 ? Math.floor(sec) : 0;
    const h = Math.floor(n / 3600);
    const m = Math.floor((n % 3600) / 60);
    const s = n % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function getLanguageInfo(code) {
    return LANGUAGES.find((l) => l.code === code) || LANGUAGES[0];
  }

  function normalizeEpisode(raw, fallbackNumber) {
    const video = raw?.video || {};
    const dramaData = raw?.dramaInfo?.DramaVideoData || {};
    const origId = String(video.videoID || "");
    const playUri = String(video.PlayAddrStruct?.Uri || "");
    const urls = [];

    const addUrl = (u) => {
      if (typeof u === "string" && u.startsWith("http") && !urls.includes(u)) {
        urls.push(u);
      }
    };

    const gears = Array.isArray(video.bitrateInfo) ? [...video.bitrateInfo] : [];
    gears.sort((a, b) => {
      const score = (g) => {
        let s = 0;
        if (String(g.GearName || "").includes("540")) s += 30;
        if (String(g.GearName || "").includes("720")) s += 40;
        if (String(g.CodecType || "").toLowerCase() === "h264") s += 15;
        return s;
      };
      return score(b) - score(a);
    });

    if (video.playAddr) addUrl(video.playAddr);
    if (Array.isArray(video.PlayAddrStruct?.UrlList)) {
      video.PlayAddrStruct.UrlList.forEach(addUrl);
    }
    for (const g of gears) {
      if (Array.isArray(g?.PlayAddr?.UrlList)) {
        g.PlayAddr.UrlList.forEach(addUrl);
      }
    }

    const epNum = Number(dramaData.EpisodeNumber || fallbackNumber || 1);
    const title = String(dramaData.TranslatedDescription || raw?.desc || `Tập ${epNum}`).trim();
    const isLocalized = Boolean(origId && playUri && origId !== playUri);

    return {
      itemId: String(raw?.id || ""),
      episodeNumber: epNum,
      title,
      duration: Number(video.duration || 0),
      width: Number(video.width || 0),
      height: Number(video.height || 0),
      coverUrl: String(video.cover || ""),
      metaLang: String(raw?.dramaInfo?.metadataLanguageCode || dramaData.LanguageCode || ""),
      isLocalized,
      urls,
    };
  }

  function showToast(msg) {
    if (!dom?.toast) return;
    dom.toast.textContent = msg;
    dom.toast.classList.add("is-visible");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      dom?.toast?.classList.remove("is-visible");
    }, 2000);
  }

  function setStatus(text, loading = false) {
    if (!dom?.statusPill) return;
    if (!text) {
      dom.statusPill.hidden = true;
      return;
    }
    dom.statusPill.hidden = false;
    dom.statusSpinner.style.display = loading ? "block" : "none";
    dom.statusText.textContent = text;
  }

  function setHostLocked(active) {
    window.postMessage({ type: "rpm:pause-host", active }, "*");
  }

  async function loadSettingsAndHistory() {
    const data = await storageGet([STORAGE_SETTINGS, STORAGE_HISTORY]);
    if (data[STORAGE_SETTINGS] && typeof data[STORAGE_SETTINGS] === "object") {
      state.settings = { ...DEFAULT_SETTINGS, ...data[STORAGE_SETTINGS], autoNext: true };
    }
    if (data[STORAGE_HISTORY] && typeof data[STORAGE_HISTORY] === "object") {
      state.history = data[STORAGE_HISTORY];
    }
  }

  async function saveSettings() {
    await storageSet({ [STORAGE_SETTINGS]: state.settings });
  }

  async function saveProgress(force = false, options = {}) {
    const ep = state.episodes[state.currentIndex];
    if (!state.seriesId || !ep) return;
    // Không ghi đè mốc thời gian cũ khi đang chờ nhảy tới vị trí xem tiếp
    if (state.pendingResumeTime > 0 && options.overrideTime === undefined) return;
    const now = Date.now();
    if (!force && now - state.lastProgressSave < 2000) return;
    state.lastProgressSave = now;

    const existing = state.history[state.seriesId] || {};
    const watchedSet = new Set(Array.isArray(existing.watchedEps) ? existing.watchedEps : []);
    watchedSet.add(ep.episodeNumber);
    const watchedEps = [...watchedSet].sort((a, b) => a - b);

    const dur = Number.isFinite(dom?.video?.duration) && dom.video.duration > 0
      ? Math.floor(dom.video.duration)
      : Math.floor(ep.duration || 0);
    const rawTime = options.overrideTime !== undefined
      ? Number(options.overrideTime)
      : (Number.isFinite(dom?.video?.currentTime) ? Number(dom.video.currentTime) : 0);
    const cleanTime = dur > 5 && rawTime >= dur - 3 ? 0 : Math.max(0, Math.floor(rawTime));

    const epTimes = { ...(existing.epTimes && typeof existing.epTimes === "object" ? existing.epTimes : {}) };
    if (cleanTime >= 3) {
      epTimes[ep.episodeNumber] = cleanTime;
    } else if (options.overrideTime === 0 || (dur > 5 && rawTime >= dur - 3)) {
      delete epTimes[ep.episodeNumber];
    }

    const savedTime = options.overrideTime !== undefined
      ? cleanTime
      : (rawTime === 0 && existing.episodeNumber === ep.episodeNumber && Number(existing.currentTime) >= 3 && !options.allowZero
        ? Number(existing.currentTime)
        : cleanTime);

    state.history[state.seriesId] = {
      seriesId: state.seriesId,
      seriesTitle: state.seriesTitle || existing.seriesTitle || "Phim ngắn",
      coverUrl: state.coverUrl || ep.coverUrl || existing.coverUrl || "",
      creatorId: state.creatorId || existing.creatorId || "",
      creatorHandle: state.creatorHandle || existing.creatorHandle || "",
      episodeNumber: ep.episodeNumber,
      itemId: ep.itemId,
      currentTime: savedTime,
      duration: dur,
      totalEpisodes: state.totalEpisodes || state.episodes.length || existing.totalEpisodes || 0,
      watchedEps,
      epTimes,
      updatedAt: now,
    };

    const entries = Object.values(state.history).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const trimmed = {};
    entries.slice(0, 40).forEach((entry) => {
      trimmed[entry.seriesId] = entry;
    });
    state.history = trimmed;
    await storageSet({ [STORAGE_HISTORY]: trimmed });
  }

  function showResumeBanner(saved) {
    if (!dom?.resumeBanner || !saved || !saved.episodeNumber) return;
    const timeText = saved.currentTime >= 3 ? ` · ${formatTime(saved.currentTime)}` : "";
    dom.resumeText.textContent = `Đang xem dở Tập ${saved.episodeNumber}${timeText}`;
    dom.resumeBanner.hidden = false;
    dom.resumeAction.onclick = () => {
      dom.resumeBanner.hidden = true;
      const targetIdx = state.episodes.findIndex((e) => e.episodeNumber === Number(saved.episodeNumber));
      if (targetIdx >= 0) {
        playEpisode(targetIdx, { resumeTime: Number(saved.currentTime || 0), fromResume: true });
      }
    };
    dom.resumeDismiss.onclick = () => {
      dom.resumeBanner.hidden = true;
    };
  }

  function hideResumeBanner() {
    if (dom?.resumeBanner) dom.resumeBanner.hidden = true;
  }

  function makeSelectHtml(id, options, selectedVal, ariaLabel) {
    const opts = options
      .map((o) => `<option value="${escapeAttr(o.value)}"${String(o.value) === String(selectedVal) ? " selected" : ""}>${escapeHtml(o.label)}</option>`)
      .join("");
    return `
      <span class="rpm-select-wrap">
        <select class="rpm-select" id="${id}" aria-label="${escapeAttr(ariaLabel)}">${opts}</select>
        <span class="rpm-select-arrow" aria-hidden="true">${ICONS.chevronDown}</span>
      </span>
    `;
  }

  function escapeHtml(str) {
    return String(str || "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  function escapeAttr(str) {
    return escapeHtml(str);
  }

  function readFallbackContext() {
    try {
      const m = location.pathname.match(/\/video\/(\d+)/);
      const urlItemId = m ? m[1] : "";
      const el = document.getElementById("__UNIVERSAL_DATA_FOR_REHYDRATION__");
      if (!el?.textContent) return null;
      const data = JSON.parse(el.textContent);
      const item = data?.__DEFAULT_SCOPE__?.["webapp.video-detail"]?.itemInfo?.itemStruct;
      if (!item?.dramaInfo?.dramaID) return null;
      if (urlItemId && item.id !== urlItemId) return null;
      return {
        itemId: String(item.id || ""),
        seriesId: String(item.dramaInfo.dramaID || ""),
        seriesTitle: String(item.dramaInfo.dramaName || ""),
        episodeNumber: Number(item.dramaInfo.DramaVideoData?.EpisodeNumber || 1),
        totalEpisodes: Number(item.dramaInfo.numVideos || 0),
        creatorId: String(item.dramaInfo.authorUID || item.author?.id || ""),
        creatorHandle: String(item.author?.uniqueId || ""),
        coverUrl: String(item.dramaInfo.cover?.UrlList?.[0] || item.video?.cover || ""),
      };
    } catch {
      return null;
    }
  }

  function triggerOpenFromUi(e) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const ctx = state.pageContext || readFallbackContext();
    if (ctx?.seriesId) {
      openSeries(ctx);
      return;
    }
    window.postMessage({ type: "rpm:request-context" }, "*");
    setTimeout(() => {
      const retryCtx = state.pageContext || readFallbackContext();
      if (retryCtx?.seriesId) {
        openSeries(retryCtx);
      }
    }, 220);
  }

  function mountInlineButton(info) {
    const existing = document.querySelector(".rpm-inline-trigger");
    if (!info || !info.seriesId) {
      if (existing) existing.hidden = true;
      return false;
    }

    const autoScroll = document.querySelector('[data-e2e="cinema-playback-control-autoscroll"]');
    const rightGroup = autoScroll?.parentElement;
    if (!rightGroup) return false;

    let btn = rightGroup.querySelector(".rpm-inline-trigger");
    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rpm-inline-trigger";
      btn.title = "Mở Rạp Phim Ngắn (lồng tiếng Việt, PiP liền mạch)";
      btn.innerHTML = `${ICONS.film}<span>Rạp phim</span><span class="rpm-inline-badge"></span>`;
      btn.addEventListener("pointerdown", (e) => e.stopPropagation());
      btn.addEventListener("mousedown", (e) => e.stopPropagation());
      btn.addEventListener("click", triggerOpenFromUi);
      rightGroup.insertBefore(btn, autoScroll);
    }

    const badge = btn.querySelector(".rpm-inline-badge");
    if (badge) {
      badge.textContent = info.totalEpisodes ? `${info.totalEpisodes} tập` : "";
    }
    btn.hidden = false;
    return true;
  }

  function ensureDom() {
    if (dom) return dom;

    const root = document.createElement("div");
    root.id = "rpm-theater-root";
    root.className = "rpm-root";

    const launcher = document.createElement("button");
    launcher.type = "button";
    launcher.className = "rpm-launcher";
    launcher.hidden = true;
    launcher.innerHTML = `${ICONS.film}<span>Xem phim ngắn</span><span class="rpm-launcher-badge"></span>`;
    launcher.addEventListener("click", triggerOpenFromUi);

    const overlay = document.createElement("div");
    overlay.className = "rpm-overlay";
    overlay.hidden = true;
    overlay.innerHTML = `
      <header class="rpm-topbar">
        <div class="rpm-brand">
          <div class="rpm-brand-mark" aria-hidden="true">${ICONS.film}</div>
          <div class="rpm-title-group">
            <h2 class="rpm-series-title"></h2>
            <div class="rpm-series-sub"></div>
          </div>
        </div>
        <div class="rpm-topbar-actions">
          <button type="button" class="rpm-btn rpm-btn-primary" id="rpm-top-pip" title="Mở cửa sổ nổi Picture-in-Picture">
            ${ICONS.pip}<span>Mở PiP</span>
          </button>
          <button type="button" class="rpm-btn" id="rpm-close-btn" title="Đóng Rạp Phim và quay lại trình phát gốc TikTok">
            ${ICONS.backHost}<span>Về TikTok gốc</span>
          </button>
        </div>
      </header>
      <div class="rpm-layout">
        <div class="rpm-stage-col" id="rpm-stage-col">
          <div class="rpm-pip-placeholder" id="rpm-pip-placeholder">
            <h3>Đang phát trong cửa sổ nổi</h3>
            <p>Bạn có thể chuyển tập, chọn tập, đổi tốc độ và ngôn ngữ lồng tiếng ngay trên cửa sổ Picture-in-Picture.</p>
            <button type="button" class="rpm-btn rpm-btn-primary" id="rpm-return-btn">
              ${ICONS.returnIn}<span>Đưa về màn hình chính</span>
            </button>
          </div>
        </div>
        <aside class="rpm-sidebar">
          <div class="rpm-tabs" role="tablist">
            <button type="button" class="rpm-tab is-active" data-tab="episodes" role="tab">
              ${ICONS.list}<span>Danh sách tập</span>
            </button>
            <button type="button" class="rpm-tab" data-tab="recs" role="tab">
              ${ICONS.spark}<span>Phim gợi ý</span>
            </button>
          </div>
          <div class="rpm-side-pane" id="rpm-pane-episodes">
            <div class="rpm-range-row" id="rpm-range-row"></div>
            <div class="rpm-ep-grid" id="rpm-ep-grid"></div>
          </div>
          <div class="rpm-side-pane" id="rpm-pane-recs" hidden>
            <div class="rpm-rec-list" id="rpm-rec-list"></div>
          </div>
        </aside>
      </div>
    `;

    const shell = document.createElement("div");
    shell.className = "rpm-player-shell";
    shell.id = "rpm-player-shell";
    shell.innerHTML = `
      <div class="rpm-stage-hud">
        <div class="rpm-hud-left">
          <span class="rpm-hud-ep" id="rpm-hud-ep">Tập 1</span>
          <span class="rpm-hud-title" id="rpm-hud-title"></span>
        </div>
        <span class="rpm-hud-lang" id="rpm-hud-lang">Tiếng Việt</span>
      </div>
      <div class="rpm-resume-banner" id="rpm-resume-banner" hidden>
        <span class="rpm-resume-text" id="rpm-resume-text"></span>
        <div class="rpm-resume-actions">
          <button type="button" class="rpm-btn rpm-btn-primary rpm-resume-go" id="rpm-resume-action">${ICONS.play}<span>Xem tiếp</span></button>
          <button type="button" class="rpm-btn rpm-btn-icon rpm-resume-x" id="rpm-resume-dismiss" title="Bỏ qua">${ICONS.close}</button>
        </div>
      </div>
      <div class="rpm-video-wrap" id="rpm-video-wrap">
        <video class="rpm-video" id="rpm-video" playsinline preload="auto"></video>
        <div class="rpm-status-pill" id="rpm-status-pill" role="status" aria-live="polite" hidden>
          <span class="rpm-spinner" id="rpm-status-spinner"></span>
          <span id="rpm-status-text"></span>
        </div>
        <div class="rpm-toast" id="rpm-toast" role="status" aria-live="polite"></div>
        <div class="rpm-pip-drawer" id="rpm-pip-drawer" hidden>
          <div class="rpm-pip-drawer-head">
            <h3 class="rpm-pip-drawer-title" id="rpm-pip-drawer-title">Chọn tập</h3>
            <button type="button" class="rpm-btn rpm-btn-icon" id="rpm-pip-drawer-close" title="Đóng danh sách tập">${ICONS.close}</button>
          </div>
          <div class="rpm-pip-drawer-body">
            <div class="rpm-range-row" id="rpm-pip-range-row"></div>
            <div class="rpm-ep-grid" id="rpm-pip-ep-grid"></div>
          </div>
        </div>
      </div>
      <div class="rpm-controls" id="rpm-controls">
        <div class="rpm-progress-row">
          <span class="rpm-time" id="rpm-time-cur">00:00</span>
          <input type="range" class="rpm-seek" id="rpm-seek" min="0" max="100" step="0.1" value="0" aria-label="Tiến độ video">
          <span class="rpm-time" id="rpm-time-dur">00:00</span>
        </div>
        <div class="rpm-ctrl-row">
          <div class="rpm-ctrl-group">
            <button type="button" class="rpm-btn rpm-btn-icon" id="rpm-btn-prev" title="Tập trước">${ICONS.prev}</button>
            <button type="button" class="rpm-btn rpm-btn-icon rpm-btn-primary" id="rpm-btn-play" title="Phát hoặc tạm dừng">${ICONS.play}</button>
            <button type="button" class="rpm-btn rpm-btn-icon" id="rpm-btn-next" title="Tập sau">${ICONS.next}</button>
            <button type="button" class="rpm-btn" id="rpm-btn-eplist" title="Chọn tập ngay trong trình phát">${ICONS.list}<span>Tập</span></button>
          </div>
          <div class="rpm-ctrl-group">
            ${makeSelectHtml(
              "rpm-sel-rate",
              PLAYBACK_RATES.map((r) => ({ value: r, label: `${r}x` })),
              state.settings.playbackRate,
              "Tốc độ phát"
            )}
            ${makeSelectHtml(
              "rpm-sel-lang",
              LANGUAGES.map((l) => ({ value: l.code, label: l.short })),
              state.settings.language,
              "Ngôn ngữ lồng tiếng"
            )}
            <span class="rpm-volume-wrap">
              <button type="button" class="rpm-btn rpm-btn-icon" id="rpm-btn-mute" title="Bật hoặc tắt tiếng">${ICONS.volHigh}</button>
              <input type="range" class="rpm-volume" id="rpm-volume" min="0" max="1" step="0.05" value="${state.settings.volume}" aria-label="Âm lượng">
            </span>
            <button type="button" class="rpm-btn rpm-btn-icon rpm-pip-only" id="rpm-btn-fit" title="Giãn cửa sổ PiP khớp đúng tỉ lệ video (R)">${ICONS.fitRatio}</button>
            <button type="button" class="rpm-btn rpm-btn-icon" id="rpm-btn-pip" title="Picture-in-Picture">${ICONS.pip}</button>
            <button type="button" class="rpm-btn rpm-btn-icon" id="rpm-btn-back-host" title="Chuyển về trình gốc TikTok">${ICONS.backHost}</button>
          </div>
        </div>
      </div>
      <div class="rpm-pip-resize-grip" id="rpm-pip-grip" title="Kéo để giãn cửa sổ PiP đúng tỉ lệ video" aria-label="Kéo đổi cỡ cửa sổ PiP đúng tỉ lệ">${ICONS.grip}</div>
    `;

    overlay.querySelector("#rpm-stage-col").appendChild(shell);
    root.appendChild(launcher);
    root.appendChild(overlay);
    document.body.appendChild(root);

    dom = {
      root,
      launcher,
      launcherBadge: launcher.querySelector(".rpm-launcher-badge"),
      overlay,
      stageCol: overlay.querySelector("#rpm-stage-col"),
      pipPlaceholder: overlay.querySelector("#rpm-pip-placeholder"),
      seriesTitle: overlay.querySelector(".rpm-series-title"),
      seriesSub: overlay.querySelector(".rpm-series-sub"),
      topPipBtn: overlay.querySelector("#rpm-top-pip"),
      closeBtn: overlay.querySelector("#rpm-close-btn"),
      returnBtn: overlay.querySelector("#rpm-return-btn"),
      rangeRow: overlay.querySelector("#rpm-range-row"),
      epGrid: overlay.querySelector("#rpm-ep-grid"),
      recList: overlay.querySelector("#rpm-rec-list"),
      paneEpisodes: overlay.querySelector("#rpm-pane-episodes"),
      paneRecs: overlay.querySelector("#rpm-pane-recs"),
      tabs: [...overlay.querySelectorAll(".rpm-tab")],
      shell,
      hud: shell.querySelector(".rpm-stage-hud"),
      controls: shell.querySelector("#rpm-controls"),
      video: shell.querySelector("#rpm-video"),
      hudEp: shell.querySelector("#rpm-hud-ep"),
      hudTitle: shell.querySelector("#rpm-hud-title"),
      hudLang: shell.querySelector("#rpm-hud-lang"),
      resumeBanner: shell.querySelector("#rpm-resume-banner"),
      resumeText: shell.querySelector("#rpm-resume-text"),
      resumeAction: shell.querySelector("#rpm-resume-action"),
      resumeDismiss: shell.querySelector("#rpm-resume-dismiss"),
      statusPill: shell.querySelector("#rpm-status-pill"),
      statusSpinner: shell.querySelector("#rpm-status-spinner"),
      statusText: shell.querySelector("#rpm-status-text"),
      toast: shell.querySelector("#rpm-toast"),
      timeCur: shell.querySelector("#rpm-time-cur"),
      timeDur: shell.querySelector("#rpm-time-dur"),
      seek: shell.querySelector("#rpm-seek"),
      btnPrev: shell.querySelector("#rpm-btn-prev"),
      btnPlay: shell.querySelector("#rpm-btn-play"),
      btnNext: shell.querySelector("#rpm-btn-next"),
      btnEpList: shell.querySelector("#rpm-btn-eplist"),
      selRate: shell.querySelector("#rpm-sel-rate"),
      selLang: shell.querySelector("#rpm-sel-lang"),
      btnMute: shell.querySelector("#rpm-btn-mute"),
      volume: shell.querySelector("#rpm-volume"),
      btnFit: shell.querySelector("#rpm-btn-fit"),
      btnPip: shell.querySelector("#rpm-btn-pip"),
      btnBackHost: shell.querySelector("#rpm-btn-back-host"),
      pipGrip: shell.querySelector("#rpm-pip-grip"),
      pipDrawer: shell.querySelector("#rpm-pip-drawer"),
      pipDrawerTitle: shell.querySelector("#rpm-pip-drawer-title"),
      pipDrawerClose: shell.querySelector("#rpm-pip-drawer-close"),
      pipRangeRow: shell.querySelector("#rpm-pip-range-row"),
      pipEpGrid: shell.querySelector("#rpm-pip-ep-grid"),
    };

    bindEvents();
    return dom;
  }

  function applyPlaybackPrefs() {
    if (!dom?.video) return;
    const v = dom.video;
    state.lastRateWriteAt = Date.now();
    v.playbackRate = Number(state.settings.playbackRate) || 1.25;
    v.defaultPlaybackRate = Number(state.settings.playbackRate) || 1.25;
    v.volume = Math.max(0, Math.min(1, Number(state.settings.volume ?? 0.85)));
    v.muted = Boolean(state.settings.muted);
    syncControlsUi();
  }

  function syncControlsUi() {
    if (!dom) return;
    const v = dom.video;
    dom.btnPlay.innerHTML = v.paused ? ICONS.play : ICONS.pause;
    const isMuted = v.muted || v.volume === 0;
    dom.btnMute.innerHTML = isMuted ? ICONS.volMute : ICONS.volHigh;
    dom.btnMute.classList.toggle("is-muted", isMuted);
    dom.volume.value = String(v.muted ? 0 : v.volume);
    dom.selRate.value = String(state.settings.playbackRate);
    dom.selLang.value = String(state.settings.language);
    dom.btnPip.classList.toggle("rpm-btn-active", state.isPipOpen);
    dom.btnPip.hidden = state.isPipOpen;
    dom.topPipBtn.classList.toggle("rpm-btn-active", state.isPipOpen);
    dom.btnPrev.disabled = state.currentIndex <= 0;
    dom.btnNext.disabled = state.currentIndex >= state.episodes.length - 1;
    dom.btnEpList.style.display = state.isPipOpen ? "inline-flex" : "none";
  }

  function updateMediaSession() {
    if (!("mediaSession" in navigator)) return;
    const ep = state.episodes[state.currentIndex];
    if (!ep) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `Tập ${ep.episodeNumber} - ${state.seriesTitle || "Phim ngắn"}`,
        artist: state.creatorHandle ? `@${state.creatorHandle}` : "Rạp Phim Ngắn",
        album: state.seriesTitle || "Phim ngắn",
        artwork: ep.coverUrl || state.coverUrl ? [{ src: ep.coverUrl || state.coverUrl }] : [],
      });
      navigator.mediaSession.setActionHandler("play", () => {
        state.userPaused = false;
        dom.video.play().catch(() => {});
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        state.userPaused = true;
        dom.video.pause();
      });
      navigator.mediaSession.setActionHandler("previoustrack", () => {
        if (state.currentIndex > 0) playEpisode(state.currentIndex - 1);
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => {
        if (state.currentIndex < state.episodes.length - 1) playEpisode(state.currentIndex + 1);
      });
    } catch {
    }
  }

  function bindEvents() {
    const v = dom.video;

    dom.closeBtn.addEventListener("click", returnToOriginalPlayer);
    dom.btnBackHost.addEventListener("click", returnToOriginalPlayer);
    dom.btnFit.addEventListener("click", () => {
      fitPipWindow("width", true);
      showToast("Đã căn khít tỉ lệ video");
    });
    dom.topPipBtn.addEventListener("click", togglePip);
    dom.btnPip.addEventListener("click", togglePip);
    bindPipResizeGrip();
    dom.returnBtn.addEventListener("click", () => {
      if (state.pipWindow && !state.pipWindow.closed) state.pipWindow.close();
    });

    dom.btnPlay.addEventListener("click", togglePlayPause);
    v.addEventListener("click", togglePlayPause);

    dom.btnPrev.addEventListener("click", () => {
      if (state.currentIndex > 0) playEpisode(state.currentIndex - 1);
    });
    dom.btnNext.addEventListener("click", () => {
      if (state.currentIndex < state.episodes.length - 1) playEpisode(state.currentIndex + 1);
    });

    dom.btnEpList.addEventListener("click", () => {
      const opening = dom.pipDrawer.hidden;
      dom.pipDrawer.hidden = !opening;
      dom.btnEpList.classList.toggle("is-active", opening);
      if (opening) {
        state.currentRange = Math.floor(state.currentIndex / RANGE_SIZE);
        renderEpisodeLists();
        const activeBtn = dom.pipEpGrid.querySelector(".is-current");
        if (activeBtn) activeBtn.scrollIntoView({ block: "center" });
      }
    });
    dom.pipDrawerClose.addEventListener("click", () => {
      dom.pipDrawer.hidden = true;
      dom.btnEpList.classList.remove("is-active");
    });

    dom.selRate.addEventListener("change", () => {
      const rate = Number(dom.selRate.value) || 1.25;
      state.settings.playbackRate = rate;
      saveSettings();
      applyPlaybackPrefs();
      showToast(`Tốc độ: ${rate}x`);
    });

    dom.selLang.addEventListener("change", async () => {
      const code = dom.selLang.value;
      state.settings.language = code;
      await saveSettings();
      const resumeAt = v.currentTime || 0;
      const keepEp = state.episodes[state.currentIndex]?.episodeNumber || 1;
      await loadSeriesEpisodes(state.seriesId, code, { keepEpisodeNumber: keepEp, resumeTime: resumeAt });
      showToast(`Ngôn ngữ: ${getLanguageInfo(code).label}`);
    });

    dom.btnMute.addEventListener("click", () => {
      state.settings.muted = !state.settings.muted;
      if (!state.settings.muted && state.settings.volume === 0) state.settings.volume = 0.85;
      saveSettings();
      applyPlaybackPrefs();
    });

    dom.volume.addEventListener("input", () => {
      const vol = Number(dom.volume.value);
      state.settings.volume = vol;
      state.settings.muted = vol === 0;
      saveSettings();
      applyPlaybackPrefs();
    });

    dom.seek.addEventListener("input", () => {
      if (!Number.isFinite(v.duration) || v.duration <= 0) return;
      const pct = Number(dom.seek.value) / 100;
      v.currentTime = pct * v.duration;
      dom.timeCur.textContent = formatTime(v.currentTime);
    });

    dom.tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const target = tab.getAttribute("data-tab");
        state.sideTab = target;
        dom.tabs.forEach((t) => t.classList.toggle("is-active", t === tab));
        dom.paneEpisodes.hidden = target !== "episodes";
        dom.paneRecs.hidden = target !== "recs";
        if (target === "recs" && state.recommendations.length === 0) {
          loadRecommendations();
        }
      });
    });

    // Video lifecycle: giữ tốc độ, giữ âm lượng, tự chuyển tập ổn định
    const enforceRate = () => {
      const wanted = Number(state.settings.playbackRate) || 1.25;
      if (Math.abs(v.playbackRate - wanted) > 0.01) {
        state.lastRateWriteAt = Date.now();
        v.playbackRate = wanted;
      }
      if (v.muted !== Boolean(state.settings.muted)) {
        v.muted = Boolean(state.settings.muted);
      }
    };

    v.addEventListener("loadedmetadata", () => {
      enforceRate();
      dom.timeDur.textContent = formatTime(v.duration);
      if (state.pendingResumeTime > 0 && state.pendingResumeTime < v.duration - 2) {
        const jumpedTo = state.pendingResumeTime;
        v.currentTime = jumpedTo;
        if (state.notifyResume) {
          showToast(`Tiếp tục từ ${formatTime(jumpedTo)}`);
          state.notifyResume = false;
        }
      }
      state.pendingResumeTime = 0;
      setStatus("");
      if (state.isPipOpen && v.videoWidth > 0 && v.videoHeight > 0) {
        const nextRatio = v.videoWidth / v.videoHeight;
        if (Math.abs(nextRatio - state.lastPipRatio) > 0.03) {
          fitPipWindow("width");
        }
      }
    });

    v.addEventListener("canplay", () => {
      enforceRate();
      setStatus("");
      if (!state.userPaused && v.paused) {
        v.play().catch(() => {});
      }
      preloadNextEpisode();
    });

    v.addEventListener("play", () => {
      enforceRate();
      syncControlsUi();
    });

    v.addEventListener("playing", () => {
      enforceRate();
      setStatus("");
      syncControlsUi();
    });

    v.addEventListener("pause", () => {
      syncControlsUi();
      saveProgress(true);
    });

    v.addEventListener("waiting", () => {
      setStatus("Đang tải...", true);
    });

    v.addEventListener("ratechange", () => {
      if (Date.now() - state.lastRateWriteAt < 250) return;
      enforceRate();
    });

    v.addEventListener("timeupdate", () => {
      const dur = v.duration || 0;
      const cur = v.currentTime || 0;
      dom.timeCur.textContent = formatTime(cur);
      if (dur > 0) {
        dom.timeDur.textContent = formatTime(dur);
        dom.seek.value = String((cur / dur) * 100);
        // Luôn tự chuyển tập khi luồng kết thúc sớm hơn 0.25s nhưng chưa bắn sự kiện ended
        if (!state.autoAdvancing && dur > 5 && cur > 1 && dur - cur <= 0.25 && !v.paused) {
          handleAutoNext();
        }
      }
      saveProgress(false);
    });

    v.addEventListener("ended", () => {
      saveProgress(true, { overrideTime: 0, allowZero: true });
      handleAutoNext();
    });

    v.addEventListener("error", () => {
      tryFallbackUrlOrRefresh();
    });

    v.addEventListener("enterpictureinpicture", () => {
      state.isPipOpen = true;
      syncControlsUi();
    });

    v.addEventListener("leavepictureinpicture", () => {
      if (!state.pipWindow || state.pipWindow.closed) {
        state.isPipOpen = false;
        syncControlsUi();
      }
    });

    // Chốt an toàn khi thu nhỏ cửa sổ chính mà đang xem PiP
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && state.isPipOpen && !state.userPaused && dom?.video?.paused) {
        setTimeout(() => {
          if (state.isPipOpen && !state.userPaused && dom?.video?.paused) {
            dom.video.play().catch(() => {});
          }
        }, 120);
      }
    });

    // Phím tắt & lưu mốc thời gian khi đóng tab
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("beforeunload", () => {
      if (state.isOpen) saveProgress(true);
    });
    window.addEventListener("pagehide", () => {
      if (state.isOpen) saveProgress(true);
    });
  }

  function handleKeyDown(e) {
    if (!state.isOpen) return;
    const tag = (e.target?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "select" || tag === "textarea") return;

    if (e.code === "Space") {
      e.preventDefault();
      togglePlayPause();
    } else if (e.code === "ArrowRight") {
      if (e.shiftKey) {
        if (state.currentIndex < state.episodes.length - 1) playEpisode(state.currentIndex + 1);
      } else {
        dom.video.currentTime = Math.min(dom.video.duration || 0, dom.video.currentTime + 5);
      }
    } else if (e.code === "ArrowLeft") {
      if (e.shiftKey) {
        if (state.currentIndex > 0) playEpisode(state.currentIndex - 1);
      } else {
        dom.video.currentTime = Math.max(0, dom.video.currentTime - 5);
      }
    } else if (e.code === "KeyM") {
      dom.btnMute.click();
    } else if (e.code === "KeyE" && state.isPipOpen) {
      dom.btnEpList.click();
    } else if (e.code === "KeyP") {
      togglePip();
    } else if (e.code === "KeyR" && state.isPipOpen) {
      fitPipWindow("width", true);
      showToast("Đã căn khít tỉ lệ video");
    } else if (e.code === "Escape") {
      if (!dom.pipDrawer.hidden) {
        dom.pipDrawer.hidden = true;
        dom.btnEpList.classList.remove("is-active");
      }
    }
  }

  window.addEventListener("crb:open-pip", (e) => {
    if (dom) {
      e.preventDefault();
      togglePip();
    }
  });

  function togglePlayPause() {
    const v = dom.video;
    if (v.paused) {
      state.userPaused = false;
      v.play().catch(() => {});
    } else {
      state.userPaused = true;
      v.pause();
    }
  }

  function handleAutoNext() {
    if (state.autoAdvancing) return;
    if (state.currentIndex >= state.episodes.length - 1) {
      showToast("Đã hết tập cuối");
      return;
    }
    state.autoAdvancing = true;
    const nextIdx = state.currentIndex + 1;
    playEpisode(nextIdx, { resumeTime: 0, isAuto: true });
    setTimeout(() => {
      state.autoAdvancing = false;
    }, 800);
  }

  function preloadNextEpisode() {
    const nextEp = state.episodes[state.currentIndex + 1];
    const url = nextEp?.urls?.[0];
    if (!url || url === state.preloadedUrl) return;
    state.preloadedUrl = url;
    if (!state.preloadVideo) {
      state.preloadVideo = document.createElement("video");
      state.preloadVideo.muted = true;
      state.preloadVideo.preload = "metadata";
      state.preloadVideo.style.display = "none";
      dom.root.appendChild(state.preloadVideo);
    }
    state.preloadVideo.src = url;
  }

  async function tryFallbackUrlOrRefresh() {
    const v = dom.video;
    if (!state.episodes.length) return;
    const resumeAt = v.currentTime || 0;

    if (state.candidateIdx + 1 < state.candidateUrls.length) {
      state.candidateIdx += 1;
      state.pendingResumeTime = resumeAt;
      setStatus("Đang chuyển nguồn phát...", true);
      v.src = state.candidateUrls[state.candidateIdx];
      v.load();
      v.play().catch(() => {});
      return;
    }

    if (!state.didRefreshCurrent && state.seriesId) {
      state.didRefreshCurrent = true;
      setStatus("Đang làm mới liên kết tập...", true);
      const keepEp = state.episodes[state.currentIndex]?.episodeNumber || 1;
      state.episodeCache.delete(`${state.seriesId}:${state.settings.language}`);
      await loadSeriesEpisodes(state.seriesId, state.settings.language, { keepEpisodeNumber: keepEp, resumeTime: resumeAt, force: true });
      return;
    }

    setStatus("Không tải được tập này. Thử đổi ngôn ngữ hoặc tập khác.", false);
  }

  async function fetchEpisodesForLanguage(seriesId, langCode, force = false) {
    const cacheKey = `${seriesId}:${langCode}`;
    if (!force && state.episodeCache.has(cacheKey)) {
      return state.episodeCache.get(cacheKey);
    }

    const all = [];
    let cursor = 0;
    let hasMore = true;
    let guard = 0;

    while (hasMore && guard < 10) {
      guard += 1;
      const params = new URLSearchParams({
        dramaID: seriesId,
        cursor: String(cursor),
        count: "100",
        aid: "1988",
        region: "VN",
        storeRegion: "VN",
      });
      if (langCode) params.set("language", langCode);

      const res = await fetch(`/api/drama/episode/item_list/?${params.toString()}`, {
        credentials: "include",
      });
      if (!res.ok) throw new Error("Không tải được danh sách tập");
      const json = await res.json();
      if (json.statusCode !== 0 || !Array.isArray(json.itemList)) {
        break;
      }

      json.itemList.forEach((raw, idx) => {
        all.push(normalizeEpisode(raw, cursor + idx + 1));
      });

      hasMore = Boolean(json.hasMore);
      cursor = Number(json.cursor || all.length);
      if (json.itemList.length === 0) break;
    }

    const seen = new Set();
    const deduped = all
      .filter((ep) => {
        const k = ep.itemId || String(ep.episodeNumber);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .sort((a, b) => a.episodeNumber - b.episodeNumber);

    state.episodeCache.set(cacheKey, deduped);
    return deduped;
  }

  async function fetchSeriesDetail(seriesId, langCode) {
    const params = new URLSearchParams({
      dramaID: seriesId,
      aid: "1988",
      region: "VN",
    });
    if (langCode) params.set("language", langCode);
    const res = await fetch(`/api/drama/detail/?${params.toString()}`, { credentials: "include" });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.dramaInfo || null;
  }

  async function loadRecommendations() {
    if (!state.seriesId || !state.creatorId) {
      dom.recList.innerHTML = '<div style="grid-column:1/-1;color:#a5acc0;font-size:12px;">Chưa có phim gợi ý cho bộ này.</div>';
      return;
    }
    dom.recList.innerHTML = '<div style="grid-column:1/-1;color:#a5acc0;font-size:12px;">Đang tải phim gợi ý...</div>';
    try {
      const params = new URLSearchParams({
        dramaID: state.seriesId,
        authorUID: state.creatorId,
        aid: "1988",
        language: state.settings.language || "vi-VN",
        region: "VN",
        storeRegion: "VN",
      });
      const res = await fetch(`/api/drama/recommend/drama_list/?${params.toString()}`, { credentials: "include" });
      const json = await res.json();
      const list = Array.isArray(json?.dramaList) ? json.dramaList : [];
      state.recommendations = list;
      renderRecommendations();
    } catch {
      dom.recList.innerHTML = '<div style="grid-column:1/-1;color:#a5acc0;font-size:12px;">Không tải được phim gợi ý.</div>';
    }
  }

  function renderRecommendations() {
    if (!dom) return;
    if (!state.recommendations.length) {
      dom.recList.innerHTML = '<div style="grid-column:1/-1;color:#a5acc0;font-size:12px;">Chưa có phim gợi ý.</div>';
      return;
    }
    dom.recList.innerHTML = state.recommendations
      .slice(0, 24)
      .map((d) => {
        const cover = d.cover?.UrlList?.[0] || "";
        const count = d.numVideos || 0;
        return `
          <button type="button" class="rpm-rec-card" data-series-id="${escapeAttr(d.dramaID)}" data-creator-id="${escapeAttr(d.authorUID || "")}" data-title="${escapeAttr(d.dramaName || "")}" data-cover="${escapeAttr(cover)}" data-total="${escapeAttr(count)}">
            ${cover ? `<img class="rpm-rec-cover" src="${escapeAttr(cover)}" alt="" loading="lazy">` : `<div class="rpm-rec-cover"></div>`}
            <div class="rpm-rec-info">
              <div class="rpm-rec-name">${escapeHtml(d.dramaName || "Phim ngắn")}</div>
              <div class="rpm-rec-meta">${count} tập</div>
            </div>
          </button>
        `;
      })
      .join("");

    dom.recList.querySelectorAll(".rpm-rec-card").forEach((card) => {
      card.addEventListener("click", () => {
        const ctx = {
          seriesId: card.dataset.seriesId,
          seriesTitle: card.dataset.title,
          creatorId: card.dataset.creatorId,
          coverUrl: card.dataset.cover,
          totalEpisodes: Number(card.dataset.total || 0),
          episodeNumber: 1,
        };
        openSeries(ctx, { resumeTime: 0 });
      });
    });
  }

  function renderEpisodeLists() {
    if (!dom) return;
    const total = state.episodes.length;
    const numRanges = Math.max(1, Math.ceil(total / RANGE_SIZE));
    if (state.currentRange >= numRanges) state.currentRange = 0;

    const watchedSet = new Set(state.history[state.seriesId]?.watchedEps || []);
    const start = state.currentRange * RANGE_SIZE;
    const end = Math.min(total, start + RANGE_SIZE);

    const buildRanges = (container) => {
      if (numRanges <= 1) {
        container.innerHTML = "";
        return;
      }
      container.innerHTML = Array.from({ length: numRanges }, (_, idx) => {
        const from = state.episodes[idx * RANGE_SIZE]?.episodeNumber || idx * RANGE_SIZE + 1;
        const to = state.episodes[Math.min(total, (idx + 1) * RANGE_SIZE) - 1]?.episodeNumber || Math.min(total, (idx + 1) * RANGE_SIZE);
        return `<button type="button" class="rpm-range-chip${idx === state.currentRange ? " is-active" : ""}" data-range="${idx}">${from}-${to}</button>`;
      }).join("");
      container.querySelectorAll(".rpm-range-chip").forEach((chip) => {
        chip.addEventListener("click", () => {
          state.currentRange = Number(chip.dataset.range);
          renderEpisodeLists();
        });
      });
    };

    const buildGrid = (container, closeDrawerOnPick) => {
      container.innerHTML = state.episodes
        .slice(start, end)
        .map((ep, offset) => {
          const idx = start + offset;
          const cls = [
            "rpm-ep-btn",
            idx === state.currentIndex ? "is-current" : "",
            idx !== state.currentIndex && watchedSet.has(ep.episodeNumber) ? "is-watched" : "",
          ].filter(Boolean).join(" ");
          return `<button type="button" class="${cls}" data-idx="${idx}" title="${escapeAttr(ep.title)}">${ep.episodeNumber}</button>`;
        })
        .join("");

      container.querySelectorAll(".rpm-ep-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = Number(btn.dataset.idx);
          playEpisode(idx, { resumeTime: 0 });
          if (closeDrawerOnPick) {
            dom.pipDrawer.hidden = true;
            dom.btnEpList.classList.remove("is-active");
          }
        });
      });
    };

    buildRanges(dom.rangeRow);
    buildRanges(dom.pipRangeRow);
    buildGrid(dom.epGrid, false);
    buildGrid(dom.pipEpGrid, true);
    dom.pipDrawerTitle.textContent = `Chọn tập (${total} tập)`;
  }

  function updateHeader() {
    if (!dom) return;
    const ep = state.episodes[state.currentIndex];
    dom.seriesTitle.textContent = state.seriesTitle || "Phim ngắn";
    const total = state.totalEpisodes || state.episodes.length;
    const epLabel = ep ? `Tập ${ep.episodeNumber}/${total || "?"}` : `${total} tập`;
    dom.seriesSub.textContent = state.creatorHandle ? `${epLabel} · @${state.creatorHandle}` : epLabel;

    if (ep) {
      const hudEpLabel = total > 0 ? `Tập ${ep.episodeNumber}/${total}` : `Tập ${ep.episodeNumber}`;
      dom.hudEp.textContent = hudEpLabel;
      dom.hudTitle.textContent = state.seriesTitle || "";
      if (state.pipWindow && !state.pipWindow.closed) {
        state.pipWindow.document.title = `${hudEpLabel} · ${state.seriesTitle || "Rạp Phim Ngắn"}`;
      }
      const langInfo = getLanguageInfo(state.settings.language);
      if (state.settings.language && !ep.isLocalized) {
        dom.hudLang.textContent = "Bản gốc";
        dom.hudLang.classList.add("is-fallback");
      } else {
        dom.hudLang.textContent = langInfo.short;
        dom.hudLang.classList.remove("is-fallback");
      }
    }
  }

  function playEpisode(idx, opts = {}) {
    if (idx < 0 || idx >= state.episodes.length) return;
    state.currentIndex = idx;
    state.currentRange = Math.floor(idx / RANGE_SIZE);
    const ep = state.episodes[idx];

    state.autoAdvancing = Boolean(opts.isAuto);
    state.candidateUrls = ep.urls.length ? [...ep.urls] : [];
    state.candidateIdx = 0;
    state.didRefreshCurrent = false;
    const epSavedTime = Number(state.history[state.seriesId]?.epTimes?.[ep.episodeNumber] || 0);
    const desiredResume = opts.resumeTime !== undefined
      ? Number(opts.resumeTime || 0)
      : (!opts.isAuto && epSavedTime >= 3 ? epSavedTime : 0);
    state.pendingResumeTime = desiredResume >= 3 ? desiredResume : 0;
    state.notifyResume = Boolean(opts.fromResume || state.pendingResumeTime >= 3);
    state.userPaused = false;

    updateHeader();
    renderEpisodeLists();
    updateMediaSession();
    syncControlsUi();

    if (!state.candidateUrls.length) {
      setStatus("Tập này chưa có nguồn phát.", false);
      return;
    }

    setStatus(`Đang tải Tập ${ep.episodeNumber}...`, true);
    const v = dom.video;
    v.src = state.candidateUrls[0];
    applyPlaybackPrefs();
    v.load();
    v.play().catch(() => {});

    if (opts.isAuto) {
      showToast(`Chuyển sang Tập ${ep.episodeNumber}`);
    }
    if (state.pendingResumeTime === 0) {
      saveProgress(true, { overrideTime: opts.isAuto ? 0 : undefined });
    }
  }

  async function loadSeriesEpisodes(seriesId, langCode, opts = {}) {
    setStatus("Đang tải danh sách tập...", true);
    try {
      const episodes = await fetchEpisodesForLanguage(seriesId, langCode, Boolean(opts.force));
      if (!episodes.length) {
        setStatus("Không tìm thấy tập phát nào.", false);
        return;
      }
      state.episodes = episodes;
      state.totalEpisodes = Math.max(state.totalEpisodes || 0, episodes.length);

      let targetIdx = 0;
      if (opts.keepEpisodeNumber) {
        const found = episodes.findIndex((e) => e.episodeNumber === Number(opts.keepEpisodeNumber));
        if (found >= 0) targetIdx = found;
      } else if (opts.keepItemId) {
        const found = episodes.findIndex((e) => e.itemId === String(opts.keepItemId));
        if (found >= 0) targetIdx = found;
      }

      playEpisode(targetIdx, { resumeTime: opts.resumeTime || 0 });
    } catch {
      setStatus("Không thể tải tập phim lúc này. Vui lòng thử lại.", false);
    }
  }

  async function openSeries(ctx, opts = {}) {
    ensureDom();
    // Nạp lại lịch sử mới nhất để đồng bộ giữa các tab
    const fresh = await storageGet([STORAGE_HISTORY]);
    if (fresh[STORAGE_HISTORY] && typeof fresh[STORAGE_HISTORY] === "object") {
      state.history = fresh[STORAGE_HISTORY];
    }

    state.isOpen = true;
    dom.overlay.hidden = false;
    hideResumeBanner();
    setHostLocked(true);

    const sameSeries = state.seriesId === ctx.seriesId;
    state.seriesId = ctx.seriesId;
    state.seriesTitle = ctx.seriesTitle || state.seriesTitle || "Phim ngắn";
    state.creatorId = ctx.creatorId || (sameSeries ? state.creatorId : "");
    state.creatorHandle = ctx.creatorHandle || (sameSeries ? state.creatorHandle : "");
    state.coverUrl = ctx.coverUrl || (sameSeries ? state.coverUrl : "");
    state.totalEpisodes = Number(ctx.totalEpisodes || (sameSeries ? state.totalEpisodes : 0));
    if (!sameSeries) state.recommendations = [];

    const saved = state.history[ctx.seriesId];
    const startEp = opts.episodeNumber ?? ctx.episodeNumber ?? saved?.episodeNumber ?? 1;
    const savedTimeForStart = Number(
      saved?.epTimes?.[startEp] ?? (saved && saved.episodeNumber === Number(startEp) ? saved.currentTime : 0)
    );
    const resumeTime = opts.resumeTime !== undefined ? Number(opts.resumeTime) : savedTimeForStart;

    updateHeader();
    syncControlsUi();

    if (!state.creatorId || !state.seriesTitle || state.seriesTitle === "Phim ngắn") {
      fetchSeriesDetail(ctx.seriesId, state.settings.language).then((detail) => {
        if (!detail || state.seriesId !== ctx.seriesId) return;
        state.seriesTitle = detail.dramaName || state.seriesTitle;
        state.creatorId = detail.authorUID || state.creatorId;
        state.totalEpisodes = Number(detail.numVideos || state.totalEpisodes);
        state.coverUrl = detail.cover?.UrlList?.[0] || state.coverUrl;
        updateHeader();
      }).catch(() => {});
    }

    await loadSeriesEpisodes(ctx.seriesId, state.settings.language, {
      keepEpisodeNumber: startEp,
      resumeTime,
    });

    // Nếu mở từ một tập khác với tập đang xem dở -> hiện thanh Xem tiếp gọn gàng
    if (
      opts.episodeNumber === undefined &&
      saved &&
      Number(saved.episodeNumber) > 0 &&
      Number(saved.episodeNumber) !== Number(startEp)
    ) {
      showResumeBanner(saved);
    }
  }

  function closeOverlay(restoreHost = false) {
    if (!dom) return;
    const ep = state.episodes[state.currentIndex];
    const restorePayload = restoreHost && ep ? {
      itemId: ep.itemId,
      currentTime: Number(dom.video.currentTime || 0),
      playbackRate: Number(state.settings.playbackRate || 1),
      muted: Boolean(state.settings.muted),
    } : null;

    state.userPaused = true;
    saveProgress(true);
    dom.video.pause();
    if (state.pipWindow && !state.pipWindow.closed) {
      state.pipWindow.close();
    }
    if (document.pictureInPictureElement === dom.video) {
      document.exitPictureInPicture().catch(() => {});
    }
    dom.overlay.hidden = true;
    state.isOpen = false;
    window.postMessage({ type: "rpm:pause-host", active: false, restore: restorePayload }, "*");
  }

  function returnToOriginalPlayer() {
    closeOverlay(true);
  }

  function getCurrentVideoRatio() {
    const v = dom?.video;
    if (v && v.videoWidth > 0 && v.videoHeight > 0) {
      return v.videoWidth / v.videoHeight;
    }
    const ep = state.episodes[state.currentIndex];
    if (ep && ep.width > 0 && ep.height > 0) {
      return ep.width / ep.height;
    }
    return 16 / 9;
  }

  function getPipChromeHeight() {
    if (!dom?.hud || !dom?.controls) return 96;
    const h = Math.ceil(dom.hud.getBoundingClientRect().height + dom.controls.getBoundingClientRect().height);
    return h > 40 ? h : 96;
  }

  function resizePipToWidth(desiredInnerW, force = false) {
    const pipWin = state.pipWindow;
    if (!pipWin || pipWin.closed) return null;
    if (!force && dom.pipDrawer && !dom.pipDrawer.hidden) return null;

    const ratio = getCurrentVideoRatio();
    if (!Number.isFinite(ratio) || ratio <= 0.1) return null;

    const chromeH = getPipChromeHeight();
    const frameW = Math.max(0, pipWin.outerWidth - pipWin.innerWidth);
    const frameH = Math.max(0, pipWin.outerHeight - pipWin.innerHeight);

    const maxInnerW = Math.max(320, (screen.availWidth || 1920) - 24 - frameW);
    const maxInnerH = Math.max(240, (screen.availHeight || 1080) - 24 - frameH);
    const minInnerW = 320;
    const minVideoH = 140;

    let targetW = Math.max(minInnerW, Math.min(maxInnerW, Math.round(desiredInnerW)));
    let targetH = Math.round(targetW / ratio) + chromeH;

    if (targetH > maxInnerH) {
      targetH = maxInnerH;
      const clampedVideoH = Math.max(minVideoH, targetH - chromeH);
      targetW = Math.round(clampedVideoH * ratio);
    }
    if (targetH - chromeH < minVideoH) {
      targetH = minVideoH + chromeH;
      targetW = Math.round(minVideoH * ratio);
    }

    const outerW = Math.round(targetW + frameW);
    const outerH = Math.round(targetH + frameH);

    state.lastPipRatio = ratio;
    state.lastPipW = targetW;
    state.lastPipH = targetH;
    state.ignorePipResizeUntil = Date.now() + 250;

    try {
      pipWin.resizeTo(outerW, outerH);
    } catch {
    }
    return { targetW, targetH, outerW, outerH };
  }

  function fitPipWindow(driver = "auto", force = false) {
    const pipWin = state.pipWindow;
    if (!pipWin || pipWin.closed) return null;
    if (!force && dom.pipDrawer && !dom.pipDrawer.hidden) return null;

    const ratio = getCurrentVideoRatio();
    const chromeH = getPipChromeHeight();
    const curW = pipWin.innerWidth;
    const curH = pipWin.innerHeight;

    let useDriver = driver;
    if (useDriver === "auto") {
      const dw = Math.abs(curW - state.lastPipW);
      const dh = Math.abs(curH - state.lastPipH);
      if (!force && dw < 4 && dh < 4) return null;
      useDriver = dw >= dh ? "width" : "height";
    }

    const desiredW = useDriver === "height"
      ? Math.round(Math.max(140, curH - chromeH) * ratio)
      : curW;

    return resizePipToWidth(desiredW, force);
  }

  function bindPipResizeGrip() {
    const grip = dom?.pipGrip;
    if (!grip) return;
    let dragging = false;
    let startScreenX = 0;
    let startScreenY = 0;
    let startW = 0;
    let startRatio = 16 / 9;
    let activeWin = null;
    let rafId = 0;
    let pendingW = 0;

    const onMove = (e) => {
      if (!dragging || !activeWin || activeWin.closed) return;
      const dx = e.screenX - startScreenX;
      const dy = e.screenY - startScreenY;
      // Quy đổi độ dịch ngang/dọc theo cùng tỉ lệ video để kéo góc nào cũng mượt
      const projectedDx = Math.abs(dx) >= Math.abs(dy * startRatio) ? dx : dy * startRatio;
      pendingW = startW + projectedDx;
      if (!rafId) {
        rafId = activeWin.requestAnimationFrame(() => {
          rafId = 0;
          resizePipToWidth(pendingW, true);
        });
      }
    };

    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      if (activeWin) {
        activeWin.removeEventListener("pointermove", onMove);
        activeWin.removeEventListener("pointerup", onUp);
        activeWin.removeEventListener("pointercancel", onUp);
      }
      resizePipToWidth(pendingW || startW, true);
      activeWin = null;
    };

    grip.addEventListener("pointerdown", (e) => {
      const pipWin = state.pipWindow;
      if (!pipWin || pipWin.closed) return;
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      activeWin = pipWin;
      startScreenX = e.screenX;
      startScreenY = e.screenY;
      startW = pipWin.innerWidth;
      startRatio = getCurrentVideoRatio();
      pendingW = startW;
      try {
        grip.setPointerCapture(e.pointerId);
      } catch {
      }
      pipWin.addEventListener("pointermove", onMove);
      pipWin.addEventListener("pointerup", onUp);
      pipWin.addEventListener("pointercancel", onUp);
    });
  }

  function returnShellFromPip() {
    if (!dom) return;
    clearTimeout(state.pipResizeTimer);
    dom.pipDrawer.hidden = true;
    dom.btnEpList.classList.remove("is-active");
    dom.pipPlaceholder.classList.remove("is-active");
    dom.stageCol.appendChild(dom.shell);
    state.pipWindow = null;
    state.isPipOpen = false;
    state.lastPipW = 0;
    state.lastPipH = 0;
    state.lastPipRatio = 0;
    syncControlsUi();
    applyPlaybackPrefs();
    if (!state.userPaused && dom.video.paused) {
      dom.video.play().catch(() => {});
    }
  }

  async function togglePip() {
    if (!dom) return;

    if (state.pipWindow && !state.pipWindow.closed) {
      state.pipWindow.close();
      return;
    }

    if (document.pictureInPictureElement === dom.video) {
      await document.exitPictureInPicture().catch(() => {});
      return;
    }

    // Ưu tiên Document Picture-in-Picture để đổi tập, chọn tập, giữ tốc độ ngay trên PiP
    if ("documentPictureInPicture" in window) {
      try {
        const ratio = getCurrentVideoRatio();
        const isPortrait = ratio < 1;
        const initW = isPortrait ? 390 : 640;
        const estChromeH = isPortrait ? 104 : 96;
        const initH = Math.round(initW / ratio) + estChromeH;
        const pipWin = await window.documentPictureInPicture.requestWindow({
          width: initW,
          height: Math.min(initH, Math.max(320, (screen.availHeight || 900) - 80)),
          preferInitialWindowPlacement: false,
        });

        state.pipWindow = pipWin;
        const curEp = state.episodes[state.currentIndex];
        const curTotal = state.totalEpisodes || state.episodes.length;
        const curEpLabel = curEp
          ? (curTotal > 0 ? `Tập ${curEp.episodeNumber}/${curTotal}` : `Tập ${curEp.episodeNumber}`)
          : "";
        pipWin.document.title = curEpLabel
          ? `${curEpLabel} · ${state.seriesTitle || "Rạp Phim Ngắn"}`
          : (state.seriesTitle || "Rạp Phim Ngắn");

        // Gắn logo icon dạng data URL để taskbar Windows hiển thị rõ thay vì quả địa cầu mặc định
        try {
          const iconBlob = await fetch(chrome.runtime.getURL("icons/icon128.png")).then((r) => r.blob());
          const iconDataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(iconBlob);
          });
          if (iconDataUrl) {
            pipWin.document.head.querySelectorAll('link[rel*="icon"]').forEach((n) => n.remove());
            for (const rel of ["icon", "shortcut icon"]) {
              const link = pipWin.document.createElement("link");
              link.rel = rel;
              link.type = "image/png";
              link.sizes = "128x128";
              link.href = iconDataUrl;
              pipWin.document.head.appendChild(link);
            }
          }
        } catch {
        }

        const styleText = await fetch(chrome.runtime.getURL("player.css")).then((r) => r.text());
        const styleEl = pipWin.document.createElement("style");
        styleEl.textContent = styleText;
        pipWin.document.head.appendChild(styleEl);

        pipWin.document.body.className = "rpm-pip-body";
        pipWin.document.body.appendChild(dom.shell);
        dom.pipPlaceholder.classList.add("is-active");
        state.isPipOpen = true;
        state.lastPipRatio = ratio;
        state.lastPipW = pipWin.innerWidth;
        state.lastPipH = pipWin.innerHeight;
        syncControlsUi();
        applyPlaybackPrefs();

        requestAnimationFrame(() => {
          fitPipWindow("width", true);
        });

        pipWin.addEventListener("keydown", handleKeyDown);
        pipWin.addEventListener("pagehide", () => {
          saveProgress(true);
          returnShellFromPip();
        });
        if (!state.userPaused && dom.video.paused) {
          dom.video.play().catch(() => {});
        }
        return;
      } catch {
        // Nếu Document PiP không khả dụng thì chuyển sang PiP tiêu chuẩn
      }
    }

    try {
      await dom.video.requestPictureInPicture();
      showToast("Đang dùng chế độ PiP cơ bản");
    } catch {
      showToast("Không mở được cửa sổ Picture-in-Picture");
    }
  }

  function updateLauncher(info) {
    ensureDom();
    state.pageContext = info || null;
    if (!info || !info.seriesId) {
      dom.launcher.hidden = true;
      mountInlineButton(null);
      return;
    }

    const mountedInline = mountInlineButton(info);
    if (mountedInline) {
      // Đã nhúng gọn trong thanh điều khiển gốc của TikTok -> ẩn nút nổi góc dưới
      dom.launcher.hidden = true;
    } else {
      dom.launcherBadge.textContent = info.totalEpisodes ? `${info.totalEpisodes} tập` : `Tập ${info.episodeNumber}`;
      dom.launcher.hidden = false;
    }

    // Đóng màn hình Rạp Phim không tự đặt lại khi đang thoát về TikTok gốc
    const autoKey = `${info.seriesId}:${info.itemId}`;
    if (state.settings.autoOpen && !state.isOpen && state.autoOpenedKey !== autoKey) {
      state.autoOpenedKey = autoKey;
      openSeries(info);
    }
  }

  // Theo dõi DOM TikTok khi chuyển tập / re-render để giữ nút nhúng đúng vị trí
  let reMountTimer = null;
  const domObserver = new MutationObserver(() => {
    if (!state.pageContext?.seriesId || reMountTimer) return;
    reMountTimer = setTimeout(() => {
      reMountTimer = null;
      if (state.pageContext?.seriesId) {
        const mounted = mountInlineButton(state.pageContext);
        if (dom?.launcher) dom.launcher.hidden = mounted;
      }
    }, 300);
  });
  if (document.body) {
    domObserver.observe(document.body, { childList: true, subtree: true });
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || !event.data) return;
    if (event.data.type === "rpm:series-context") {
      updateLauncher(event.data.payload);
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== "object") return;
    if (msg.type === "rpm:open-series" && msg.payload?.seriesId) {
      openSeries(msg.payload, {
        episodeNumber: msg.payload.episodeNumber || 1,
        resumeTime: msg.payload.currentTime || 0,
      });
      sendResponse({ ok: true });
    } else if (msg.type === "rpm:settings-updated") {
      state.settings = { ...DEFAULT_SETTINGS, ...(msg.settings || {}), autoNext: true };
      if (dom && state.isOpen) {
        applyPlaybackPrefs();
      }
      sendResponse({ ok: true });
    }
  });

  loadSettingsAndHistory().then(() => {
    ensureDom();
    const resumeMatch = location.hash.match(/#rpm_resume=(\d+)/);
    if (resumeMatch) {
      const targetSeriesId = resumeMatch[1];
      const saved = state.history[targetSeriesId];
      try {
        history.replaceState(null, "", location.pathname + location.search);
      } catch {
      }
      if (saved) {
        openSeries(saved, {
          episodeNumber: saved.episodeNumber || 1,
          resumeTime: saved.currentTime || 0,
        });
      }
    }
    window.postMessage({ type: "rpm:request-context" }, "*");
  });
})();
