# Tiến độ triển khai (`PROGRESS.md`)

Cập nhật lần cuối: 2026-12-31T13:01:00+07:00

## Trạng thái các mốc

| Mốc | Hạng mục | Trạng thái | Ghi chú |
|---|---|---|---|
| M1 | Khảo sát máy, đầu vào, Banana commit & ghim Chromium `159.0.8154.113` | PASS | `evidence/m1-env-survey.json` |
| M1 | Khởi tạo workspace, tài liệu kiến trúc, bảng port 16 module Banana | PASS | Commit `059848a` |
| M1 | Cài `depot_tools`, VS 2026 `NativeDesktop` + `VC.ATLMFC`, Win11 SDK `10.0.28000`, `cdb.exe`, `LongPathsEnabled=1` | PASS | `READY_FOR_CHROMIUM_BUILD: True` (12/12 `True`) |
| M1 | Fetch Chromium `159.0.8154.113` (`--no-history`) + `gclient runhooks` + `gn gen` (Release & Debug) | PASS | HEAD `d5259508...`; Release 37.229 targets, Debug 36.993 targets |
| M1 | Build `out\Release\chrome.exe` (lần đầu) + incremental no-op check | PASS | Full `10951.01s` (8,77 GiB, `D:` trống 247,80 GiB); no-op `ninja: no work to do.` (`63,63s`) |
| M1 | Kiểm thử fixture trên chính binary `out\Release\chrome.exe` | PASS | `evidence/m1-fixtures-check.json` (`all_ok=true`) |
| M1 | Benchmark baseline Release (`local` × 3 + `live` × 3, viewport `1280×738`) | PASS | `evidence/m1-baseline-report.md` (`local` median 257,89 MiB / `live` median 1225,07 MiB) |
| M1 | Build `out\Debug\chrome.exe` (component build phục vụ phát triển) | NOT_RUN | Đã `gn gen` xong; dự kiến chạy khi bắt đầu M2 |
| M2–M8 | Prototype 3 profile → Alpha → MCP → Thương hiệu → Tài nguyên → Beta → Upstream | NOT_RUN | Đã khảo sát sẵn `browser.h`/`profile.h`/`tab_strip_model.h`/`browser_view.h` trong `docs/ARCHITECTURE.md` |

## Chặn hiện tại (M1)

1. Chưa có quyết định cuối từ người dùng về vị trí `CHROMIUM_ROOT` (~100–220 GB trống NTFS; khuyến nghị `D:\cr\src` trên SSD SATA trống 287,7 GiB, backup ở `E:\cr-backups`).
2. Máy còn thiếu trên Visual Studio 2026: `Microsoft.VisualStudio.Workload.NativeDesktop`, `Microsoft.VisualStudio.Component.VC.ATLMFC`, Windows 11 SDK `10.0.28000.2270`, Debugging Tools `10.0.26100.3323+`, `depot_tools`, và `LongPathsEnabled=0`.
