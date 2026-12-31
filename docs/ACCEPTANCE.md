# Tiêu chí nghiệm thu (`ACCEPTANCE.md`)

## 1. Điều kiện qua mốc M1–M8

- **M1 (Nền build và baseline):** có `chrome.exe` Debug & Release chạy thật bằng `--user-data-dir` riêng; commit Chromium/depot_tools/Banana và toolchain được ghim; ghi log build đầu và incremental; có script đo tái chạy được và dữ liệu thô baseline Release (≥3 lượt, trung vị + min/max).
- **M2 (Prototype 3 profile trong 1 cửa sổ):** 3 profile ID ổn định chạy cùng origin trong 1 cửa sổ; đạt tách cookie, localStorage, IndexedDB, permission, popup/opener, download/history/bookmark, extension fixture MV3 và proxy test; restart sạch không giữ nhầm quyền.
- **M3 (Alpha nhiều tài khoản):** CRUD profile/workspace, proxy HTTP/SOCKS5 fail-closed (không tự fallback direct), lưu bí mật bằng OS credential store, khôi phục phiên/tab sau đóng/crash, bộ cài/portable không ghi đè app khác.
- **M4 (MCP cho Codex & Antigravity):** mặc định tắt; đủ 8 tool `bab_*` gọi nền Chromium thật; khóa profile cá nhân; thu hồi quyền có hiệu lực ngay; thử thật từ Codex & Antigravity; không có side effect khi bị chặn.
- **M5 (Thương hiệu & tiện ích):** đã chốt tên/logo/phong cách; chụp/đọc trước–sau UI; adblock/whitelist, trang chủ, shortcut, dịch (minh bạch dữ liệu gửi đi), tải tệp và extension theo danh sách yêu cầu.
- **M6 (Tài nguyên & bảo toàn dữ liệu):** không mất form chưa lưu, upload/download, audio/cuộc gọi, screen-share; phát hiện không chắc chắn thì giữ tab; tách rõ freeze/discard/close/reload; có số liệu trước–sau và độ trễ đánh thức.
- **M7 (Beta, bộ cài, cập nhật, phục hồi):** kênh riêng; xác thực chữ ký gói bằng cơ chế chuẩn; test gói thiếu/corrupt/sai chữ ký/gián đoạn/rollback dữ liệu; thử hỗn hợp ≥2 giờ và beta ≥7 ngày (ghi `NOT_RUN`/`IN_PROGRESS` nếu chưa đủ thời gian).
- **M8 (Duy trì upstream):** ghim patchset, theo dõi bản vá bảo mật Chromium, nâng version kèm hồi quy toàn diện.

## 2. Ngưỡng hiệu năng sơ bộ (cần rà soát sau baseline M1)

So với Chromium nguyên bản cùng revision `159.0.8154.113`, cùng cấu hình Release, cùng viewport `1280 × 738`:

- Tính năng riêng **tắt**:
  - Private working set không vượt quá **110%** baseline Chromium.
  - CPU nghỉ không tăng quá **0,3 điểm phần trăm** toàn máy.
  - Độ trễ đổi tab p95 không tăng quá **20%** trong kịch bản cố định.
- Bộ tải chuẩn: `1 profile × 5 tab`, `5 profile × 5 tab`, `10 profile × 5 tab` (nếu máy đáp ứng).
- Mỗi kịch bản đo ít nhất **3 lượt**, báo trung vị và khoảng dao động, kèm file JSON/CSV thô.

## 3. Lỗi P0 chặn phát hành

Mất dữ liệu/bản nháp; lẫn profile/context; proxy chạy trái chính sách; MCP vượt quyền; bỏ sandbox/site isolation; cập nhật không xác thực hoặc phục hồi thất bại trong bộ tình huống bắt buộc.
