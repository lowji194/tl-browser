# Nghiệm thu M6 — Tiết kiệm tài nguyên & bảo toàn dữ liệu

- **Ngày:** 2026-12-31
- **Nền tảng:** Upstream Chromium `159.0.8154.113` (`D:\cr\src`, nhánh `crb/159-m3`)
- **Binary:** `D:\cr\src\out\Release\chrome.exe`
- **Cơ chế:** Gọi trực tiếp `TabLifecycleUnitExternal::DiscardTab` gốc của Chromium (không dùng `EmptyWorkingSet`, không tắt sandbox/site isolation)

## Chốt bảo vệ dữ liệu (mặc định bảo thủ)

- Không ngủ đông tab: đang xem (`active`), đã ghim (`pinned`), đang phát âm thanh (`audio`), đang tải (`loading`), đang quay/camera/mic/chia sẻ màn hình (`MediaStreamCaptureIndicator`), có cảnh báo rời trang (`beforeunload`), trang nội bộ (`internal`), tab bật `Giữ thức`, hoặc phát hiện **bản nháp/tệp chưa lưu** (`dirty_form` trong `ISOLATED_WORLD_ID_CHROME_INTERNAL`, lỗi probe thì giữ thức).
- Phân biệt rõ trong UI: `Đang ngủ đông` (discard), `Giữ thức`, `Đánh thức` (kích hoạt tải lại) và `Đang bảo vệ`.

## Số liệu đo thực tế (3 lượt độc lập, 3 phiên cô lập + 1 tab bản nháp)

| Lượt | Private Commit trước | Private Commit sau | Chênh lệch | Tab ngủ đông | Tab bảo vệ | Bản nháp giữ nguyên | Đánh thức |
|---|---|---|---|---|---|---|---|
| 0 | `852,0 MB` | `839,2 MB` | `-12,8 MB` | 3 | 3 | PASS | `7 ms` |
| 1 | `862,2 MB` | `840,3 MB` | `-21,9 MB` | 3 | 3 | PASS | `6 ms` |
| 2 | `859,9 MB` | `845,7 MB` | `-14,2 MB` | 3 | 3 | PASS | `8 ms` |

- **Trung vị Private Commit:** `859,9 MB` → `840,3 MB` (**`-14,2 MB`**).
- **Trung vị độ trễ đánh thức:** **`7 ms`** (chuyển lại tab đã ngủ đông).
- **Ghi chú trung thực:** Working Set (`working_set_mb`) nhích nhẹ `+10,8` đến `+14,0 MB` vì không gọi `EmptyWorkingSet`; số liệu đánh giá dựa trên `Private Commit` thực tế. Khi các tab nằm cùng origin với tab bản nháp, Chromium giữ chung renderer nên không giảm được tiến trình (hành vi đúng của Site Isolation).
- **Bằng chứng hình ảnh:** `evidence/m6-memory-before.png`, `evidence/m6-memory-after.png`.
- **Chưa đo trong lượt này:** Bài tải lớn 5/10 profile × 5 tab và baseline so sánh với bản Chromium nguyên bản chưa chỉnh sửa.
