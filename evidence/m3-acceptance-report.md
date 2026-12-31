# Nghiệm thu M3 — Phiên cô lập, Proxy xác thực HTTP/SOCKS5 & Tự động hóa

- **Ngày:** 2026-12-31
- **Nền tảng:** Upstream Chromium `159.0.8154.113` (`D:\cr\src`, nhánh `crb/159-m3`)
- **Binary:** `D:\cr\src\out\Release\chrome.exe`

## Hạng mục đã hoàn thiện & xác minh

| Hạng mục | Trạng thái | Bằng chứng |
|---|---|---|
| Nút Proxy 3 chế độ 1 dòng ngang, bỏ mô tả phụ | PASS | `evidence/m3-proxy-1row.png` (`top: 141`, `smalls: 0`, `sameRow: true`) |
| Rà soát loại bỏ mô tả hậu trường trên giao diện | PASS | Đã gỡ hộp chú thích màu vòng, `(Direct)`/`(PROXY)`/`(Auto Switch)`, câu mô tả mật khẩu nội bộ |
| Bỏ phiên mặc định `Cá nhân` + logo xếp lớp màu chàm | PASS | `evidence/m3-default-session-logo.png`, `evidence/m3-no-personal-popup.png`, `evidence/m3-active-session-emoji.png` |
| Xác thực HTTP proxy (`ip:port:user:pass`) | PASS | Loopback `4/4 authOk`, thực tế trực tiếp `2026 ms`, không lộ mật khẩu ra disk |
| Xác thực SOCKS5 proxy RFC 1929 (`user:pass`) | PASS | Loopback `7/7 authOk`, thực tế trực tiếp `1609 ms`, không lộ mật khẩu ra disk |
| Lưu/khôi phục tab phiên khi khởi động lại | PASS | `OnTabChangedAt` + `MaybeRestoreSessionTabs` PASS (`crb_session_tabs.json`, 2 tab được khôi phục) |
| Kiểm tra IP & độ trễ trực tiếp trong `chrome://crb-proxy/` | PASS | `IP hiện tại: <redacted-ip> · 317 ms` |
| Phím tắt `Alt+T` & định tuyến `Quy tắc` | BUILT | Đăng ký `FocusManager` accelerator trong `ContainerToolbarButton` và móc `MatchRuleForUrl` trong `browser_navigator.cc` (đã lưu rule & biên dịch sạch; chưa tự động hóa test nhấn phím Win32 `Alt+T` và redirect link trực tiếp trên omnibox) |

## Kết quả bộ kiểm thử

- `verify-m3-complete.cjs`: **7/7 PASS**
- `verify-m2-containers.cjs`: **7/7 PASS**
- `verify-automation.cjs`: **5/5 PASS**
- `verify-separated-proxy.cjs`: **3/3 PASS**
- `verify-default-logo.cjs`: **3/3 PASS**
- `STRAY_COUNT=0` (không còn tiến trình `chrome.exe` nào sót lại)

## Ghi chú bảo mật

- Toàn bộ mật khẩu proxy được mã hóa user-scoped DPAPI trong `crb_containers.json` và chỉ giải mã trong RAM bởi cầu nối loopback `127.0.0.1:0` (từ chối kết nối ngoài loopback).
- Không có thông tin xác thực hay IP cá nhân nào được lưu vào mã nguồn, patch hay báo cáo nghiệm thu.
