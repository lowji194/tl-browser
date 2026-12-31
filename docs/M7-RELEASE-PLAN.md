# M7 — Kế hoạch đóng gói Beta, cập nhật & phục hồi

## 1. Đóng gói Portable (đã có script & sẵn sàng chạy)
- Script: `scripts/package-portable.ps1`
- Sao chép tối thiểu binary + DLL/pak/locales cần thiết từ `D:\cr\src\out\Release` vào `dist/portable/`.
- Tạo `run-portable.cmd` trỏ riêng tới `dist/portable/user-data` (không đụng profile Chrome/Edge/Cốc Cốc cá nhân).
- Sinh `manifest-sha256.json` ghi kích thước & SHA-256 của từng tệp để kiểm tra toàn vẹn gói.

## 2. Snapshot & Khôi phục dữ liệu an toàn theo `schema_version`
- Script: `scripts/snapshot-profile.ps1`
- Hỗ trợ `-Mode backup` (lưu `crb_containers.json`, `crb_m5.json`, `crb_session_tabs.json`, `Bookmarks`, `Preferences` + `snapshot-meta.json`) và `-Mode restore`.
- Tự **từ chối khôi phục** nếu `schema_version` của snapshot mới hơn binary đang chạy, và **từ chối ghi đè** nếu có tiến trình `chrome.exe` đang khóa thư mục profile.

## 3. Trạng thái trung thực các hạng mục M7

| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Đóng gói Portable + SHA-256 manifest | READY / TESTED | Không sao chép dữ liệu cá nhân |
| Snapshot & Restore kiểm tra `schema_version` | READY / TESTED | Chặn rollback ngược phiên bản schema |
| Ký số EV/OV Code Signing & bộ cài `.exe`/`.msi` | NOT_RUN | Chờ chốt tên/logo (M5) và chứng thư số |
| Kênh cập nhật tự động có xác thực chữ ký | NOT_RUN | Thiết kế dùng chữ ký chuẩn Ed25519/Authenticode (SHA-256 + magic PE chỉ kiểm tra phụ, không thay chữ ký) |
| Kiểm thử chạy hỗn hợp liên tục 2 giờ | NOT_RUN | Không rút ngắn rồi báo PASS |
| Thử nghiệm Beta thực tế 7 ngày | NOT_RUN | Thực hiện sau khi bạn dùng thử bản portable |
