const STORAGE_SETTINGS = "rpm_settings";
const STORAGE_HISTORY = "rpm_history";

function detectDefaultUiLang() {
  return String(navigator.language || "").toLowerCase().startsWith("vi") ? "vi" : "en";
}

const DEFAULT_SETTINGS = {
  uiLang: detectDefaultUiLang(),
  language: detectDefaultUiLang() === "vi" ? "vi-VN" : "en",
  playbackRate: 1.25,
  volume: 0.85,
  muted: false,
  autoNext: true,
  autoOpen: false,
};

const I18N = {
  vi: {
    tagline: "Phim ngắn cho TikTok",
    settings: "Cài đặt mặc định",
    dubLang: "Ngôn ngữ lồng tiếng",
    original: "Bản gốc",
    speed: "Tốc độ phát",
    autoOpen: "Tự mở trình phát khi gặp phim",
    recent: "Xem gần đây",
    clear: "Xóa",
    empty: "Chưa có phim nào.\nMở phim ngắn trên TikTok rồi bấm nút Rạp phim.",
    openSite: "Mở TikTok",
    epLabel: "Tập",
    justNow: "Vừa xem",
    minsAgo: (n) => `${n} phút trước`,
    hoursAgo: (n) => `${n} giờ trước`,
    yesterday: "Hôm qua",
    daysAgo: (n) => `${n} ngày trước`,
    resumeTitle: "Xem tiếp từ mốc đã lưu",
    removeTitle: "Xóa khỏi lịch sử",
    saved: "Đã lưu cài đặt",
    cleared: "Đã xóa lịch sử",
    removed: "Đã xóa khỏi lịch sử",
    defaultSeries: "Phim ngắn",
  },
  en: {
    tagline: "Short Drama for TikTok",
    settings: "Default settings",
    dubLang: "Dubbing language",
    original: "Original",
    speed: "Playback speed",
    autoOpen: "Auto-open on short dramas",
    recent: "Recently watched",
    clear: "Clear",
    empty: "No dramas yet.\nOpen a short drama on TikTok and click the player button.",
    openSite: "Open TikTok",
    epLabel: "Ep",
    justNow: "Just now",
    minsAgo: (n) => `${n}m ago`,
    hoursAgo: (n) => `${n}h ago`,
    yesterday: "Yesterday",
    daysAgo: (n) => `${n}d ago`,
    resumeTitle: "Resume from saved position",
    removeTitle: "Remove from history",
    saved: "Settings saved",
    cleared: "History cleared",
    removed: "Removed from history",
    defaultSeries: "Short drama",
  },
};

const optLang = document.getElementById("opt-lang");
const optRate = document.getElementById("opt-rate");
const optAutoOpen = document.getElementById("opt-autoopen");
const historyList = document.getElementById("history-list");
const clearBtn = document.getElementById("btn-clear-history");
const openBtn = document.getElementById("btn-open-tiktok");
const statusEl = document.getElementById("status");
const verEl = document.getElementById("lbl-ver");
const uiLangBtns = [...document.querySelectorAll(".lang-btn")];

let currentSettings = { ...DEFAULT_SETTINGS };
let currentHistory = {};
let statusTimer = null;

function t() {
  return I18N[currentSettings.uiLang === "en" ? "en" : "vi"];
}

function setStatus(text) {
  statusEl.textContent = text;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    statusEl.textContent = "";
  }, 1800);
}

function escapeHtml(s) {
  return String(s || "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
}

function formatTime(sec) {
  const n = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(n / 60);
  const s = n % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function formatRelativeTime(ts) {
  const d = t();
  const diff = Math.max(0, Math.floor((Date.now() - Number(ts || 0)) / 1000));
  if (diff < 60) return d.justNow;
  if (diff < 3600) return d.minsAgo(Math.floor(diff / 60));
  if (diff < 86400) return d.hoursAgo(Math.floor(diff / 3600));
  const days = Math.floor(diff / 86400);
  return days === 1 ? d.yesterday : d.daysAgo(days);
}

function applyUiLanguage() {
  const d = t();
  document.documentElement.lang = currentSettings.uiLang === "en" ? "en" : "vi";
  document.getElementById("lbl-tagline").textContent = d.tagline;
  document.getElementById("lbl-settings").textContent = d.settings;
  document.getElementById("lbl-dub-lang").textContent = d.dubLang;
  document.getElementById("opt-original").textContent = d.original;
  document.getElementById("lbl-speed").textContent = d.speed;
  document.getElementById("lbl-autoopen").textContent = d.autoOpen;
  document.getElementById("lbl-recent").textContent = d.recent;
  document.getElementById("lbl-clear").textContent = d.clear;
  document.getElementById("lbl-open-site").textContent = d.openSite;
  uiLangBtns.forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.uiLang === (currentSettings.uiLang === "en" ? "en" : "vi"));
  });
  renderHistory(currentHistory);
}

function broadcastSettings() {
  chrome.tabs.query({ url: "https://www.tiktok.com/*" }, (tabs) => {
    for (const tab of tabs || []) {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, { type: "rpm:settings-updated", settings: currentSettings }).catch(() => {});
      }
    }
  });
}

function saveSettings() {
  currentSettings = {
    ...currentSettings,
    language: optLang.value,
    playbackRate: Number(optRate.value) || 1.25,
    autoNext: true,
    autoOpen: optAutoOpen.checked,
  };
  chrome.storage.local.set({ [STORAGE_SETTINGS]: currentSettings }, () => {
    broadcastSettings();
    setStatus(t().saved);
  });
}

function renderHistory(historyObj) {
  currentHistory = historyObj || {};
  const d = t();
  const items = Object.values(currentHistory).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  clearBtn.disabled = items.length === 0;

  if (!items.length) {
    historyList.innerHTML = `
      <div class="h-empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 4v16M17 4v16M2 9h5M2 15h5M17 9h5M17 15h5"/></svg>
        <span>${escapeHtml(d.empty).replace(/\n/g, "<br>")}</span>
      </div>
    `;
    return;
  }

  historyList.innerHTML = items
    .map((item) => {
      const cover = item.coverUrl ? `<img class="h-cover" src="${escapeHtml(item.coverUrl)}" alt="">` : '<div class="h-cover"></div>';
      const total = item.totalEpisodes ? `/${item.totalEpisodes}` : "";
      const timeText = item.currentTime >= 3 ? ` · ${formatTime(item.currentTime)}` : "";
      const ago = item.updatedAt ? ` · ${formatRelativeTime(item.updatedAt)}` : "";
      const pct = item.duration > 0 ? Math.min(100, Math.round((Number(item.currentTime || 0) / item.duration) * 100)) : 0;
      const bar = pct > 0 ? `<div class="h-bar"><span style="width:${pct}%"></span></div>` : "";
      return `
        <div class="h-row">
          <button type="button" class="h-item" data-id="${escapeHtml(item.seriesId)}" title="${escapeHtml(d.resumeTitle)}">
            ${cover}
            <div class="h-info">
              <div class="h-title">${escapeHtml(item.seriesTitle || d.defaultSeries)}</div>
              <div class="h-meta">${d.epLabel} ${Number(item.episodeNumber || 1)}${total}${timeText}${ago}</div>
              ${bar}
            </div>
          </button>
          <button type="button" class="h-del" data-del-id="${escapeHtml(item.seriesId)}" title="${escapeHtml(d.removeTitle)}" aria-label="${escapeHtml(d.removeTitle)}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
      `;
    })
    .join("");

  historyList.querySelectorAll(".h-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const entry = currentHistory[btn.dataset.id];
      if (!entry) return;
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const active = tabs?.[0];
        const baseUrl = entry.creatorHandle && entry.itemId
          ? `https://www.tiktok.com/@${entry.creatorHandle}/video/${entry.itemId}`
          : "https://www.tiktok.com/";
        const fallbackUrl = `${baseUrl}#rpm_resume=${encodeURIComponent(entry.seriesId)}`;
        if (active?.id && String(active.url || "").startsWith("https://www.tiktok.com/")) {
          chrome.tabs.sendMessage(active.id, { type: "rpm:open-series", payload: entry }, () => {
            if (chrome.runtime.lastError) {
              chrome.tabs.create({ url: fallbackUrl });
            }
            window.close();
          });
        } else {
          chrome.tabs.create({ url: fallbackUrl });
          window.close();
        }
      });
    });
  });

  historyList.querySelectorAll(".h-del").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = btn.dataset.delId;
      const next = { ...currentHistory };
      delete next[id];
      chrome.storage.local.set({ [STORAGE_HISTORY]: next }, () => {
        renderHistory(next);
        setStatus(t().removed);
      });
    });
  });
}

try {
  const manifest = chrome.runtime.getManifest();
  if (manifest?.version) verEl.textContent = `v${manifest.version}`;
} catch {
}

chrome.storage.local.get([STORAGE_SETTINGS, STORAGE_HISTORY], (res) => {
  currentSettings = { ...DEFAULT_SETTINGS, ...(res[STORAGE_SETTINGS] || {}) };
  if (currentSettings.uiLang !== "en" && currentSettings.uiLang !== "vi") {
    currentSettings.uiLang = detectDefaultUiLang();
  }
  optLang.value = currentSettings.language;
  optRate.value = String(currentSettings.playbackRate);
  optAutoOpen.checked = Boolean(currentSettings.autoOpen);
  currentHistory = res[STORAGE_HISTORY] || {};
  applyUiLanguage();
});

uiLangBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const lang = btn.dataset.uiLang === "en" ? "en" : "vi";
    if (currentSettings.uiLang === lang) return;
    currentSettings.uiLang = lang;
    applyUiLanguage();
    saveSettings();
  });
});

optLang.addEventListener("change", saveSettings);
optRate.addEventListener("change", saveSettings);
optAutoOpen.addEventListener("change", saveSettings);

clearBtn.addEventListener("click", () => {
  chrome.storage.local.set({ [STORAGE_HISTORY]: {} }, () => {
    renderHistory({});
    setStatus(t().cleared);
  });
});

openBtn.addEventListener("click", () => {
  chrome.tabs.create({ url: "https://www.tiktok.com/" });
  window.close();
});
