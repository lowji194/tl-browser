(() => {
  if (window.__tlTiktokKeepPlayReady) return;
  window.__tlTiktokKeepPlayReady = true;

  // Keep page visibility appearing active to TikTok's web player so switching
  // tabs or unfocusing the window does not pause videos.
  const defineGetter = (obj, prop, getter) => {
    try {
      Object.defineProperty(obj, prop, {
        configurable: true,
        enumerable: true,
        get: getter,
      });
    } catch {}
  };

  defineGetter(Document.prototype, "hidden", () => false);
  defineGetter(Document.prototype, "webkitHidden", () => false);
  defineGetter(Document.prototype, "visibilityState", () => "visible");
  defineGetter(Document.prototype, "webkitVisibilityState", () => "visible");

  try {
    const origHasFocus = Document.prototype.hasFocus;
    Document.prototype.hasFocus = function () {
      if (this === document) return true;
      return origHasFocus.call(this);
    };
  } catch {}

  const blockVisibility = (event) => {
    if (event.target === document || event.target === window) {
      event.stopImmediatePropagation();
    }
  };
  document.addEventListener("visibilitychange", blockVisibility, true);
  document.addEventListener("webkitvisibilitychange", blockVisibility, true);
  window.addEventListener("visibilitychange", blockVisibility, true);
  window.addEventListener("blur", (event) => {
    if (event.target === window) event.stopImmediatePropagation();
  }, true);

  // Stop TikTok from registering automatic Picture-in-Picture on tab switch.
  try {
    if (navigator.mediaSession && typeof navigator.mediaSession.setActionHandler === "function") {
      const origSetHandler = navigator.mediaSession.setActionHandler.bind(navigator.mediaSession);
      navigator.mediaSession.setActionHandler = (action, handler) => {
        if (action === "enterpictureinpicture") return;
        return origSetHandler(action, handler);
      };
    }
  } catch {}
})();
