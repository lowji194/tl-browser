# Báo cáo baseline M1 — Chromium `159.0.8154.113` Release (`CRBrowser`)

- **Thời điểm đo:** 2026-12-31T12:55–13:00+07:00
- **Revision nguồn (`D:\cr\src`):** `refs/tags/159.0.8154.113` (`d5259508ce2741a8a95a777bc5322901f84ffbf2`)
- **Toolchain:** Visual Studio Community 2026 `18.13.12514.329` (`NativeDesktop` + `VC.ATLMFC`), Windows 11 SDK `10.0.28000.0`, Debugging Tools (`cdb.exe`), `depot_tools` `5155865cca5e79641f6f1c731279a428e2aa1b63`
- **Cấu hình build:** `configs/gn-args/release.gn` (`is_debug=false`, `is_component_build=false`, `is_official_build=false`, `symbol_level=0`, `chrome_pgo_phase=0`, `proprietary_codecs=false`)
- **Binary:** `D:\cr\src\out\Release\chrome.exe` (`159.0.8154.113`, SHA-256 `45977543A622ADE9AB51EDCB15905EDE3CFDC1E745E7DFCB8E08253039232D73`)
- **Thời gian build đầu (full):** `10951.01s` (~3h 2m 31s), thư mục `out\Release` **8,77 GiB**, `D:` còn trống **247,80 GiB**
- **Kiểm tra incremental (no-op):** `ninja: no work to do.` (`63,63s` gồm cả `gn gen`)
- **Kiểm thử fixture trên chính binary vừa build:** `evidence/m1-fixtures-check.json` (`all_ok: true`)

## Kết quả benchmark Release (viewport giữ cố định `1280 × 738`, 3 lượt/kịch bản)

| Kịch bản | Startup (ms) | Private WS (MiB) | Private commit (MiB) | CPU nghỉ (%) | Tiến trình | CPU đổi tab (%) | Switch latency median/lượt (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `local` (5 trang fixture cố định) | **424** (397–429) | **257,89** (227,87–260,59) | **441,21** (399,75–450,88) | **0,281** (0,094–0,349) | **15** (13–16,05) | **0,148** (0,090–0,180) | 9,23–9,65 |
| `live` (5 trang đối chứng) | **405** (356–466) | **1225,07** (1195,44–1258,48) | **1661,32** (1556,25–1676,76) | **0,645** (0,622–1,014) | **19,5** (18,5–20,5) | **0,831** (0,666–0,899) | 14,17–35,04 |

- Tất cả 6 lượt đạt `HTTP 200` cho 5/5 trang và xác minh viewport `1280×738` **trước và sau** mỗi lượt (`allViewportsMatchBeforeAfter: true`).
- Dữ liệu thô: `evidence/m1-cr159-local-summary.json`, `evidence/m1-cr159-live-summary.json` và các file `*-r{1..3}-{idle,switching}.json`.

## Đối chứng tham khảo (không phải cùng cờ build)

So với Google Chrome `159.0.8154.113` chính thức đã đo ở phiên khảo sát lịch sử (1 lượt, cache ấm: 1059 MiB private WS, 1525 MiB commit, 0,24% CPU nghỉ), bản Chromium Release tự build hiện chưa bật `is_official_build`/PGO/LTO và dùng profile sạch mới mỗi lượt; nội dung web trực tiếp/quảng cáo cũng có thể biến động giữa thời điểm đo. Vì vậy, **baseline chính để đo chi phí tính năng mới ở M2–M6 là bảng `local` và `live` của chính bản Chromium `159.0.8154.113` tự build này**.

## Phần chưa chạy trong M1

- **`out\Debug` (`is_component_build = true`)**: đã `gn gen` thành công (36.993 targets), **chưa biên dịch full** (dự kiến thực hiện khi bước vào triển khai M2 để phục vụ debug/incremental build nhanh).
