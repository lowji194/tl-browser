# Tiến độ triển khai (`PROGRESS.md`)

Cập nhật lần cuối: 2026-12-31T09:34:00+07:00

## Trạng thái các mốc

| Mốc | Hạng mục | Trạng thái | Ghi chú |
|---|---|---|---|
| M1 | Khảo sát máy, đầu vào, Banana commit & ghim Chromium `159.0.8154.113` | PASS | `evidence/m1-env-survey.json` (`banana_commit_matches=true`, `banana_exe_sha256_matches=true`) |
| M1 | Khởi tạo workspace, tài liệu kiến trúc, bảng port 16 module Banana | PASS | `docs/ARCHITECTURE.md`, `docs/MIGRATION-MAP.md`, `configs/pins.json`, `configs/gn-args/*.gn` |
| M1 | Kiểm thử script M1 (PS1/PY/JS syntax, dry-run, `measure-tree.py` smoke) | PASS | `evidence/m1-measure-smoke.json` (2 mẫu, 13.004 MiB privateWS, PID creation check) |
| M1 | Kiểm thử fixture đa origin (form, storage isolation, popup/opener, download, MV3 manifest) | PASS | `evidence/m1-fixtures-check.json` (`all_ok=true`, chạy qua Chrome headless tạm cô lập — chưa phải binary `CRBrowser`) |
| M1 | Cài `NativeDesktop` + `VC.ATLMFC` + Windows 11 SDK `10.0.28000.2270` + Debugging Tools + `depot_tools` + `LongPathsEnabled` | BLOCKED | Chờ người dùng duyệt thay đổi hệ thống/cài SDK và chốt ổ đĩa `D:\cr` |
| M1 | Fetch Chromium `159.0.8154.113`, build Debug + Release và đo baseline | NOT_RUN | Phụ thuộc bước trên |
| M2–M8 | Prototype 3 profile → Alpha → MCP → Thương hiệu → Tài nguyên → Beta → Upstream | NOT_RUN | Chưa bắt đầu |

## Chặn hiện tại (M1)

1. Chưa có quyết định cuối từ người dùng về vị trí `CHROMIUM_ROOT` (~100–220 GB trống NTFS; khuyến nghị `D:\cr\src` trên SSD SATA trống 287,7 GiB, backup ở `E:\cr-backups`).
2. Máy còn thiếu trên Visual Studio 2026: `Microsoft.VisualStudio.Workload.NativeDesktop`, `Microsoft.VisualStudio.Component.VC.ATLMFC`, Windows 11 SDK `10.0.28000.2270`, Debugging Tools `10.0.26100.3323+`, `depot_tools`, và `LongPathsEnabled=0`.
