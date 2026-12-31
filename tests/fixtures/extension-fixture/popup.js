chrome.runtime.sendMessage({ type: "GET_INFO" }, (res) => {
  document.getElementById("ext-id").textContent = res?.instanceId || "Chưa có mã";
});
