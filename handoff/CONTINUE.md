# Điểm tiếp tục phiên (`CONTINUE.md`)

- **Thời điểm checkpoint:** 2026-12-31T09:34:00+07:00
- **Mục tiêu:** Triển khai trình duyệt Windows x64 riêng trên nền Chromium đầy đủ (`//chrome`) + tính năng chọn lọc từ Banana Browser; đang ở **M1**.
- **Đường dẫn thật:**
  - `PROJECT_ROOT`: `C:\Users\Admin\.gemini\antigravity\scratch\cr-browser`
  - Đầu vào lịch sử (chỉ đọc): `C:\Users\Admin\Documents\Codex\2026-12-31\ki-m-tra-nh-gi-ti`
  - `Banana-Browser` commit: `e6f4e61b8e84039f6c901b23eac85c417eadd514`
  - `BananaBrowser-Trial` đang chạy PID `11800` (không đóng/sửa).
- **Revision ghim:**
  - `chromium/src`: tag `159.0.8154.113` (`d5259508ce2741a8a95a777bc5322901f84ffbf2`)
  - `depot_tools`: `5155865cca5e79641f6f1c731279a428e2aa1b63`
- **Process/build đang chạy:** Không có tiến trình build/tải Chromium nào đang chạy.
- **Việc đã làm trong lượt này:**
  - Xác minh phần cứng, dung lượng và loại ổ vật lý (`C:` NVMe 259,4 GiB trống; `D:` SATA SSD 287,7 GiB trống; `E:` HDD 766,0 GiB trống).
  - Xác minh yêu cầu toolchain từ chính `docs/windows_build_instructions.md` & `build/vs_toolchain.py` tại commit `d5259508...` (VS 2026 >= 18.0.0, `NativeDesktop` + `VC.ATLMFC`, Windows 11 SDK `10.0.28000.2270`, Debugging Tools `>= 10.0.26100.3323`).
  - Lập bảng `docs/MIGRATION-MAP.md` đầy đủ 16 file `src/*.rs` và dependencies của Banana.
  - Tạo workspace `CRBrowser`, bộ scripts M1 (dry-run mặc định cho bước tác động hệ thống/tải lớn) và bộ fixture cục bộ M1/M2 kèm extension MV3.
  - Đã kiểm chứng thật: cú pháp toàn bộ `.ps1`/`.py`/`.js`/`.cjs`/`.mjs`; dry-run `install-prereqs.ps1` & `fetch-chromium.ps1`; smoke test `measure-tree.py` (`evidence/m1-measure-smoke.json`); kiểm thử fixture đa origin (`evidence/m1-fixtures-check.json`, `all_ok=true`, Chrome headless tạm cô lập); cổng 19401/19402 đã đóng sạch và `BananaBrowser-Trial` PID 11800 vẫn nguyên vẹn.
- **Quyết định còn chờ người dùng:**
  - Xác nhận vị trí `CHROMIUM_ROOT` (`D:\cr\src` + `D:\cr\depot_tools` + `E:\cr-backups`) và cho phép cài thêm `NativeDesktop` + `VC.ATLMFC` + Windows 11 SDK `10.0.28000.2270` + Debugging Tools + `depot_tools` + bật `LongPathsEnabled=1` + tải Chromium `159.0.8154.113`.
- **Hành động tiếp theo ngay sau khi được duyệt:**
  1. Chạy `scripts/install-prereqs.ps1 -DepotTools D:\cr\depot_tools -Apply` (và hướng dẫn/chạy lệnh VS Installer với quyền admin nếu cần).
  2. Chạy `scripts/check-env.ps1` xác nhận tất cả PASS.
  3. Chạy `scripts/fetch-chromium.ps1 -ChromiumRoot D:\cr\src -DepotTools D:\cr\depot_tools -Apply`.
  4. Chạy `scripts/build-chromium.ps1` cho `debug` và `release`, đo cả build đầu và incremental.
  5. Chạy `scripts/run-chromium.ps1` và `scripts/benchmark-m1.cjs` để lấy baseline release M1.
