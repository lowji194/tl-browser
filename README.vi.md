<p align="center">
  <img src="assets/branding/tl-browser-icon-128.png" alt="TL Browser Logo" width="84" height="84">
</p>

<h1 align="center">TL Browser</h1>

<p align="center">
  <strong>Trình duyệt Windows x64 cá nhân hóa trên nền Chromium 159 — nhanh, cô lập &amp; riêng tư</strong><br>
  Đa phiên tách biệt, Proxy HTTP/SOCKS5 thông minh, sao chép Cookie HttpOnly 1 chạm, chip tốc độ native, chặn quảng cáo 100% và đồng bộ mã hóa E2EE.
</p>

<p align="center">
  <a href="https://github.com/lowji194/tl-browser/releases"><img src="https://img.shields.io/badge/Phi%C3%AAn%20b%E1%BA%A3n-v1.0.0--m159-1d4ed8?style=flat-square" alt="Phiên bản"></a>
  <a href="#kiểm-thử-chặn-quảng-cáo"><img src="https://img.shields.io/badge/Ch%E1%BA%B7n%20qu%E1%BA%A3ng%20c%C3%A1o-100%25%20(130%2F130)-10b981?style=flat-square" alt="Chặn quảng cáo 100%"></a>
  <a href="#điểm-nổi-bật"><img src="https://img.shields.io/badge/Nh%C3%A2n-Chromium%20159-0284c7?style=flat-square" alt="Chromium 159"></a>
  <a href="#điểm-nổi-bật"><img src="https://img.shields.io/badge/H%C4%90H-Windows%2010%20%2F%2011%20x64-0891b2?style=flat-square" alt="Windows 10/11 x64"></a>
  <a href="README.md"><img src="https://img.shields.io/badge/Ng%C3%B4n%20ng%E1%BB%AF-VI%20%7C%20EN-6366f1?style=flat-square" alt="VI | EN"></a>
</p>

<p align="center">
  <a href="README.md">English</a> | <b>Tiếng Việt</b>
</p>

<p align="center">
  <a href="https://theloi.dev/tl-browser/">Trang tải</a> |
  <a href="https://github.com/lowji194/tl-browser/releases/latest/download/TLBrowserSetup.exe">Tải bộ cài</a> |
  <a href="#giới-thiệu-nhanh-ảnh-động--video">Ảnh động &amp; Video</a> |
  <a href="#điểm-nổi-bật">Tính năng</a> |
  <a href="#kiểm-thử-chặn-quảng-cáo">Chặn quảng cáo</a> |
  <a href="#ảnh-chụp-giao-diện">Ảnh chụp</a> |
  <a href="https://theloi.io.vn/">theloi.io.vn</a> |
  <a href="https://theloi.dev/">theloi.dev</a> |
  <a href="https://www.facebook.com/lowji194/">Facebook</a>
</p>

---

<p align="center">
  <img src="assets/screenshots/hero-mockup.png" alt="TL Browser — Tổng quan giao diện" width="100%">
</p>

---

## Giới thiệu nhanh (Ảnh động & Video)

<p align="center">
  <img src="assets/screenshots/tl-browser-showcase.gif" alt="TL Browser — Ảnh động giới thiệu tính năng" width="100%">
  <br>
  <sub>Trình diễn Trang chủ, Đa phiên, Proxy, Chặn quảng cáo 100%, Tốc độ tải &amp; Cookie 1 chạm, Quyền riêng tư &amp; Đồng bộ E2EE · <a href="assets/screenshots/tl-browser-demo.mp4">Xem video HD MP4 (0.9 MB)</a></sub>
</p>

---

## Điểm nổi bật

- **Đa phiên cô lập (`chrome://tl-sessions/`):** tách riêng cookie và đăng nhập theo từng phiên công việc, nhóm theo tên miền, hỗ trợ quy tắc tự mở, kịch bản tự động và modal xác nhận trước khi xóa phiên. Hồ sơ mới luôn khởi tạo sạch sẽ.
- **Quản lý Proxy thông minh (`chrome://tl-proxy/`):** hỗ trợ nhiều máy chủ HTTP/HTTPS/SOCKS5, tự nhận diện nhanh định dạng `ip:port:user:pass` và `user:pass@host:port`, gán riêng cho hồ sơ chính hoặc từng phiên, lọc theo trạng thái (`Tất cả` / `Hoạt động` / `Lỗi`) kèm đo ping và quốc gia.
- **Sao chép Cookie 1 chạm:** ngay trong mục *Cookie và dữ liệu trang web* ở thanh địa chỉ có sẵn 2 nút **Sao chép Cookie trang này** (`name=value; ...`) và **Sao chép Cookie (JSON)** bao gồm cả cookie `HttpOnly` theo đúng phiên hiện tại.
- **Chip tốc độ tải trang native:** gọn nhẹ ngay trên thanh địa chỉ, đổi màu theo ngưỡng nhanh/vừa/chậm mà không chèn JS vào trang web. Bấm vào để xem `Tải hoàn tất`, `DOMContentLoaded`, 5 lần tải gần nhất của tab và nút tải lại cứng (`Ctrl+F5`).
- **Chặn quảng cáo & theo dõi tích hợp:** đi kèm **Origin uBlock Pro** và các lớp bảo vệ bật sẵn — đạt **100% (130 / 130 bị chặn)** trên bài kiểm tra `adblock.turtlecute.org`.
- **Quyền riêng tư & Tiện ích duyệt web (`chrome://tl-shield/`):** chặn Facebook Pixel, gửi tín hiệu GPC/DNT, chống clickjacking, ẩn trạng thái "đã xem" / "đang nhập..." / gợi ý Facebook, mở khóa chuột phải & sao chép, tự định dạng JSON (hỗ trợ Tiếng Việt & Tiếng Anh).
- **Thanh bên phải linh hoạt (`chrome://tl-sidebar/`):** mở nhanh Zalo, YouTube, ChatGPT, Messenger, Facebook, Telegram..., ưu tiên hiển thị mobile, mặc định rộng 500 px và tự tải favicon thật trực tiếp.
- **Đồng bộ mã hóa đầu cuối (`chrome://tl-sync/`):** sao lưu và đồng bộ giữa nhiều thiết bị qua Google Drive hoặc GitHub Gist (mã hóa AES-256-GCM), bao gồm cài đặt, trang chủ, thanh bên, phiên, proxy, dấu trang, tiện ích và hồ sơ tiện ích theo tên miền; tự cập nhật tên & ảnh đại diện tài khoản lên màn chọn hồ sơ.
- **Bộ công cụ tích hợp sẵn:** quản lý Cookie theo phiên (`chrome://tl-cookies/`), quản lý bộ nhớ & tab (`chrome://tl-memory/`), tải xuống đa luồng (`chrome://tl-downloads/`), điều khiển tự động qua MCP (`chrome://tl-mcp/`), kèm **Fast Video Downloader** và **Smart PiP**.
- **Giao diện đồng bộ Sáng / Tối & Song ngữ:** thiết kế theo phong cách TheLoi Studio tối giản, hiệu ứng nổi nhẹ khi rê chuột, hỗ trợ đầy đủ Tiếng Việt (`vi`) và Tiếng Anh (`en-US`).

---

## Kiểm thử chặn quảng cáo

Kiểm thử trực tiếp trên hồ sơ trắng mới của **TL Browser** (cấu hình mặc định) tại [adblock.turtlecute.org](https://adblock.turtlecute.org/): **130 / 130 bị chặn (100%)**, **0 bỏ sót**.

<p align="center">
  <img src="assets/screenshots/adblock-test.png" alt="TL Browser — Chặn quảng cáo 100% (130/130)" width="88%">
</p>

---

## Ảnh chụp giao diện

### Trang chủ (Chế độ Sáng)

<p align="center">
  <img src="assets/screenshots/home-light.png" alt="Trang chủ TL Browser chế độ Sáng" width="100%">
</p>

### Quản lý phiên & Quản lý Proxy

<table>
  <tr>
    <td width="48%" valign="top" align="center">
      <img src="assets/screenshots/sessions-light.png" alt="Quản lý phiên" width="100%"><br>
      <sub><b>Quản lý phiên</b> — cô lập cookie, quy tắc &amp; xác nhận xóa</sub>
    </td>
    <td width="52%" valign="top" align="center">
      <img src="assets/screenshots/proxy-dark.png" alt="Quản lý Proxy" width="100%"><br>
      <sub><b>Quản lý Proxy</b> — nhiều proxy, lọc trạng thái &amp; đo ping</sub>
    </td>
  </tr>
</table>

### Thanh địa chỉ: Tốc độ tải trang & Sao chép Cookie 1 chạm

<table>
  <tr>
    <td width="50%" valign="top" align="center">
      <img src="assets/screenshots/load-speed-bubble.png" alt="Chip tốc độ tải trang" width="100%"><br>
      <sub><b>Chip tốc độ tải trang</b> — thống kê native, lịch sử 5 lần tải &amp; Ctrl+F5</sub>
    </td>
    <td width="50%" valign="top" align="center">
      <img src="assets/screenshots/copy-cookies-menu.png" alt="Sao chép Cookie trang này" width="100%"><br>
      <sub><b>Sao chép Cookie trang này</b> — định dạng Header &amp; JSON (gồm HttpOnly)</sub>
    </td>
  </tr>
</table>

### Quyền riêng tư & Đồng bộ

<table>
  <tr>
    <td width="48%" valign="top" align="center">
      <img src="assets/screenshots/shield-dark.png" alt="Quyền riêng tư & Tiện ích" width="100%"><br>
      <sub><b>Quyền riêng tư &amp; Tiện ích</b> — bảo vệ theo dõi &amp; tiện ích web</sub>
    </td>
    <td width="52%" valign="top" align="center">
      <img src="assets/screenshots/sync-light.png" alt="Tài khoản & Đồng bộ" width="100%"><br>
      <sub><b>Tài khoản &amp; Đồng bộ</b> — Google Drive / GitHub Gist mã hóa E2EE</sub>
    </td>
  </tr>
</table>

---

## Tác giả

<p>
  Phát triển và duy trì bởi <strong>Nguyễn Lợi</strong> ·
  <a href="https://theloi.io.vn/">theloi.io.vn</a> ·
  <a href="https://theloi.dev/">theloi.dev</a> ·
  <a href="https://www.facebook.com/lowji194/">Facebook</a>
</p>
