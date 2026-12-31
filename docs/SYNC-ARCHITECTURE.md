# Nghiên cứu Kiến trúc Sao lưu & Đồng bộ (Sync) giống Chrome gốc

## 1. Kết luận cốt lõi về Google Chrome Sync trên bản fork Chromium

- **Không thể dùng trực tiếp máy chủ Google Chrome Sync:** Từ năm 2021, Google khóa các API đồng bộ độc quyền (`chrome.sync`, `OAuth client_id` của Chrome) chỉ cho bản Google Chrome chính thức. Một trình duyệt riêng xây từ Chromium gốc **không thể và không nên** dùng khóa/endpoint nội bộ của Google Chrome.
- **Vẫn đạt trải nghiệm y hệt Chrome Sync (thậm chí đầy đủ hơn cho nhiều phiên/proxy):** Sử dụng **Zero-Knowledge E2EE Sync tự quản** + cơ chế cài lại extension trực tiếp từ **Chrome Web Store** qua URL công khai đã xác minh trong `D:\cr\src\extensions\common\extension_urls.cc`:
  - `https://clients2.google.com/service/update2/crx` (tải `.crx` có chữ ký gốc của Google theo `extension_id`!).
  - `https://chromewebstore.google.com/`

## 2. So sánh 3 phương án kiến trúc Sync

| Tiêu chí | Phương án A — E2EE Sync tự quản (Đề xuất) | Phương án B — Dựng `sync_server` Protobuf kiểu Chromium | Phương án C — Chỉ sao lưu file mã hóa cục bộ |
|---|---|---|---|
| Đồng bộ cài đặt, dấu trang, theme | Đầy đủ | Đầy đủ | Thủ công (nhập/xuất) |
| Đồng bộ extension Chrome Web Store | **Đầy đủ** (sync danh sách ID + tự tải `.crx` gốc) | Đầy đủ | Danh sách ID |
| Đồng bộ Phiên / Proxy / Quy tắc / Kịch bản | **Đầy đủ (có mã hóa E2EE)** | Không hỗ trợ gốc (phải tự viết thêm) | Đầy đủ |
| Độ khó bảo trì khi nâng bản Chromium (M8) | **Rất thấp** (độc lập Protobuf nội bộ) | Rất cao (dễ vỡ mỗi bản Chromium) | Thấp nhất |
| Chi phí hạ tầng | Miễn phí / rất rẻ (Cloudflare R2 + Worker, hoặc WebDAV/Google Drive `appDataFolder`) | Cao (server luôn chạy + DB + Protobuf) | 0 đồng |
| Quyền riêng tư (Zero-Knowledge) | **Cao** (chỉ client giữ khóa giải mã) | Trung bình–Cao | Cao nhất |

## 3. Phạm vi dữ liệu đồng bộ (allowlist sạch, tách khỏi dữ liệu máy cục bộ)

| Nhóm dữ liệu | Nguồn thực tế | Có sync? | Lưu ý bảo mật |
|---|---|---|---|
| Cài đặt trình duyệt | `Preferences` (allowlist: ngôn ngữ, download dir option, search engine, startup, appearance) | Có | **Loại trừ** đường dẫn ổ đĩa, kích thước cửa sổ, cache, token máy cục bộ |
| Giao diện & lối tắt | `crb_m5.json` (`theme`, `shortcuts`, `shield_enabled`, `shield_whitelist`) | Có | Đồng bộ tức thời qua `ApplyBrowserColorScheme` |
| Dấu trang | `Default/Bookmarks` | Có | Merge theo `guid` + `date_modified` |
| **Extension Chrome Web Store** | `Extensions/` + `Preferences.extensions.settings` | **Có (y như Chrome gốc)** | **Chỉ sync manifest:** `{ id, update_url, enabled, pinned, store: true }`; máy mới tự tải `.crx` gốc ký bởi Google từ `clients2.google.com/service/update2/crx`. Tùy chọn sync `chrome.storage.sync` (chỉ JSON nhỏ, giới hạn 100 KB/ext). **Không** tự tải lại extension unpacked dev trừ khi người dùng bật riêng |
| Phiên, Quy tắc, Kịch bản | `crb_containers.json` | Có | Giữ `schema_version`, merge từng bản ghi theo `id` + `updated_at` |
| Proxy (HTTP/SOCKS5 có `user:pass`) | `crb_containers.json` (`proxy_username`, `proxy_password_dpapi`) | **Tùy chọn (mặc định tắt)** | Khi bật: giải mã DPAPI trên máy nguồn → mã hóa lại bằng **khóa Sync Master E2EE** → sang máy đích giải mã → mã hóa lại bằng **DPAPI của máy đích**! Không bao giờ lưu plaintext trên cloud |
| Cookie & đăng nhập từng phiên | `Storage/ext/crb_container/*` | **Mặc định tắt** | Dữ liệu nhạy cảm nhất; chỉ xuất/nhập thủ công qua `chrome://crb-cookies/` hoặc tính năng backup có mật khẩu riêng |
| MCP token & `mcp_bridge.json` | `mcp_bridge.json` | **Tuyệt đối không** | Chỉ có giá trị trên đúng máy cục bộ |

## 4. Thiết kế mật mã & xung đột (Zero-Knowledge E2EE)

1. **Tạo khóa trên thiết bị (Client-side):**
   - Người dùng đặt **Cụm mật khẩu đồng bộ** (hoặc Recovery Key 24 từ).
   - `master_key = Argon2id(passphrase, salt_32B, mem=64MB, iter=3)` (hoặc PBKDF2-SHA256 ≥ 600.000 vòng bằng BoringSSL sẵn có trong Chromium).
   - Mỗi bản ghi (`record`) mã hóa bằng **AES-256-GCM** kèm `nonce` ngẫu nhiên 96-bit + `AAD = record_type|record_id|schema_version`.
   - Máy chủ / R2 / Google Drive **chỉ nhìn thấy ciphertext** — mất mật khẩu gốc là không thể giải mã.
2. **Xử lý xung đột (Conflict Resolution):**
   - Mỗi bản ghi có `{ id, updated_at_ms, hlc, device_id, deleted: bool (tombstone), rev, ciphertext }`.
   - Chiến lược: **Last-Write-Wins theo HLC** (tránh lệch đồng hồ giữa 2 máy); xóa dùng **tombstone** (giữ 30 ngày) để tránh "hồi sinh" item đã xóa ở máy cũ; luôn kiểm tra `schema_version` trước khi áp dụng (tránh máy cũ ghi đè hỏng dữ liệu máy mới).
3. **Cơ chế tự cài lại Extension từ Chrome Web Store (trên máy mới):**
   - Khi sync nhận danh sách `ext_id` chưa cài: gọi `extensions::ExternalProviderImpl` / `WebstoreStandaloneInstaller` (hoặc tạo `External Extensions` JSON / CRX fetcher trỏ `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=159.0&acceptformat=crx2,crx3&x=id%3D<EXT_ID>%26uc`).
   - Chromium tự kiểm tra **chữ ký CRX3 chính hãng**, cài extension và **tự động cập nhật** về sau hệt như Chrome gốc!

## 5. Lộ trình triển khai Sync thực tế (3 pha gọn)

- **Pha S1 — Sao lưu & Khôi phục mã hóa cục bộ (`.crbsync`):** Tái dùng ngay nền `snapshot-profile.ps1`, thêm AES-256-GCM + Allowlist `Preferences`/`Bookmarks`/danh sách ID extension Chrome Web Store/`crb_containers.json`/`crb_m5.json` + giao diện gọn `chrome://crb-sync/`.
- **Pha S2 — Đồng bộ đám mây 2 chiều (Cloudflare R2 + Worker hoặc Google Drive `appDataFolder`):** Sync nền định kỳ + kéo ngay khi mở trình duyệt, HLC merge + tombstone, tự động cài extension từ Chrome Web Store theo danh sách sync.
- **Pha S3 — Tinh chỉnh nâng cao:** Tùy chọn sync `chrome.storage.sync`, lịch sử phiên bản 30 ngày, nút "Thu hồi thiết bị" (đổi khóa master & tái mã hóa), và chọn lọc từng nhóm (Cài đặt / Dấu trang / Extension / Phiên / Proxy).

## 6. Rủi ro & giới hạn cần biết trước

- Một số extension phụ thuộc **tài khoản Google trong Chrome gốc** (không phải web login) sẽ cần đăng nhập riêng trên website đó.
- Proxy gắn mật khẩu nếu sync sang máy khác phải đi qua lớp E2EE riêng (không đồng bộ thẳng chuỗi `proxy_password_dpapi` vì DPAPI khóa theo từng Windows user/máy!).
- Chưa có dịch vụ cloud hay OAuth app nào được tự tạo — khi bạn chọn backend (R2 tự host / Google Drive / WebDAV) sẽ triển khai đúng pha S1 → S2.
