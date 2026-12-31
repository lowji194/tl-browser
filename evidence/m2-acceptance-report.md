# Báo cáo nghiệm thu M2 — Prototype 3 profile trong 1 cửa sổ (`CRBrowser`)

- **Thời điểm:** 2026-12-31T13:21+07:00
- **Nhánh Chromium (`D:\cr\src`):** `crb/159-m2` (nền `159.0.8154.113`, `d5259508ce2741a8a95a777bc5322901f84ffbf2`)
- **Module thêm mới:** `//chrome/browser/ui/views/crb_host/` (`BUILD.gn`, `multi_profile_host_win.h`, `multi_profile_host_win.cc`)
- **Hook tối thiểu trên upstream:** `chrome/common/chrome_switches.h`, `chrome/browser/ui/startup/BUILD.gn`, `chrome/browser/ui/startup/startup_browser_creator.cc` (bypass `ProfilePicker` khi bật cờ), `chrome/browser/ui/startup/startup_browser_creator_impl.cc`
- **Cờ kích hoạt:** `--crb-multi-profile-host` (mặc định tắt, không ảnh hưởng hành vi Chromium nguyên bản)
- **Patchset đã xuất:** `patches/0001-feat-m2-add-crb_host-single-window-3-profile-prototy.patch`

## Kết quả kiểm thử thực tế (`evidence/m2-host-verification.json`, `evidence/m2-functional-tests.json`)

| Hạng mục | Trạng thái | Bằng chứng |
|---|---|---|
| 1 cửa sổ top-level duy nhất | PASS | `single_top_level_window: true`, title `CRBrowser — Multi-Profile Host (3 Hồ sơ)` |
| 3 child `HWND` nhúng trong host | PASS | `all_3_children_parented: true`, `unique_session_ids: 3` |
| Chuyển đổi 3 nút sidebar (`Cá nhân`/`Công việc`/`AI`) | PASS | 3/3 `ok: true`, mỗi lần đúng 1 child visible |
| Ảnh chụp trực quan cửa sổ thật | PASS | `evidence/m2-host-window.png` (sidebar + tabstrip + omnibox + nội dung fixture) |
| Tách cookie / localStorage / IndexedDB cùng origin (`127.0.0.1:19401`) | PASS | 3 `browserContextId` khác nhau, `storageIsolationSameOrigin: true` |
| Extension MV3 fixture (`service_worker`, `content_scripts`, `storage.local`) | PASS | 3 `instanceId` độc lập (`5bd19a`, `4c423d`, `02fa9d`) |
| Popup / `window.opener` (`19401` → `19402`) | PASS | `popupOpener: true` (`popup-ok:19402`) |
| Proxy HTTP riêng profile `ai` (đếm request thật) | PASS | `proxyTrafficWhileOnline: true` (`hitsTo19401: 3`), `personal`/`work` `proxy: null` |
| Proxy fail-closed khi proxy tắt | PASS | `proxyFailClosed: true` (`blocked: 1` với `ERR_PROXY_CONNECTION_FAILED`, `allowed: 2`) |
| Đóng sạch bằng `WM_CLOSE` | PASS | `exited_cleanly_wm_close: true` (`pid=15752` thoát sạch) |
| Restart giữ nguyên tách dữ liệu (bỏ qua `ProfilePicker`) | PASS | `restartPersistenceAndIsolation: true` (giữ nguyên cả 3 bộ cookie/localStorage/IndexedDB) |

## Giới hạn & phần chưa thử trong M2 (chuyển tiếp M3–M5)

- **Giao diện khung con:** hiện còn cụm nút thu nhỏ/phóng to/đóng của `BrowserFrameViewWin` con nằm bên dưới titlebar host (cần ẩn/gộp trong M3/M5 để gọn thẩm mỹ).
- **Chưa thử:** proxy SOCKS5 / HTTP có xác thực user-pass thật và lưu DPAPI; quyền camera/mic/notification phần cứng thật; kiểm tra ownership tải tệp trên download shelf qua UI thật; danh sách extension thực người dùng cần; benchmark RAM/CPU 3 profile M2 so với baseline M1.
