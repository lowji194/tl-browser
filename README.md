<p align="center">
  <img src="assets/branding/tl-browser-icon-128.png" alt="TL Browser Logo" width="84" height="84">
</p>

<h1 align="center">TL Browser</h1>

<p align="center">
  <strong>Personalized Windows x64 browser built on Chromium 159 — fast, isolated, and private</strong><br>
  Multi-session isolation, smart HTTP/SOCKS5 proxies, one-click HttpOnly cookie copy, native speed chip, 100% built-in ad blocking, and end-to-end encrypted sync.
</p>

<p align="center">
  <a href="https://github.com/lowji194/tl-browser/releases"><img src="https://img.shields.io/badge/Version-v1.0.0--m159-1d4ed8?style=flat-square" alt="Version"></a>
  <a href="#ad-blocking-test"><img src="https://img.shields.io/badge/Adblock-100%25%20(130%2F130)-10b981?style=flat-square" alt="Adblock 100%"></a>
  <a href="#key-features"><img src="https://img.shields.io/badge/Base-Chromium%20159-0284c7?style=flat-square" alt="Chromium 159"></a>
  <a href="#key-features"><img src="https://img.shields.io/badge/OS-Windows%2010%20%2F%2011%20x64-0891b2?style=flat-square" alt="Windows 10/11 x64"></a>
  <a href="README.vi.md"><img src="https://img.shields.io/badge/Locale-EN%20%7C%20VI-6366f1?style=flat-square" alt="EN | VI"></a>
</p>

<p align="center">
  <b>English</b> | <a href="README.vi.md">Tiếng Việt</a>
</p>

<p align="center">
  <a href="https://theloi.dev/tl-browser/">Website</a> |
  <a href="https://github.com/lowji194/tl-browser/releases/latest/download/TLBrowserSetup.exe">Download Setup</a> |
  <a href="#interactive-feature-tour">Feature Tour</a> |
  <a href="#key-features">Features</a> |
  <a href="#ad-blocking-test">Ad Blocking</a> |
  <a href="#screenshots">Screenshots</a> |
  <a href="https://theloi.io.vn/">theloi.io.vn</a> |
  <a href="https://theloi.dev/">theloi.dev</a> |
  <a href="https://www.facebook.com/lowji194/">Facebook</a>
</p>

---

<p align="center">
  <img src="assets/screenshots/hero-mockup.png" alt="TL Browser — Overview" width="100%">
</p>

---

## Interactive Feature Tour

<p align="center">
  <img src="assets/screenshots/tl-browser-showcase.gif" alt="TL Browser — Animated Feature Showcase" width="100%">
  <br>
  <sub>Animated tour of Home, Multi-Session, Proxy Manager, 100% Ad Blocking, Native Speed &amp; Cookie Copy, Privacy &amp; E2EE Sync · <a href="assets/screenshots/tl-browser-demo.mp4">Watch HD MP4 (0.9 MB)</a></sub>
</p>

---

## Key Features

- **Isolated Multi-Session (`chrome://tl-sessions/`):** keep cookies and sign-ins completely separated across work, store, or personal sessions. Supports domain grouping, auto-open rules, automation workflows, and themed deletion confirmation modals. New profiles start completely clean.
- **Smart Proxy Manager (`chrome://tl-proxy/`):** manage multiple HTTP, HTTPS, and SOCKS5 proxies with instant auto-detection for `ip:port:user:pass` and `user:pass@host:port`. Assign proxies globally or per session, filter by status (`All` / `Active` / `Error`), and inspect exit IP, country, and latency.
- **One-Click Cookie Copy:** built right into the address bar's *Cookies and site data* popover — copy either the raw `name=value; ...` header or a full JSON array (including `HttpOnly`, `Secure`, `SameSite`, and expiry) scoped to the active session.
- **Native Page Load Speed Chip:** lightweight address-bar chip color-coded for fast/medium/slow loads with zero JavaScript injection into websites. Click it to view `Load complete`, `DOMContentLoaded`, the tab's last 5 loads, and a one-click hard reload (`Ctrl+F5`).
- **Built-in Ad & Tracker Blocking:** ships with **Origin uBlock Pro** and privacy guards active out of the box — verified at **100% (130 / 130 blocked)** on `adblock.turtlecute.org`.
- **Privacy & Web Utilities (`chrome://tl-shield/`):** block Facebook Pixel, send GPC/DNT signals, guard against clickjacking, hide Messenger/Facebook seen & typing indicators and suggested posts, unlock right-click & text selection, and automatically format JSON (VI/EN).
- **Smart Right Sidebar (`chrome://tl-sidebar/`):** keep Zalo, YouTube, ChatGPT, Messenger, Facebook, Telegram, and custom web apps a click away with mobile-first rendering, a spacious default width (500 px), and real live favicons.
- **End-to-End Encrypted Sync (`chrome://tl-sync/`):** sync settings, home shortcuts, sidebar sites, sessions, proxies, bookmarks, extensions, and domain extension profiles via Google Drive or GitHub Gist (AES-256-GCM). Automatically reflects your synced display name and avatar on the profile picker.
- **Built-in Productivity Suite:** per-session Cookie Manager (`chrome://tl-cookies/`), Memory & Tab Manager (`chrome://tl-memory/`), multi-threaded Downloads (`chrome://tl-downloads/`), MCP automation bridge (`chrome://tl-mcp/`), plus bundled **Fast Video Downloader** and **Smart PiP**.
- **Consistent Light / Dark Theme & Bilingual UI:** styled around the TheLoi Studio aesthetic with subtle hover elevation and full support for English (`en-US`) and Vietnamese (`vi`).

---

## Ad Blocking Test

Tested on a fresh **TL Browser** profile with default built-in settings at [adblock.turtlecute.org](https://adblock.turtlecute.org/): **130 / 130 blocked (100%)**, **0 not blocked**.

<p align="center">
  <img src="assets/screenshots/adblock-test.png" alt="TL Browser — 100% Ad Blocker Test (130/130 blocked)" width="88%">
</p>

---

## Screenshots

### Home Page (Light Mode)

<p align="center">
  <img src="assets/screenshots/home-light.png" alt="TL Browser Home (Light Mode)" width="100%">
</p>

### Session Manager & Proxy Manager

<table>
  <tr>
    <td width="50%" valign="top" align="center">
      <img src="assets/screenshots/sessions-light.png" alt="Session Manager" width="100%"><br>
      <sub><b>Session Manager</b> — isolated cookies, rules &amp; delete confirmation</sub>
    </td>
    <td width="50%" valign="top" align="center">
      <img src="assets/screenshots/proxy-dark.png" alt="Proxy Manager" width="100%"><br>
      <sub><b>Proxy Manager</b> — multi-proxy list, status filters &amp; latency probes</sub>
    </td>
  </tr>
</table>

### Address Bar: Load Speed Chip & One-Click Cookie Copy

<table>
  <tr>
    <td width="50%" valign="top" align="center">
      <img src="assets/screenshots/load-speed-bubble.png" alt="Native load speed chip" width="100%"><br>
      <sub><b>Load Speed Chip</b> — native timing, last 5 loads &amp; Ctrl+F5</sub>
    </td>
    <td width="50%" valign="top" align="center">
      <img src="assets/screenshots/copy-cookies-menu.png" alt="Copy site cookies popover" width="100%"><br>
      <sub><b>One-Click Cookie Copy</b> — Header &amp; JSON (including HttpOnly)</sub>
    </td>
  </tr>
</table>

### Privacy Utilities & E2EE Sync

<table>
  <tr>
    <td width="48%" valign="top" align="center">
      <img src="assets/screenshots/shield-dark.png" alt="Privacy & Utilities" width="100%"><br>
      <sub><b>Privacy &amp; Utilities</b> — anti-tracking &amp; web helpers</sub>
    </td>
    <td width="52%" valign="top" align="center">
      <img src="assets/screenshots/sync-light.png" alt="Account & Sync" width="100%"><br>
      <sub><b>Account &amp; Sync</b> — Google Drive / GitHub Gist E2EE sync</sub>
    </td>
  </tr>
</table>

---

## Author

<p>
  Created and maintained by <strong>Nguyễn Lợi</strong> ·
  <a href="https://theloi.io.vn/">theloi.io.vn</a> ·
  <a href="https://theloi.dev/">theloi.dev</a> ·
  <a href="https://www.facebook.com/lowji194/">Facebook</a>
</p>
