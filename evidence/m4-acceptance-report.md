# Nghiệm thu M4 — MCP, Toàn quyền, CDP gốc & Lắng nghe Request

- **Ngày:** 2026-12-31
- **Nền tảng:** Upstream Chromium `159.0.8154.113` (`D:\cr\src`, nhánh `crb/159-m3`)
- **Binary:** `D:\cr\src\out\Release\chrome.exe`
- **MCP Server:** `mcp/server.mjs` (Node.js thuần, JSON-RPC 2.0 over stdio, **30 tool**)

## Hạng mục đã hoàn thiện & xác minh

| Hạng mục | Trạng thái | Bằng chứng |
|---|---|---|
| Mặc định tắt (0 cổng, 0 thread, không có file khóa) | PASS | `defaultOffNoLockfile: true`, `disableRemovesLockfile: true` |
| Xác thực Bearer 64-hex & chặn CSRF `Origin` | PASS | `401` khi sai token, `403` khi có `Origin` (`authAndCsrfProtection: true`) |
| Giao thức MCP stdio & 30 công cụ (đủ 8 `bab_*`) | PASS | `mcpHandshakeAndTools: true` (`toolCount: 30`, `allBabPresent: true`) |
| Phân quyền theo từng phiên + chế độ `Toàn quyền` | PASS | `shop1` & `create_profile` bị chặn `PERMISSION_DENIED`; `work` được phép khi `full_control: false`; mở toàn bộ khi `full_control: true` |
| Đọc/điền/click/eval DOM trong thế giới cô lập | PASS | `title: "M4 MCP Fixture"`, `evalValue: "clicked:hello-m4"` |
| Lắng nghe network request & đọc thật response body | PASS | `capturedCount: 1`, `status: 200`, `hasExpectedBody: true` (`/api/payload`) |
| Raw CDP, Console log, Screenshot PNG, Cookies, Hibernate | PASS | `cdpEval42: 42`, `hasConsoleWarn: true`, `screenshotIsPng: true`, `cookieRoundTrip: true`, `hibernate: { hibernated: 3, protected_skipped: 1 }` |
| Giao diện `chrome://crb-mcp/` & rà soát hậu trường | PASS | `evidence/m4-mcp-ui.png`, `M4 UI COPY AUDIT`: 0 từ kỹ thuật nội bộ |

## Lưu ý trung thực phạm vi

- Kết nối thật từ `codex` / `antigravity` client ngoài chưa tự động sửa cấu hình đang dùng của bạn; trang `chrome://crb-mcp/` cung cấp sẵn đoạn JSON cấu hình để bạn sao chép khi muốn gắn.
- `bab_translate_text` giữ chế độ cục bộ (không tự gửi nội dung trang riêng ra dịch vụ dịch bên ngoài).
- `STRAY_COUNT=0` (không còn tiến trình `chrome.exe` nào sót lại).
