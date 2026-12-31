# Phân tích tham khảo extension `MultiSession` (v0.8.6)

- **Nguồn cục bộ (chỉ đọc):** `E:\Onedrive\Extension\MultiSession`
- **Lưu ý phạm vi:** Chỉ đọc kiến trúc/cơ chế để học UX; **không sao chép mã nguồn, khóa hay dữ liệu cá nhân** sang `CRBrowser`.

## 1. Cách `MultiSession` hoạt động trong 1 Chrome profile

1. **Giả lập cô lập ở tầng JS (`shim.js` + `beacon.js`):**
   - Dùng `declarativeNetRequest` (chuyển hướng đồng bộ `http://ctr.localhost/whoami` → `data:application/json,...`) + `CustomEvent` bridge.
   - Ghi đè `document.cookie` / `cookieStore` bằng một cookie jar JS tự quản lý; đồng bộ với background qua `webRequest`.
   - Gắn tiền tố namespace `__facet:<containerId>:` cho `localStorage`, `sessionStorage`, `IndexedDB`, `CacheStorage`, `BroadcastChannel`.
   - **Hạn chế cố hữu của hướng extension:** phải **chặn `ServiceWorker`** (`SecurityError`) và xóa `SharedWorker` (`undefined`), dễ gặp vấn đề với web app thời gian thực/push notification/anti-bot/iframe/HttpOnly/race condition.
2. **Điểm UX rất đáng học cho `CRBrowser` (M2–M5):**
   - Phím tắt nhanh (`Alt+T`: mở phiên mới cho website hiện tại).
   - Luồng `held.html` (chọn container trước khi mở liên kết ngoài không rõ nguồn).
   - Biểu tượng màu/badge phân biệt trực quan từng phiên (trong `CRBrowser` đặt ở **UI gốc trình duyệt**, không cần chèn emoji vào `document.title`).
   - Trang quản lý tổng quan phiên và sao lưu cấu hình có mã hóa (phạm vi tùy chọn về sau).

## 2. Tại sao M2 (`crb_host` trên Chromium gốc) vượt trội

| Hạng mục | Extension shim (`MultiSession`) | `CRBrowser` native (`//chrome` multi-profile) |
|---|---|---|
| Cookie / localStorage / IndexedDB / Cache | Namespace JS + cookie jar tự viết | `Profile*` / `StoragePartition` thật của engine |
| `ServiceWorker` & `SharedWorker` | Bị vô hiệu hóa | Hoạt động nguyên bản 100% |
| Proxy & DNS theo tài khoản | Không tách được theo container | `NetworkContext` / `ProxyConfig` riêng theo `Profile*` |
| Quyền camera/mic/thông báo & extension | Dùng chung 1 profile Chrome | Cô lập hoàn toàn theo `Profile*` |
| Rủi ro tương thích / anti-bot | Phải monkey-patch `window`/`Function.prototype.toString` | Zero JS patch trên nội dung trang |
