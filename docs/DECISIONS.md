# Nhật ký quyết định kiến trúc (`DECISIONS.md`)

| Mã | Ngày | Quyết định | Lý do | Trạng thái |
|---|---|---|---|---|
| ADR-001 | 2026-12-31 | Dùng Chromium đầy đủ (`//chrome`) làm nền, không dùng `content_shell` hay WebView2/Electron/CEF | Cần đầy đủ extension, sandbox, site isolation, autofill, quản lý profile và đường cập nhật bảo mật lâu dài | Chốt |
| ADR-002 | 2026-12-31 | Ghim Chromium tag `159.0.8154.113` (`d5259508ce2741a8a95a777bc5322901f84ffbf2`) | Đây là bản Stable Windows mới nhất từ ChromiumDash và trùng chính xác phiên bản Google Chrome đang cài trên máy để đối chứng baseline | Chốt |
| ADR-003 | 2026-12-31 | Dùng tên kỹ thuật tạm `CRBrowser`, giữ UI upstream ở M1–M2 | Chưa có tên thương hiệu/phong cách cuối cùng được duyệt | Chốt |
| ADR-004 | 2026-12-31 | Đặt `PROJECT_ROOT` tại `C:\Users\Admin\.gemini\antigravity\scratch\cr-browser`; đề xuất `CHROMIUM_ROOT` tại `D:\cr\src` (SSD SATA trống 287,7 GiB), `E:\cr-backups` (HDD trống 766 GiB) cho backup | `C:` là NVMe nhanh nhưng chỉ còn 259 GiB (chật khi chứa cả checkout + debug + release); `E:` là HDD quá chậm cho biên dịch Chromium; `D:` là SSD cân bằng dung lượng và tốc độ | Chờ duyệt ổ đĩa |
| ADR-005 | 2026-12-31 | Không port cơ chế ngủ `webview = None` của Banana | Phép đo lịch sử chứng minh mất nội dung form chưa lưu sau ngủ/đánh thức | Chốt |
| ADR-006 | 2026-12-31 | Không dùng `EmptyWorkingSet` để tuyên bố giải phóng bộ nhớ cấp phát | Working set trim chỉ đẩy trang ra standby/pagefile, private commit không giảm tương ứng | Chốt |
| ADR-007 | 2026-12-31 | Giữ `adblock-rust` (MPL-2.0) là tùy chọn đánh giá riêng ở M5, không gắn cứng ở M1–M2 | Cần tách rõ ranh giới giấy phép MPL-2.0 và kiểm chứng chi phí FFI/IPC so với tích hợp filter native C++ | Mở |
| ADR-008 | 2026-12-31 | Tách `DEPOT_TOOLS_WIN_TOOLCHAIN=0` và `vs2026_install` ở cấp script dự án thay vì sửa global env khi chưa cần | Dễ kiểm soát, tái lập và hoàn tác; đúng theo `docs/windows_build_instructions.md` của Chromium 159 | Chốt |
| ADR-009 | 2026-12-31 | Chuyển kiến trúc M2 sang **Container native trên 1 `Profile`, 1 thanh tab (`crb_containers` + `SiteInstance::CreateForFixedStoragePartition`)** thay cho Win32 host đa `Profile*` (`crb/159-m2`) | Khớp chính xác trải nghiệm người dùng yêu cầu (giống Banana Browser / `MultiSession`), tách thật cookie/localStorage/IndexedDB/`ServiceWorker`/proxy ở tầng C++ mà không cần chặn `ServiceWorker` hay monkey-patch JS | Chốt |
