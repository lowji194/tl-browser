# Đặc tả sản phẩm (`PRODUCT.md`)

- **Tên tạm kỹ thuật:** `CRBrowser` (chưa chốt tên thương hiệu/logo/phong cách cuối cùng).
- **Nền tảng ưu tiên:** Windows x64. macOS/Linux và đồng bộ đám mây nằm ngoài phạm vi bản Windows ổn định đầu tiên.
- **Mục tiêu cốt lõi:**
  1. Trình duyệt hằng ngày xây trên **Chromium đầy đủ (`//chrome`)**, hỗ trợ tiện ích Chrome cần dùng.
  2. Tách và port chọn lọc tính năng phù hợp từ **Banana Browser** (profile/workspace, proxy, MCP, trang chủ, chặn quảng cáo, dịch, tải tệp).
  3. Nhiều tài khoản Facebook/Zalo/website khác với dữ liệu và proxy cô lập theo profile; mục tiêu trải nghiệm là **nhiều profile trong một cửa sổ**.
  4. Giao diện MCP cho Codex và Antigravity với quyền kiểm soát theo profile/site/hành động; mặc định tắt.
  5. Cá nhân hóa thương hiệu, trang chủ, phím tắt, bộ trang sau khi nền M1–M2 đạt.
  6. Tối ưu RAM/CPU dựa trên đo lường thực tế, **ưu tiên bảo vệ bản nháp, phiên đăng nhập, cuộc gọi, upload/download và công việc nền**.
  7. Kênh cập nhật, bộ cài, xác thực chữ ký gói, sao lưu/khôi phục và quy trình nâng cấp upstream riêng.
