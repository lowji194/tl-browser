# Nghiệm thu M5 — Giao diện Sáng/Tối, Trang chủ, Chặn QC & Cookie theo phiên

- **Ngày:** 2026-12-31
- **Nền tảng:** Upstream Chromium `159.0.8154.113` (`D:\cr\src`, nhánh `crb/159-m3`)
- **Binary:** `D:\cr\src\out\Release\chrome.exe`
- **Thương hiệu:** Tạm giữ trung tính qua [brand_config.h](file:///D:/cr/src/chrome/browser/crb_containers/brand_config.h) (đổi tên/màu/logo 1 nơi sau khi chốt tên)

## Hạng mục đã hoàn thiện & xác minh

| Hạng mục | Trạng thái | Bằng chứng |
|---|---|---|
| Chế độ Sáng / Tối / Tự động đồng bộ | PASS | `evidence/m5-home-light.png`, `evidence/m5-home-dark.png` (`data-theme="light"/"dark"`) |
| Trang chủ mới `chrome://crb-home/` (`google.com` + lối tắt) | PASS | 6 lối tắt + nút `+ Thêm` cân 1 hàng, thanh tìm kiếm Google, thêm lối tắt `tileCount: 8` |
| Chặn quảng cáo & tracker gốc `chrome://crb-shield/` | PASS | `ShieldProxyingURLLoaderFactory` chặn `doubleclick.net` (`blockedCount: 1`, `BLOCKED:Failed to fetch`), có công tắc tắt & whitelist |
| Quản lý Cookie cô lập theo phiên `chrome://crb-cookies/` | PASS | `foundInShop1: true`, `leakedToShop2: false`, Xuất/Nhập JSON, Xóa nhanh (`evidence/m5-cookies.png`) |
| Rà soát hậu trường UI M5 | PASS | 0 chuỗi kỹ thuật nội bộ hiển thị cho người dùng cuối |

## Phạm vi chưa gộp trong M5 (giữ sạch & trung thực)

- Chưa đổi tên thương hiệu/logo cửa sổ hay ghi đè New Tab mặc định của Chromium (chờ bạn chốt tên/logo).
- Chưa tích hợp dịch trực tuyến tự động gửi nội dung trang hoặc bộ tải media ngoài phạm vi hợp lệ.
- `STRAY_COUNT=0` (không còn tiến trình `chrome.exe` nào sót lại).
