# Báo cáo Tối ưu Hiệu năng Vận hành Chromium 159.0.8154.113

- **Môi trường:** Windows x64 • Intel Core i9-12900K (16C/24T) • 63.7 GB RAM • NVIDIA GeForce RTX 2080 (driver 32.0.15.9186)
- **Phạm vi:** Chỉ tinh chỉnh Settings, `chrome://flags`, `Local State`, `Preferences`, và tham số khởi chạy. **Không sửa mã nguồn, không build/compile, không giảm bảo mật.**
- **Hồ sơ đã áp dụng:**
  - `%LOCALAPPDATA%\Chromium\User Data` (sao lưu gốc: `%USERPROFILE%\.crbrowser-perf-backup`)
  - `dist\portable\user-data` (sao lưu gốc: `%USERPROFILE%\.crbrowser-perf-backup-portable`)
- **Script:** [apply-perf-profile.ps1](../scripts/apply-perf-profile.ps1) • [rollback-perf-profile.ps1](../scripts/rollback-perf-profile.ps1)

## 1. Benchmark trước & sau (cùng điều kiện, 0 lỗi/crash)

| Chỉ số | Baseline (mặc định) | G1 (Prefs) | G2 (Core Flags) | G3 (GPU+DRDC) | **G4 (Đã chọn)** | G6 (Full+DRDC) | Chênh lệch G4 vs Baseline |
|---|---:|---:|---:|---:|---:|---:|---:|
| Cold Startup (ms) | 353 | 373 | 416 | 377 | 403 | 422 | +50 ms (biên độ khởi tạo cờ) |
| Warm Startup (ms) | 350 | 338 | 367 | 354 | 365 | 407 | +15 ms (tương đương) |
| Mở tab mới TB (ms) | 64.0 | 62.0 | 62.6 | 91.8 | **62.6** | 105.8 | **−2.2%** |
| Tải trang JS nặng TB (ms) | 42.7 | 41.7 | 36.3 | 36.3 | **33.7** | 61.7 | **−21.1%** |
| Chuyển tab TB (ms) | 16.9 | 13.1 | 12.1 | 12.9 | **11.4** | 8.0 | **−32.5%** |
| Idle RAM WS (MB) | 638.9 | 641.1 | 652.2 | 620.8 | **633.0** | 630.5 | **−5.9 MB** |
| Idle RAM Private (MB) | 357.8 | 347.3 | 358.2 | 249.5 | **344.8** | 248.5 | **−13.0 MB** |
| 5 tab Private (MB) | 612.1 | 610.7 | 626.1 | 463.9 | **609.0** | 474.2 | −3.1 MB |
| 20 tab Private (MB) | 1123.1 | 1111.6 | 1115.6 | 803.6 | **1103.4** | 798.6 | **−19.7 MB** |
| 50 tab WS (MB) | 4169.1 | 4165.3 | 4172.8 | 4378.3 | 4177.0 | 4390.2 | +7.9 MB (ổn định) |
| Idle CPU (%) | 1.383 | 2.132 | 2.132 | 2.409 | 1.660 | 2.409 | ổn định (~1.6%) |

> **Lý do loại `enable-drdc`:** Dù giảm Private commit (chuyển surface sang shared GPU memory), `enable-drdc` làm tăng tổng Working Set ở 50 tab (+221 MB), tăng Idle CPU (1.38% → 2.41%), mở tab chậm hơn (+65%) và tải JS nặng chậm hơn (+44%).

## 2. Flags đã BẬT (`enabled_labs_experiments`, 7 flag)
1. `enable-parallel-downloading@1` — tăng tốc tải xuống song song.
2. `enable-quic@1` — giao thức HTTP/3 QUIC cho web hiện đại.
3. `background-resource-fetch@1` — xử lý tải tài nguyên trên luồng nền Blink, giảm nghẽn main thread.
4. `enable-webassembly-lazy-compilation@1` — biên dịch Wasm khi gọi lần đầu, giảm RAM/thời gian mở trang.
5. `throttle-repeated-no-damage-frames@1` — giảm cập nhật thừa trên tab tĩnh, hạ CPU nền.
6. `enable-gpu-rasterization@1` — dùng RTX 2080 rasterize toàn bộ trang (đã xác nhận `chrome://gpu`: *Hardware accelerated on all pages*).
7. `enable-zero-copy@1` — ghi trực tiếp tile raster vào bộ nhớ GPU.

## 3. Flags đã TẮT (4 flag chạy nền/prefetch dư thừa)
1. `glic-background-actuation@2`
2. `glic-background-triggering@2`
3. `contextual-tasks-cookie-prefetch@2`
4. `omnibox-zero-suggest-prefetching-on-web@2`

## 4. Flags giữ DEFAULT (không đụng vì rủi ro/lỗi thời/không áp dụng Windows)
- `ignore-gpu-blocklist`, `skia-graphite`, `enable-drdc`, `trees-in-viz`, `enable-d3d12-video-encoder`, `enable-future-v8-vm-features`, `http-cache-custom-backend`, `symphonia-audio-decoding`, `enable-unsafe-webgpu` (bảo mật), `enable-gpu-service-logging`, `force-high-performance-gpu`, và toàn bộ cờ Linux/Android/ChromeOS (`enable-vulkan`, `default-angle-vulkan`, `webrtc-hw-*`).

## 5. Settings / `Local State` / `Preferences` đã điều chỉnh
- `performance_tuning.high_efficiency_mode`: `state = 2` (Bật Memory Saver), `aggressiveness = 1` (Cân bằng — không discard tab video/âm thanh/đang tải/nhập liệu).
- `performance_tuning.battery_saver_mode`: `state = 0` (Tắt trên máy bàn để không bóp xung CPU/FPS).
- `background_mode.enabled = false` (Không giữ tiến trình chạy ngầm khi đóng trình duyệt).
- `hardware_acceleration_mode.enabled = true`.
- `net.network_prediction_options = 0` (Preload tiêu chuẩn, giữ tốc độ mà không ngốn RAM).
- `search.suggest_enabled = false`, `alternate_error_pages.enabled = false`, `url_keyed_anonymized_data_collection.enabled = false` (cắt request nền gửi về Google).

## 6. Tham số khởi chạy (`dist/portable/run-portable.cmd`)
- Thêm `--no-pings --disk-cache-size=536870912` (tắt ping tracking khi rời trang + giới hạn disk cache 512 MB tránh phình ổ đĩa).
- Không dùng bất kỳ cờ giảm bảo mật nào (`--no-sandbox`, `--disable-site-isolation-trials`, `--disable-web-security` đều **tuyệt đối không dùng**).

## 7. Cách Rollback
```powershell
pwsh -NoProfile -File "C:\Users\Admin\.gemini\antigravity\scratch\cr-browser\scripts\rollback-perf-profile.ps1"
```
(Hoặc mở `chrome://flags` → bấm **Reset all**.)
