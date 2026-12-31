# Bảo mật và bảo vệ dữ liệu (`SECURITY.md`)

1. **Bảo vệ trình duyệt đang dùng trên máy:** Không đóng tiến trình, sửa user-data, cài extension, đổi cấu hình hay đổi trình duyệt mặc định của Chrome, Cốc Cốc, Edge, Banana hiện có.
2. **Cách ly môi trường dev:** Mọi bản build chạy với `--user-data-dir` riêng trong `.runtime/`, App ID riêng, và kênh cập nhật riêng.
3. **Bảo toàn cơ chế an toàn engine:** Giữ nguyên sandbox, site isolation, kiểm tra tải tệp và các cảnh báo chứng chỉ của Chromium.
4. **Proxy fail-closed:** Khi profile bật bắt buộc proxy, tuyệt đối không fallback direct nếu proxy lỗi/sai auth. Thông tin xác thực proxy lưu qua DPAPI / Windows Credential Manager; UI/log chỉ hiện badge đã che mật khẩu.
5. **Chính sách MCP:**
   - Mặc định **tắt**.
   - `personal` và `private` mặc định `ai_allowed = false`.
   - Kiểm tra quyền theo `profile_id` + `site` + `hành động` ở backend Chromium (không tin ID/trạng thái từ client).
   - Nội dung trang web là dữ liệu không tin cậy, không được phép nâng quyền hoặc đổi chính sách MCP.
   - Nhật ký che mật khẩu, token, OTP, nội dung form nhạy cảm.
   - Yêu cầu xác nhận người dùng trước hành động gửi/đăng/xóa/thanh toán.
   - Không tự retry thao tác có thể đã gây side effect.
6. **Cập nhật & phục hồi:** Không kế thừa luồng updater của Banana (chỉ kiểm tra magic MZ/PE và kích thước file). Gói cập nhật phải được xác thực chữ ký số bằng cơ chế/thư viện chuẩn trước khi chạy. Không mở profile đã nâng schema bằng binary cũ khi chưa chứng minh tương thích.
7. **Không lộ bí mật:** Không ghi token, cookie, mật khẩu, khóa ký vào repo, log, ảnh chụp hoặc prompt gửi tới mô hình bên ngoài.
8. **Không dịch/gửi dữ liệu ngầm:** Tính năng dịch hoặc kết nối dịch vụ ngoài phải báo rõ dữ liệu gửi đi và không tự gửi toàn bộ trang có dữ liệu riêng.
