chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get("instanceId");
  if (!existing.instanceId) {
    await chrome.storage.local.set({ instanceId: `ext-${Date.now()}-${Math.random().toString(16).slice(2, 8)}` });
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "GET_INFO") {
    chrome.storage.local.get("instanceId").then((data) => {
      sendResponse({ instanceId: data.instanceId || null });
    });
    return true;
  }
  return false;
});
