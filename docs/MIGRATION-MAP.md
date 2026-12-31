# Bảng phân tích và chuyển đổi module Banana Browser (`MIGRATION-MAP.md`)

- **Nguồn khảo sát:** `https://github.com/duongbirken2510/Banana-Browser`
- **Commit ghim:** `e6f4e61b8e84039f6c901b23eac85c417eadd514` (v1.0.1, MIT License)
- **Đường dẫn cục bộ chỉ đọc:** `C:\Users\Admin\Documents\Codex\2026-12-31\ki-m-tra-nh-gi-ti\work\Banana-Browser`

## 1. Phân loại toàn bộ 16 file trong `src/`

| Module nguồn | Dòng | Phụ thuộc chính | Mục tiêu nghiệp vụ | Quyết định | Giấy phép / Lưu ý | Mốc | Phép thử & Chi phí bảo trì |
|---|---:|---|---|---|---|---|---|
| `src/containers.rs` | 631 | `wry::WebContext`, `serde`, `proxy` | Mô hình `ContainerProfile` (id, màu, icon, badge, incognito, `builtin_locked`, `proxy_url`, `proxy_badge`, `ai_allowed`) | **Giữ thiết kế schema / Viết lại trên `Profile`** | MIT | M2–M3 | Test 3+ profile cùng origin, khóa `personal`/`private`, xóa có xác nhận. Chi phí thấp. |
| `src/proxy.rs` | 1163 | `wry`, `TcpListener`/`TcpStream`, `serde` | Parse proxy HTTP/SOCKS5 (`host:port:user:pass`), badge che mật khẩu, kiểm tra kết nối, local relay | **Giữ logic parser & mask badge / Viết lại mạng trên `NetworkContext`** | MIT | M2–M3 | Proxy hợp lệ, sai auth, mất mạng, cấm fallback direct, DPAPI lưu mật khẩu. Chi phí trung bình. |
| `src/mcp.rs` | 1064 | `std::net`, `serde_json`, win32 | Loopback bridge token 256-bit, `constant_time_eq`, framing MCP stdio/JSON-RPC và 8 tool `bab_*` | **Giữ giao thức & hợp đồng 8 tool / Viết lại adapter gọi Chromium thật** | MIT | M4 | Test handshake, 8 tool, chặn profile không phép, thu hồi quyền, xác nhận hành động nhạy cảm, che log. Chi phí trung bình–cao. |
| `src/settings.rs` | 224 | `serde`, `std::fs` | Cấu hình app, ngôn ngữ, `effective_home_url`, popup whitelist theo host | **Giữ schema / Ánh xạ vào Chromium `PrefService`** | MIT | M3, M5 | Restart giữ cấu hình, migration an toàn. Chi phí thấp. |
| `src/history.rs` | 363 | `serde`, `std::fs` | Lưu/tìm/xóa lịch sử truy cập, chuẩn hóa URL | **Bỏ lưu trữ riêng / Dùng Chromium `HistoryService` theo `Profile`** | MIT | M2–M3 | Đảm bảo lịch sử tách đúng profile và đồng bộ UI hợp nhất. Chi phí thấp. |
| `src/bookmarks.rs` | 2468 | `wry`, `win32`, `adblock` | Quản lý bookmark, folder, top bar, import trình duyệt khác | **Tham khảo UX import / Dùng Chromium `BookmarkModel`** | MIT | M3, M5 | Import không tự chép cookie/mật khẩu; tách bookmark theo profile. Chi phí thấp. |
| `src/homepage.rs` | 832 | `serde`, `std::fs` | Speed dial, pinned tab record, icon/nhãn host, menu tab | **Giữ ý tưởng dữ liệu & UX / Viết lại New Tab Page (WebUI)** | MIT | M5 | Kiểm thử CRUD shortcut, pinned tab qua restart, a11y/responsive. Chi phí trung bình. |
| `src/shield.rs` | 2972 | `wry`, `win32`, `adblock` (`0.14.0`) | Chặn quảng cáo/tracker/popup, thống kê, whitelist theo host | **Tách engine & danh sách whitelist / Đánh giá Rust FFI vs sidecar ở M5** | MIT (code) + **MPL-2.0 (`adblock-rust`)** | M5 | Không hỏng đăng nhập/thanh toán/download; có công tắc tắt & whitelist. Chi phí cao. |
| `src/translator.rs` | 542 | `win32`, HTTP (`clients5`/`gtx`/`mymemory`) | Phát hiện tiếng Việt, dịch batch văn bản qua API ngoài | **Chỉ port sau khi chốt chính sách dữ liệu gửi ra ngoài** | MIT; kiểm tra ToS dịch vụ dịch | M5 | Hiển thị rõ dữ liệu gửi đi; không tự dịch toàn trang riêng tư. Chi phí thấp–trung bình. |
| `src/downloader.rs` | 2102 | `wry`, `win32`, `std::net` | Tải tệp đa luồng, bắt link media, quản lý job tải | **Không thay thế Chromium `DownloadManager` ở M1–M3; đánh giá media hợp lệ sau** | MIT; cấm tải DRM | M5 | Không phá bảo vệ tải tệp/Safe Browsing; đúng ownership theo profile. Chi phí cao. |
| `src/dns.rs` | 580 | `wry`, `win32`, HTTP DoH | Chế độ Secure DNS (RFC 8484 / JSON) | **Bỏ / Dùng Secure DNS DoH sẵn có của Chromium** | MIT | M3 | Kiểm tra không rò rỉ DNS khi bật proxy bắt buộc. Chi phí thấp. |
| `src/memory.rs` | 339 | `wry`, `win32` (`EmptyWorkingSet`, EcoQoS) | Telemetry tiến trình, EcoQoS, trim working set | **Loại bỏ `EmptyWorkingSet` / Tham khảo logic đếm cây tiến trình cho script đo** | MIT | M6 | Không dùng số trim làm bằng chứng giải phóng commit. Chi phí thấp. |
| `src/updater.rs` | 557 | `win32`, `std::net` | Kiểm tra semver, tải OTA, kiểm tra magic MZ/PE | **Loại bỏ cơ chế chỉ check MZ/PE / Thay bằng updater có xác thực chữ ký chuẩn** | MIT | M7 | Bắt buộc test gói corrupt/thiếu/sai chữ ký và rollback dữ liệu. Chi phí cao. |
| `src/installer.rs` | 808 | `win32`, `adblock` | Tạo shortcut Desktop/Start Menu, đường dẫn cài đặt | **Viết lại cho App ID & kênh riêng của CRBrowser** | MIT | M3, M7 | Không ghi đè Chrome/Cốc Cốc/Edge/Banana. Chi phí trung bình. |
| `src/main.rs` | 5889 | `tao`, `wry`, `webview2-com`, `win32`, tất cả module | Vòng lặp GUI WebView2, hibernate `webview = None`, watchdog 240s | **Loại bỏ / Thay bằng `//chrome` lifecycle** | MIT | M1–M6 | Tuyệt đối không port hành vi mất form chưa lưu. |
| `src/ui_html.rs` | 7578 | `wry` IPC | Toàn bộ HTML/CSS/JS vỏ giao diện Banana | **Không copy nguyên / Thiết kế lại sau khi chốt thương hiệu ở M5** | MIT | M5 | Kiểm tra trước/sau UI và accessibility. Chi phí cao. |

## 2. Dependency chính trong `Cargo.lock`

| Crate | Phiên bản | Vai trò | Giấy phép | Xử lý |
|---|---|---|---|---|
| `tao` | `0.31.1` | Cửa sổ OS | Apache-2.0 / MIT | **Loại bỏ** (dùng Views/Aura của Chromium) |
| `wry` | `0.48.1` | Wrapper WebView2 | Apache-2.0 / MIT | **Loại bỏ** |
| `webview2-com` | `0.34.0` | COM binding WebView2 | MIT | **Loại bỏ** |
| `adblock` | `0.14.0` | Brave `adblock-rust` | **MPL-2.0** | Đánh giá tách riêng ở M5; giữ notice & tuân thủ file-level copyleft |
| `serde` / `serde_json` | `1.0.230` | Tuần tự hóa JSON | MIT / Apache-2.0 | Chỉ dùng nếu có helper Rust phụ trợ |
| `url` | `2.5.9` | Parse URL | MIT / Apache-2.0 | Chromium đã có `GURL` |
| `windows` | `0.58.0` | Win32 bindings | MIT / Apache-2.0 | Chromium đã có `//base/win` và Win32 SDK |

## 3. Notice giấy phép bắt buộc

- Mọi phần ý tưởng/mã chuyển đổi trực tiếp từ `Banana-Browser` phải giữ notice `Copyright (c) 2026 Duong Birken` và bản quyền MIT.
- Mọi sử dụng `adblock` (`brave/adblock-rust`) phải tuân thủ MPL-2.0 và giữ file `LICENSE` tương ứng.
- Mọi thành phần Chromium giữ `BSD-3-Clause` và `third_party` notices theo cây upstream.
