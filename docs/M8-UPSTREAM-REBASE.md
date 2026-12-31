# M8 — Bảo trì upstream & Quy trình Rebase Chromium

## 1. Mốc nền hiện tại
- **Chromium pinned tag:** `159.0.8154.113`
- **Base commit (`D:\cr\src`):** `d5259508ce2741a8a95a777bc5322901f84ffbf2`
- **Nhánh phát triển:** `crb/159-m3`
- **Thư mục mã riêng:** `chrome/browser/crb_containers/` (chiếm >95% tổng mã tùy chỉnh)

## 2. Danh sách tệp upstream bị chạm (tối thiểu để dễ rebase)

| Tệp upstream | Mục đích móc nối |
|---|---|
| `chrome/browser/BUILD.gn` | Thêm dep `//chrome/browser/crb_containers` |
| `chrome/browser/chrome_content_browser_client.cc` | 3 dòng gọi `ShieldProxyingURLLoaderFactory::MaybeProxyRequest` |
| `chrome/browser/net/profile_network_context_service.cc` | Áp dụng proxy riêng + danh sách ngoại lệ cho từng phiên cô lập |
| `chrome/browser/ui/navigator/BUILD.gn` & `browser_navigator.cc` | Móc chuyển hướng tự động theo `Quy tắc` |
| `chrome/browser/ui/startup/startup_browser_creator_impl.cc` | Áp proxy chính, theme Sáng/Tối, MCP (mặc định tắt) và khôi phục tab phiên |
| `chrome/browser/ui/tab_ui_helper.cc` | Gắn emoji nhận diện trước tiêu đề tab strip (không sửa DOM) |
| `chrome/browser/ui/views/location_bar/location_bar_view.{h,cc}` | Gắn `SessionChipView` phẳng kiểu GPM |
| `chrome/browser/ui/views/tabs/tab.cc` | Vạch màu 3px trên đỉnh tab phiên |
| `chrome/browser/ui/views/toolbar/toolbar_view.cc` | Gắn 2 nút: `ThemeToolbarButton`, `ProxyToolbarButton` (đã gộp nút phiên vào `SessionChipView`) |
| `chrome/browser/profiles/profile_avatar_icon_util.cc` & `chrome/browser/ui/views/frame/browser_desktop_window_tree_host_win.cc` | Gắn ảnh avatar tròn có viền trắng ở góc trên-phải biểu tượng Taskbar/Alt-Tab kể cả khi chỉ có 1 profile |
| `chrome/browser/ui/webui/chrome_web_ui_configs.cc` | Đăng ký `crb-sessions`, `crb-proxy`, `crb-mcp`, `crb-home`, `crb-shield`, `crb-cookies`, `crb-memory`, `crb-sync` |
| `chrome/browser/search/search.cc` | Tab mới mặc định mở thẳng `chrome://crb-home/` |
| `chrome/browser/ui/views/profiles/profile_menu_view.cc` | Hiển thị tài khoản Google Drive hoặc GitHub đang bật (ảnh đại diện thật) & lối tắt `Trang chủ` trong menu Avatar |
| `chrome/browser/ui/toolbar/app_menu_model.cc` & `chrome/browser/ui/views/app_menu/action_app_menu_manager.cc` | Nhúng chip `Đã đăng nhập`, trạng thái đồng bộ hợp nhất (Google/GitHub), `Trang chủ` và submenu `Công cụ & Tùy chỉnh` (8 trang) vào menu `⋮` |
| `chrome/common/chrome_switches.h` | Cờ CLI kiểm thử `--crb-*` |
| `extensions/browser/extension_prefs.cc` | Đặt mặc định `kBlockExternalExtensions = true` để chặn tiện ích bên thứ ba từ Windows Registry (vd. Yandex Search) |
| `chrome/browser/extensions/component_loader.cc` & `chrome/browser/extensions/component_extensions_allowlist/allowlist.cc` | Tự nạp bất đồng bộ 2 extension tích hợp (`crb_extensions/streamflow` & `smart_pip`) với 2 ID cố định |
| `chrome/browser/resources/settings/people_page/people_page.html.ts` | Xóa hàng `Google services` khỏi menu `chrome://settings` |
| `chrome/browser/resources/downloads/{manager.html.ts,manager.css,toolbar.css,item.css}` | Tối ưu giao diện `chrome://downloads/` phẳng sáng/tối + lối tắt sang `chrome://crb-downloads/` |

## 3. Danh sách Patchset (`patches/`)
1. `0001-feat-m3-MultiSession-parity-emoji-only-tabs-Automati.patch`
2. `0002-feat-m3-remove-default-personal-session-and-add-laye.patch`
3. `0003-feat-m3-1-row-proxy-modes-HTTP-SOCKS5-auth-bridge-IP.patch`
4. `0004-feat-m4-native-MCP-CDP-bridge-live-network-listener-.patch`
5. `0005-feat-m5-neutral-brand-config-Light-Dark-home-native-.patch`
6. `0006-feat-m5-browser-wide-Light-Dark-Auto-theme-via-Theme.patch`
7. `0007-feat-m6-conservative-tab-memory-manager-with-draft-m.patch`
8. `0008-feat-m5-1-click-toolbar-theme-toggle-button-and-live.patch`
9. `0009-feat-sync-E2EE-.crbsync-bundle-and-Chrome-Web-Store-.patch`
10. `0010-feat-sync-s2-HTTPS-E2EE-cloud-sync-client-DPAPI-toke.patch`
11. `0011-feat-sync-ui-Google-Drive-OAuth-PKCE-appDataFolder-e.patch`
12. `0012-feat-sync-unified-Google-GitHub-sync-real-avatars-pa.patch` (thêm `github_gist_sync.{h,cc}`, tải ảnh đại diện thật Google/GitHub, chọn 1 trong 2, nhúng `Desktop client 1` Client ID trong `brand_config.h`, bỏ mật khẩu lưu & 2 ô tùy chọn, tự đồng bộ 1 lần/ngày kèm mật khẩu proxy)
13. `0013-feat-ui-sync-auto-close-OAuth-callback-tab-and-merge.patch` (tự đóng tab callback sau đăng nhập Google thành công, gộp biểu tượng/chấm màu phiên, `Alt+T` và auto-snapshot vào thẳng `SessionChipView`, bỏ nút trùng `ContainerToolbarButton` trên thanh công cụ)
14. `0014-feat-ui-sync-show-profile-avatar-badge-on-taskbar-ic.patch` (hiển thị ảnh avatar tròn viền trắng góc trên-phải biểu tượng Taskbar/Alt-Tab kể cả 1 profile, cập nhật Desktop Client ID `CRBrowser Desktop Sync`)
15. `0015-feat-sync-home-GitHub-Device-Flow-auto-close-tab-off.patch` (GitHub OAuth Device Flow tự mở/tự đóng tab không cần dán token/secret, logo SVG chính thức Google Drive & GitHub, tự lấy favicon & tên trang cho lối tắt `crb-home`, bỏ ô Emoji)
16. `0016-feat-ui-sync-flat-browser-UI-with-colored-icon-butto.patch` (giao diện trình duyệt phẳng sắc nét bỏ hoàn toàn pastel/kính mờ, button phân màu + icon SVG riêng, dọn sạch câu chữ hậu trường, gắn `Ov23linmjnBWUuzdj9J1` cho GitHub Device Flow, mật khẩu E2EE riêng cho Google Drive & GitHub, chip mặc định ưu tiên tên profile khi chưa đăng nhập đồng bộ)
17. `0017-feat-ui-semantic-accent-colors-for-cards-stats-secti.patch` (bổ sung màu nhấn phân cấp cho card, ô thống kê, section header, checkbox đang chọn, vòng avatar trạng thái và quick pills Trang chủ)
18. `0018-feat-cookies-sync-group-cookies-by-platform-with-ded.patch` (nhóm cookie theo nền tảng eTLD+1 kèm gộp trùng & hiển thị chuỗi `key=value; ...`, favicon/logo thương hiệu, sao chép & dán nhanh header thay Xuất/Nhập tệp; yêu cầu nhập mật khẩu bảo vệ trước khi chọn Google Drive/GitHub; gộp `Giao diện & Trang chủ` vào `Cài đặt trình duyệt`; sửa icon đồng bộ tiêu đề cân đối)
19. `0019-fix-extensions-block-third-party-external-registry-e.patch` (đặt mặc định `kBlockExternalExtensions = true` trong `extension_prefs.cc` để không tự nạp tiện ích bên thứ ba từ Windows Registry)
20. `0020-feat-downloads-ext-IDM-multi-connection-downloader-r.patch` (tích hợp `multi_downloader.{h,cc}` & `chrome://crb-downloads/` tự tối ưu tối đa 16 luồng, nút màu + icon SVG riêng, tải tiếp `.crbpart`/`state.json`; thiết kế lại `chrome://downloads/`; xóa `Google services` khỏi `chrome://settings`; tự nạp built-in `streamflow` & `smart_pip`)
21. `0021-feat-ui-unified-card-headers-and-remove-per-page-the.patch` (bỏ nút chuyển trang thừa & cụm Sáng/Tối khỏi toàn bộ 8 trang công cụ — tự theo giao diện trình duyệt; bọc tiêu đề vào header bar phẳng có khung icon bo tròn, vạch màu và phụ đề)
22. `0022-feat-downloads-replace-chrome-downloads-directly-wit.patch` (thay thế trực tiếp `chrome://downloads/` và `Ctrl+J` bằng trình tải đa luồng hợp nhất, gộp lịch sử tải thường qua `DownloadManager`, bỏ mục trùng menu `⋮`, trỏ quick pill & `streamflow` thẳng về `chrome://downloads/`)
23. `0023-fix-downloads-live-400ms-updates-for-native-Download.patch` (thêm `live_timer_` 400 ms tự cập nhật tiến độ & chốt **Hoàn tất** cho cả tải thường mà không cần F5; sửa nhãn `Tải trực tiếp` gọn gàng)

## 4. Quy trình nâng phiên bản Chromium mới
1. **Sao lưu dữ liệu:** Chạy `scripts/snapshot-profile.ps1 -Mode backup`.
2. **Fetch tag mới & tạo nhánh:** `git fetch origin tag <new-tag> && git checkout -b crb/<new-ver> <new-tag> && gclient sync -D`.
3. **Áp patch tuần tự:** `git am patches/000*.patch` (nếu xung đột thường chỉ nằm ở 1–2 dòng `#include` trong các tệp upstream ở bảng mục 2).
4. **Build release:** `scripts/build-chromium.ps1 -Config release -Target chrome`.
5. **Chạy trọn bộ hồi quy:**
   - `verify-m2-containers.cjs` (7/7)
   - `verify-m3-complete.cjs` (7/7)
   - `verify-automation.cjs` (5/5)
   - `verify-separated-proxy.cjs` (3/3)
   - `verify-default-logo.cjs` (3/3)
   - `verify-m4-mcp.cjs` (9/9)
   - `verify-m5.cjs` (3/3)
   - `verify-m6.cjs` (3/3 lượt)
6. **Kiểm tra đặc biệt khi nâng bản:** Xác nhận lại `DevToolsAgentHost::GetOrCreateFor` (M4), `ThemeService::SetBrowserColorScheme` (M5), `TabLifecycleUnitExternal::DiscardTab` (M6) và `StoragePartition::ClearData` (M3).
