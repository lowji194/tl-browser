# Tiến độ triển khai (`PROGRESS.md`)

Cập nhật lần cuối: 2026-12-31T13:34:00+07:00

## Trạng thái các mốc

| Mốc | Hạng mục | Trạng thái | Ghi chú |
|---|---|---|---|
| M1 | Nền Chromium gốc `159.0.8154.113` Release, fixture & baseline (`local`/`live` × 3) | PASS | Commit `cf86739`, `out\Release\chrome.exe` (chưa build full `out\Debug`) |
| M2-v1 | Prototype đối chứng Win32 host đa `Profile*` (`crb/159-m2`) | PASS *(lưu tham khảo)* | Giữ làm đối chứng; chuyển hướng theo ADR-009 |
| M2-v2 | **Container native 1 `Profile`, 1 thanh tab (`crb/159-m2-containers`)** | PASS | Commit `286e8615b1`, `evidence/m2-v2-acceptance-report.md`, `all_ok: true` (7/7), `m2-containers-window.png` |
| M3–M8 | Alpha (CRUD UI, proxy auth DPAPI, restore `container_id`, `Alt+T`) → MCP → Thương hiệu → Tài nguyên → Beta → Upstream | NOT_RUN | Sẵn sàng triển khai M3 |

## Chặn hiện tại (M1)

1. Chưa có quyết định cuối từ người dùng về vị trí `CHROMIUM_ROOT` (~100–220 GB trống NTFS; khuyến nghị `D:\cr\src` trên SSD SATA trống 287,7 GiB, backup ở `E:\cr-backups`).
2. Máy còn thiếu trên Visual Studio 2026: `Microsoft.VisualStudio.Workload.NativeDesktop`, `Microsoft.VisualStudio.Component.VC.ATLMFC`, Windows 11 SDK `10.0.28000.2270`, Debugging Tools `10.0.26100.3323+`, `depot_tools`, và `LongPathsEnabled=0`.
