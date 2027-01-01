(() => {
  if (window.__rpmBridgeReady) return;
  window.__rpmBridgeReady = true;

  const MSG_TYPE = "rpm:series-context";
  const CMD_TYPE = "rpm:pause-host";
  let lastKey = "";
  let hostLockActive = false;

  function getUrlItemId() {
    const m = location.pathname.match(/\/video\/(\d+)/);
    return m ? m[1] : "";
  }

  function extractFromRehydration(urlItemId) {
    try {
      const el = document.getElementById("__UNIVERSAL_DATA_FOR_REHYDRATION__");
      if (!el || !el.textContent) return null;
      const data = JSON.parse(el.textContent);
      const item = data?.__DEFAULT_SCOPE__?.["webapp.video-detail"]?.itemInfo?.itemStruct;
      if (!item || !item.dramaInfo?.dramaID) return null;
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

  function findItemInFiber(el) {
    if (!el) return null;
    const fk = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
    if (!fk) return null;
    let node = el[fk];
    for (let i = 0; i < 45 && node; i += 1) {
      const mp = node.memoizedProps;
      if (mp && typeof mp === "object") {
        const candidate = mp.item || mp.videoData;
        if (candidate && typeof candidate === "object" && candidate.id && candidate.dramaInfo?.dramaID) {
          return candidate;
        }
      }
      node = node.return;
    }
    return null;
  }

  function extractFromActiveDom(urlItemId) {
    const wrappers = [...document.querySelectorAll('[id^="xgwrapper-"]')];
    let bestItem = null;

    if (urlItemId) {
      const exact = wrappers.find((w) => w.id.endsWith("-" + urlItemId));
      if (exact) bestItem = findItemInFiber(exact);
    }

    if (!bestItem) {
      for (const w of wrappers) {
        const v = w.querySelector("video");
        if (v && !v.paused) {
          bestItem = findItemInFiber(w);
          if (bestItem) break;
        }
      }
    }

    if (!bestItem && wrappers.length) {
      for (const w of wrappers) {
        const rect = w.getBoundingClientRect();
        if (rect.width > 100 && rect.height > 100 && rect.bottom > 100 && rect.top < window.innerHeight - 100) {
          bestItem = findItemInFiber(w);
          if (bestItem) break;
        }
      }
    }

    if (!bestItem || !bestItem.dramaInfo?.dramaID) return null;
    return {
      itemId: String(bestItem.id || ""),
      seriesId: String(bestItem.dramaInfo.dramaID || ""),
      seriesTitle: String(bestItem.dramaInfo.dramaName || ""),
      episodeNumber: Number(bestItem.dramaInfo.DramaVideoData?.EpisodeNumber || 1),
      totalEpisodes: Number(bestItem.dramaInfo.numVideos || 0),
      creatorId: String(bestItem.dramaInfo.authorUID || bestItem.author?.id || ""),
      creatorHandle: String(bestItem.author?.uniqueId || ""),
      coverUrl: String(bestItem.dramaInfo.cover?.UrlList?.[0] || bestItem.video?.cover || ""),
    };
  }

  function emitContext(force = false) {
    const urlItemId = getUrlItemId();
    const info = extractFromActiveDom(urlItemId) || extractFromRehydration(urlItemId);
    const key = info ? `${info.seriesId}:${info.itemId}:${info.episodeNumber}` : `none:${location.pathname}`;
    if (!force && key === lastKey) return;
    lastKey = key;
    window.postMessage({ type: MSG_TYPE, payload: info, href: location.href }, "*");
  }

  function pauseHostVideos() {
    document.querySelectorAll("video").forEach((v) => {
      if (v.closest("#rpm-theater-root")) return;
      try {
        v.muted = true;
        if (!v.paused) v.pause();
      } catch {
      }
    });
  }

  function restoreHostVideo(payload) {
    hostLockActive = false;
    const targetId = payload?.itemId ? String(payload.itemId) : "";
    const targetTime = Number(payload?.currentTime || 0);
    const targetRate = Number(payload?.playbackRate || 0);
    const wrappers = [...document.querySelectorAll('[id^="xgwrapper-"]')];
    let targetVideo = null;
    if (targetId) {
      const exact = wrappers.find((w) => w.id.endsWith("-" + targetId));
      targetVideo = exact?.querySelector("video") || null;
    }
    if (!targetVideo) {
      targetVideo = document.querySelector('[data-e2e="feed-video"] video') || document.querySelector("video");
    }
    if (targetVideo && !targetVideo.closest("#rpm-theater-root")) {
      try {
        if (targetTime > 1 && Number.isFinite(targetVideo.duration) && targetTime < targetVideo.duration - 1) {
          targetVideo.currentTime = targetTime;
        }
        if (targetRate > 0) targetVideo.playbackRate = targetRate;
        targetVideo.muted = Boolean(payload?.muted);
        targetVideo.play().catch(() => {});
      } catch {
      }
    }
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || !event.data) return;
    if (event.data.type === CMD_TYPE) {
      hostLockActive = Boolean(event.data.active);
      if (hostLockActive) {
        pauseHostVideos();
      } else if (event.data.restore) {
        restoreHostVideo(event.data.restore);
      }
    } else if (event.data.type === "rpm:request-context") {
      emitContext(true);
    }
  });

  document.addEventListener(
    "play",
    (e) => {
      if (!hostLockActive) return;
      const target = e.target;
      if (target instanceof HTMLVideoElement && !target.closest("#rpm-theater-root")) {
        try {
          target.muted = true;
          target.pause();
        } catch {
        }
      }
    },
    true
  );

  for (const method of ["pushState", "replaceState"]) {
    const orig = history[method];
    history[method] = function (...args) {
      const ret = orig.apply(this, args);
      setTimeout(() => emitContext(false), 180);
      setTimeout(() => emitContext(false), 900);
      return ret;
    };
  }

  window.addEventListener("popstate", () => {
    setTimeout(() => emitContext(false), 180);
  });

  setInterval(() => {
    emitContext(false);
    if (hostLockActive) pauseHostVideos();
  }, 1500);

  setTimeout(() => emitContext(true), 500);
})();
