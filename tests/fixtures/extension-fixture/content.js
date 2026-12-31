chrome.runtime.sendMessage({ type: "GET_INFO" }, (res) => {
  if (res?.instanceId) {
    document.documentElement.setAttribute("data-crb-ext-instance", res.instanceId);
  }
});
