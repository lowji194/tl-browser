# Thông tin Upstream & Toolchain (`UPSTREAM.md`)

## 1. Revision đã ghim

| Thành phần | URL | Tag / Nhánh | Commit |
|---|---|---|---|
| `chromium/src` | `https://chromium.googlesource.com/chromium/src.git` | `refs/tags/159.0.8154.113` (Stable Windows) | `d5259508ce2741a8a95a777bc5322901f84ffbf2` |
| `depot_tools` | `https://chromium.googlesource.com/chromium/tools/depot_tools.git` | `main` (tại 2026-12-31) | `5155865cca5e79641f6f1c731279a428e2aa1b63` |
| `Banana-Browser` | `https://github.com/duongbirken2510/Banana-Browser` | commit khảo sát (v1.0.1) | `e6f4e61b8e84039f6c901b23eac85c417eadd514` |

Các hash component kèm theo (từ ChromiumDash Stable Windows `159.0.8154.113`, branch position `1739869`): xem `configs/pins.json`.

## 2. Yêu cầu toolchain theo đúng revision `d5259508ce2741a8a95a777bc5322901f84ffbf2`

Đã trích trực tiếp từ `docs/windows_build_instructions.md` và `build/vs_toolchain.py` tại commit trên:

- **Visual Studio:** Visual Studio 2026 (`>= 18.0.0`, `VC145`).
  - Máy hiện có: Visual Studio Community 2026 `18.13.12514.329` (`C:\Program Files\Microsoft Visual Studio\18\Community`).
  - Workloads bắt buộc còn **thiếu**: `Microsoft.VisualStudio.Workload.NativeDesktop`, `Microsoft.VisualStudio.Component.VC.ATLMFC` (kèm `--includeRecommended`).
- **Windows 11 SDK:** `10.0.28000.2270` (`SDK_VERSION = '10.0.28000.0'` trong `build/vs_toolchain.py`).
  - Trạng thái máy: **CHƯA CÀI** (`C:\Program Files (x86)\Windows Kits\10\Include` không tồn tại).
- **SDK Debugging Tools for Windows:** `>= 10.0.26100.3323` (bắt buộc cho large-page PDB và `dbghelp.dll` trên SDK `10.0.28000+`).
  - Trạng thái máy: **CHƯA CÀI**.
- **`depot_tools`:** **CHƯA CÀI**.
- **Biến môi trường project:** `DEPOT_TOOLS_WIN_TOOLCHAIN=0`, `vs2026_install=C:\Program Files\Microsoft Visual Studio\18\Community`.
- **NTFS Long Paths:** `LongPathsEnabled` hiện bằng `0` (khuyến nghị bật `1` và đặt `git config core.longpaths true` cục bộ).

## 3. Tài liệu chính thức

- `https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/docs/windows_build_instructions.md`
- `https://chromium.googlesource.com/chromium/src/+/d5259508ce2741a8a95a777bc5322901f84ffbf2/build/vs_toolchain.py`
- `https://chromium.googlesource.com/chromium/src/+/HEAD/content/README.md`

## 4. Chiến lược quản lý nhánh/patchset sau khi checkout

1. Giữ checkout `chromium/src` ở detached tag `159.0.8154.113` (nhánh `upstream/159.0.8154.113`).
2. Tạo nhánh sản phẩm `crb/159-m1` / `crb/159-m2` riêng; mọi chỉnh sửa ngoài `//chrome` đều phải tách commit rõ ràng và ghi vào manifest `patches/`.
3. Khi nâng version Chromium, tạo nhánh mới từ tag upstream mới, cherry-pick/rebase từng patch và chạy lại toàn bộ kiểm thử hồi quy.
