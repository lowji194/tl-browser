# Backend Đồng bộ Đám mây (Cloudflare Worker + R2)

Máy chủ lưu trữ **chỉ nhận gói mã hóa `.crbsync` (`AES-256-GCM`)**, không bao giờ nhìn thấy dấu trang, cài đặt, mật khẩu proxy hay danh sách phiên dạng rõ.

## Triển khai trong 3 lệnh

```bash
npx wrangler r2 bucket create crbrowser-sync
npx wrangler secret put SYNC_TOKEN
npx wrangler deploy
```

Sau đó mở `chrome://crb-sync/` → mục **Đồng bộ đám mây (đa thiết bị)** → dán URL Worker (`https://crbrowser-sync-worker.<subdomain>.workers.dev`) và `SYNC_TOKEN` → bấm **Lưu cấu hình** → **Đẩy lên mây** / **Kéo về & đồng bộ**.

## Hợp đồng API
- `GET /bundle` (header `Authorization: Bearer <SYNC_TOKEN>`): trả ciphertext + header `ETag`.
- `PUT /bundle` (header `Authorization: Bearer <SYNC_TOKEN>`, tùy chọn `If-Match: <ETag>`): lưu ciphertext; trả `412 Precondition Failed` nếu máy chủ có bản mới hơn.
- `GET /health`: kiểm tra trạng thái.
