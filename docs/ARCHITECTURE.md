# Kiến trúc hệ thống (`ARCHITECTURE.md`)

## 1. Nền tảng đã chốt

- **Engine và shell:** `chromium/src` đầy đủ gồm lớp `//chrome`, `//content`, Blink, V8, sandbox và site isolation (không dùng `content_shell`, Electron, CEF hoặc WebView2).
- **Nguyên tắc can thiệp:** Ưu tiên mở rộng ở lớp `//chrome/browser` và adapter tính năng có feature flag; tránh sửa sâu Blink/V8 nếu chưa có bằng chứng bắt buộc.
- **Không chạy song song hai engine:** Không dùng WebView2 để render nội dung duyệt web song song với Chromium.

## 2. Phân tích bài toán cốt lõi M2: Nhiều profile trong một cửa sổ

Trong upstream `//chrome`, các lớp chính liên quan gồm:

- `Profile` / `ProfileImpl` (kế thừa `content::BrowserContext`): sở hữu `StoragePartition`, cookie jar, localStorage, IndexedDB, HistoryService, BookmarkModel, PermissionManager, ExtensionSystem, NetworkContext và ProxyConfig.
- `Browser`: upstream giả định một `Browser` gắn với duy nhất một `Profile*` (`Browser::profile()`), và `TabStripModel` chứa các `WebContents` cùng `Profile*` đó.
- `BrowserView` / `TabStrip` / `ToolbarView` / `LocationBar`: truy vấn trực tiếp `browser()->profile()` cho favicon, autocomplete, download bubble, extension action icons, permission prompt và menu profile.

### Điểm cần kiểm chứng bằng prototype thật ở M2 (đối chiếu Chromium `159.0.8154.113`)

Trong Chromium `159.0.8154.113` (`chrome/browser/ui/browser.h`, `browser_view.h`, `tab_strip_model.h`):
- `Browser` kế thừa `BrowserWindowInterface` và gắn chặt với **1 `Profile*`** qua `Browser::GetProfile()`.
- `BrowserWindowFeatures`, `TabFeatures`, `tabs::TabInterface` và `VerticalTabStripRegionView` đã được tách rõ ràng.

Để đạt **nhiều profile trong một cửa sổ** mà không làm lẫn context:

1. **Hướng A (ưu tiên kiểm chứng) — Multi-profile Host Window (đề xuất đặt tại `//chrome/browser/ui/views/crb_host/`):**
   - Một cửa sổ top-level (`views::Widget`) gồm thanh chuyển profile/workspace và vùng chứa nhúng các cửa sổ/view con của từng `Browser` gắn với `Profile*` độc lập (`personal`, `work`, `ai`).
   - Không giả mạo `Browser::GetProfile()`, nhờ đó permission prompt, popup đăng nhập (`window.opener`), download bubble, extension popup, service worker, omnibox history/bookmark và proxy `NetworkContext` tự động giải đúng `Profile*` gốc.
   - Chi phí rebase upstream (M8) thấp nhất vì giảm tối đa chỉnh sửa trong `Browser` / `TabStripModel` / `BrowserView`.
2. **Hướng B — Mở rộng `TabStripModel` / `BrowserView` hỗ trợ nhiều `Profile*` trên mỗi tab:**
   - Rủi ro rebase rất cao vì rất nhiều callsite upstream giả định `web_contents->GetBrowserContext() == browser->GetProfile()`.

**Tiêu chí chặn M2:** Thử 3 profile độc lập cùng origin (`127.0.0.1:19401` & `19402`), chứng minh tách cookie/localStorage/IndexedDB/permission/proxy/download/extension/popup. Nếu hướng một cửa sổ vượt phạm vi hoặc mất an toàn context, phải báo bằng chứng và xin quyết định người dùng trước khi xét phương án tạm nhiều cửa sổ.

## 3. Tích hợp tính năng từ Banana Browser

- **Chính sách Rust:** Chỉ giữ Rust dưới dạng thư viện/dịch vụ phụ trợ khi mang lại lợi ích rõ ràng (ví dụ cân nhắc `adblock-rust` MPL-2.0 qua FFI hoặc tiến trình phụ, hoặc thay bằng tích hợp tương đương trong Chromium). Không chép nguyên `wry`/`webview2-com`/`tao`.
- **Proxy theo profile:** Ánh xạ trực tiếp sang `NetworkContext` / `ProxyConfigService` của từng `Profile*` với chế độ fail-closed (không fallback direct khi profile bắt buộc proxy). Mật khẩu proxy lưu qua cơ chế bảo mật OS (DPAPI / Windows Credential Manager).
- **MCP Bridge:** Mặc định tắt; chạy adapter kết nối trực tiếp backend `//chrome` (CDP/native bridge nội bộ được xác thực token 256-bit). Kiểm tra `profile_id`, `tab_id`, `ai_allowed`, site allowlist và loại hành động ở backend.
- **Tab Lifecycle (M6):** Sử dụng `PageLifecycle` / `TabLifecycleUnit` / `MemorySaver` của Chromium kết hợp bộ bảo vệ bản nháp, upload/download, audio/cuộc gọi, WebRTC/screen-share; phát hiện không chắc chắn → giữ tab sống.
