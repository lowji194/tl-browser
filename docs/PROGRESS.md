# Tiến độ triển khai (`PROGRESS.md`)

Cập nhật lần cuối: 2026-12-31T13:22:00+07:00

## Trạng thái các mốc

| Mốc | Hạng mục | Trạng thái | Ghi chú |
|---|---|---|---|
| M1 | Nền Chromium gốc `159.0.8154.113` Release, fixture & baseline (`local`/`live` × 3) | PASS | Commit `cf86739`, `out\Release\chrome.exe` (chưa build full `out\Debug`) |
| M2 | Khảo sát tham khảo `MultiSession` v0.8.6 | PASS | `docs/MULTISESSION-RESEARCH.md` (chỉ học UX, không copy code/key) |
| M2 | Prototype 3 profile (`personal`/`work`/`ai`) trong 1 cửa sổ (`crb_host`) | PASS | Nhánh `crb/159-m2`, cờ `--crb-multi-profile-host`, build tăng dần 27–45s |
| M2 | Kiểm chứng thực tế: 1 cửa sổ, 3 context, storage, MV3, popup, proxy fail-closed, `WM_CLOSE`, restart | PASS | `evidence/m2-acceptance-report.md`, `m2-host-verification.json`, `m2-functional-tests.json`, `m2-host-window.png` |
| M3–M8 | Alpha → MCP → Thương hiệu → Tài nguyên → Beta → Upstream | NOT_RUN | Sẵn sàng bắt đầu M3 (ẩn caption buttons con, CRUD profile, proxy SOCKS5/auth DPAPI, khôi phục phiên) |

## Chặn hiện tại (M1)

1. Chưa có quyết định cuối từ người dùng về vị trí `CHROMIUM_ROOT` (~100–220 GB trống NTFS; khuyến nghị `D:\cr\src` trên SSD SATA trống 287,7 GiB, backup ở `E:\cr-backups`).
2. Máy còn thiếu trên Visual Studio 2026: `Microsoft.VisualStudio.Workload.NativeDesktop`, `Microsoft.VisualStudio.Component.VC.ATLMFC`, Windows 11 SDK `10.0.28000.2270`, Debugging Tools `10.0.26100.3323+`, `depot_tools`, và `LongPathsEnabled=0`.
