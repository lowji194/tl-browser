# CRBrowser (tên kỹ thuật tạm) — Trình duyệt Windows x64 từ Chromium và Banana

Workspace dự án độc lập phục vụ phát triển trình duyệt Windows x64 cá nhân hóa trên nền **Chromium đầy đủ (`//chrome`)**, kết hợp chuyển đổi chọn lọc các tính năng phù hợp từ **Banana Browser** (`e6f4e61b8e84039f6c901b23eac85c417eadd514`).

> **Tên thương hiệu tạm:** `CRBrowser` chỉ là mã kỹ thuật trung tính trong giai đoạn nền, chưa phải tên sản phẩm đã được duyệt.

## Đường dẫn thực tế

- `PROJECT_ROOT`: `C:\Users\Admin\.gemini\antigravity\scratch\cr-browser`
- `CHROMIUM_ROOT` *(đề xuất, chờ người dùng duyệt ổ đĩa)*: `D:\cr\src` (SSD SATA, trống ~287,7 GiB)
- `DEPOT_TOOLS` *(đề xuất)*: `D:\cr\depot_tools`
- `BACKUP_ROOT` *(đề xuất cho snapshot/archive lớn)*: `E:\cr-backups` (HDD, trống ~766,0 GiB)
- Đầu vào khảo sát lịch sử (chỉ đọc, không sửa): `C:\Users\Admin\Documents\Codex\2026-12-31\ki-m-tra-nh-gi-ti`

## Revision đã ghim

Chi tiết đầy đủ tại [`configs/pins.json`](configs/pins.json) và [`docs/UPSTREAM.md`](docs/UPSTREAM.md):

- **Chromium (`chromium/src`)**: tag `159.0.8154.113` — commit `d5259508ce2741a8a95a777bc5322901f84ffbf2` (trùng phiên bản Google Chrome đang cài trên máy để đối chứng baseline)
- **`depot_tools`**: `5155865cca5e79641f6f1c731279a428e2aa1b63`
- **Banana Browser**: `e6f4e61b8e84039f6c901b23eac85c417eadd514` (MIT)

## Cấu trúc thư mục

- `configs/`: cấu hình ghim revision và GN args mẫu cho `debug` / `release`
- `docs/`: tài liệu sản phẩm, kiến trúc, quyết định, bảng port Banana, bảo mật, nghiệm thu, upstream và tiến độ
- `scripts/`: kiểm tra môi trường, cài prerequisites (dry-run mặc định), fetch/build/chạy Chromium, đo tài nguyên và kiểm thử fixture
- `tests/fixtures/`: server thử đa origin (form draft, tách kho dữ liệu, popup, tải tệp, MCP DOM) và extension fixture MV3
- `evidence/`: dữ liệu thô JSON/log theo mốc
- `handoff/CONTINUE.md`: điểm tiếp tục phiên

## Quy trình nhanh M1

1. Khảo sát môi trường và xuất bằng chứng:
   ```powershell
   pwsh -File scripts/check-env.ps1
   ```
2. Kiểm tra lệnh cài prerequisites (mặc định dry-run, không sửa hệ thống):
   ```powershell
   pwsh -File scripts/install-prereqs.ps1
   ```
3. Kiểm chứng bộ fixture cục bộ:
   ```powershell
   node scripts/verify-fixtures.cjs
   ```
4. Sau khi người dùng duyệt ổ đĩa & cài Windows 11 SDK + `VC.ATLMFC` + Debugging Tools + `depot_tools`:
   ```powershell
   pwsh -File scripts/fetch-chromium.ps1 -ChromiumRoot D:\cr\src -DepotTools D:\cr\depot_tools -Apply
   pwsh -File scripts/build-chromium.ps1 -ChromiumRoot D:\cr\src -DepotTools D:\cr\depot_tools -Config debug
   pwsh -File scripts/build-chromium.ps1 -ChromiumRoot D:\cr\src -DepotTools D:\cr\depot_tools -Config release
   pwsh -File scripts/run-chromium.ps1 -ExePath D:\cr\src\out\Release\chrome.exe
   node scripts/benchmark-m1.cjs --exe D:\cr\src\out\Release\chrome.exe --label cr-baseline-release
   ```

## An toàn dữ liệu

- Mọi script chạy trình duyệt luôn ép `--user-data-dir` riêng trong `PROJECT_ROOT/.runtime/user-data/...`, tuyệt đối không chạm profile Chrome/Cốc Cốc/Edge/Banana đang chạy.
- Không tự đóng tiến trình trình duyệt hiện có của người dùng.
