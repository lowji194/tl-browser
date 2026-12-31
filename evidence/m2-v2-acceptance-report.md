# Báo cáo nghiệm thu M2-v2 — Container native trên 1 `Profile`, 1 thanh tab (`CRBrowser`)

- **Thời điểm:** 2026-12-31T13:33+07:00
- **Nhánh Chromium (`D:\cr\src`):** `crb/159-m2-containers` (commit `286e8615b1`, nền `159.0.8154.113` `d5259508ce`)
- **Nhánh đối chứng cũ (giữ lại tham khảo):** `crb/159-m2` (`258eacb905` — Win32 host đa `Profile*`)
- **Module mới:** `//chrome/browser/crb_containers/` (`container_registry`, `container_tab_data`, `container_opener`, `container_toolbar_button`)
- **Hook tối thiểu trên upstream:** `chrome_switches.h`, `tab_ui_helper.cc` (badge `[P]/[S1]/[S2]/[W]/[I]` trên UI tab, không đụng `document.title`), `profile_network_context_service.cc` (proxy riêng per-`StoragePartition` fail-closed), `toolbar_view.cc` (nút tròn badge mở menu **Hồ sơ & Session** + **`+ Thêm session mới`**), `startup_browser_creator_impl.cc`
- **Patchset:** `patches/0001-feat-m2-v2-add-native-same-profile-container-tabs-vi.patch`
- **Build tăng dần:** `75.38s` → `D:\cr\src\out\Release\chrome.exe`

## Kết quả kiểm thử thực tế (`evidence/m2-containers-tests.json`, `all_ok: true`)

| Phép thử | Trạng thái | Bằng chứng |
|---|---|---|
| 1 cửa sổ, 1 `Profile`, 1 thanh tab, 4 `StoragePartition` riêng | PASS | `browserContexts: 1`, `tabCount: 4`, `uniquePartitions: 4` |
| Tách cookie / localStorage / IndexedDB cùng origin (`127.0.0.1:19401`) | PASS | `tab-personal`, `tab-shop1`, `tab-shop2`, `tab-private` tách sạch; `domTitleUnmodified: true` |
| `ServiceWorker` chạy thật và cô lập giữa các tab | PASS | `sw-personal`, `sw-shop1`, `sw-shop2` đăng ký & đọc lại riêng biệt (không chặn `ServiceWorker` như extension shim) |
| Popup / `window.opener` (`19401` → `19402`) | PASS | `popupOpener: true` (`popup-ok:19402`) |
| Proxy HTTP riêng cho đúng tab `shop1` (đếm request thật) | PASS | `perContainerProxyOnline: true` (`hitsTo19401: 3`) |
| Proxy fail-closed khi proxy tắt | PASS | `perContainerProxyFailClosed: true` (chỉ `shop1` lỗi `ERR_PROXY_CONNECTION_FAILED`, 3 tab kia `okNav: true`) |
| Ảnh chụp trực quan cửa sổ thật | PASS | `evidence/m2-containers-window.png` (tab `[S1]` xanh lá active + nút tròn `( S1 )` trên toolbar) |

## Giới hạn & bước tiếp theo (M3)

- **UI cần nâng cấp ở M3:** thay popup menu đơn giản bằng bubble panel **Hồ sơ & Proxy** (đổi tên, chọn màu, kéo thả sắp xếp, nút xóa/xóa dữ liệu, cấu hình proxy HTTP/SOCKS5 + mật khẩu DPAPI, badge AI), phím tắt `Alt+T` mở nhanh phiên mới cho site hiện tại, và vẽ icon khiên màu trực tiếp lên tab thay cho chỉ tiền tố `[S1]`.
- **Cần kiểm chứng thêm ở M3:** khôi phục đúng `container_id` của từng tab sau restart/crash; xác minh xóa sạch dữ liệu `private` (`in_memory`) sau khi đóng tab; proxy có xác thực user/pass thật; hành vi `chrome.cookies`/extension trên các `StoragePartition` không mặc định.
