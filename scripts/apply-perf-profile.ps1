param(
  [string]$UserDataDir = "$env:LOCALAPPDATA\TL Browser\User Data",
  [string]$BackupDir = "$env:USERPROFILE\.crbrowser-perf-backup"
)
$ErrorActionPreference = "Stop"

# Refuse to overwrite while Chromium is running on the target profile
$busy = Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object {
  $_.ExecutablePath -like 'D:\cr\src*' -or $_.ExecutablePath -like '*cr-browser*'
}
if ($busy) {
  throw "Vui lòng đóng cửa sổ TL Browser trước khi áp dụng cấu hình."
}

New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $UserDataDir "Default") -Force | Out-Null

$lsPath = Join-Path $UserDataDir "Local State"
$prefPath = Join-Path $UserDataDir "Default\Preferences"

# One-time baseline backup (never overwrite original backup)
if ((Test-Path $lsPath) -and -not (Test-Path "$BackupDir\Local State.orig")) {
  Copy-Item $lsPath "$BackupDir\Local State.orig" -Force
}
if ((Test-Path $prefPath) -and -not (Test-Path "$BackupDir\Preferences.orig")) {
  Copy-Item $prefPath "$BackupDir\Preferences.orig" -Force
}

# Deep-merge helper preserving all existing user data, sync, cookies & extensions
$jsMerge = @'
const fs = require("fs");
const [lsPath, prefPath] = process.argv.slice(2);
function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return {}; }
}
function merge(t, s) {
  for (const [k, v] of Object.entries(s)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      if (!t[k] || typeof t[k] !== "object") t[k] = {};
      merge(t[k], v);
    } else {
      t[k] = v;
    }
  }
  return t;
}
const ls = readJson(lsPath);
merge(ls, {
  performance_tuning: {
    high_efficiency_mode: { state: 2, aggressiveness: 1 },
    battery_saver_mode: { state: 0 },
  },
  background_mode: { enabled: false },
  hardware_acceleration_mode: { enabled: true },
  browser: {
    enabled_labs_experiments: [
      "enable-parallel-downloading@1",
      "enable-quic@1",
      "background-resource-fetch@1",
      "enable-webassembly-lazy-compilation@1",
      "throttle-repeated-no-damage-frames@1",
      "enable-gpu-rasterization@1",
      "enable-zero-copy@1",
      "glic-background-actuation@2",
      "glic-background-triggering@2",
      "contextual-tasks-cookie-prefetch@2",
      "omnibox-zero-suggest-prefetching-on-web@2",
    ],
  },
});
fs.writeFileSync(lsPath, JSON.stringify(ls), "utf8");

const pf = readJson(prefPath);
merge(pf, {
  net: { network_prediction_options: 0 },
  search: { suggest_enabled: false },
  alternate_error_pages: { enabled: false },
  url_keyed_anonymized_data_collection: { enabled: false },
  credentials_enable_service: false,
  credentials_enable_autosignin: false,
  https_only_mode_enabled: true,
  safebrowsing: { enabled: true },
  intl: { accept_languages: "vi,en-US,en" },
  spellcheck: { use_spelling_service: false },
});
fs.writeFileSync(prefPath, JSON.stringify(pf), "utf8");
console.log("APPLIED_PERF_OK=" + lsPath);
'@
$tmpJs = [System.IO.Path]::GetTempFileName() + ".js"
Set-Content -Path $tmpJs -Value $jsMerge -Encoding UTF8
try {
  node $tmpJs $lsPath $prefPath
} finally {
  Remove-Item $tmpJs -Force -ErrorAction SilentlyContinue
}
