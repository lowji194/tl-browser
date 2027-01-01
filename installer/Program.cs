using System.Diagnostics;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO.Compression;
using System.Net.Http.Headers;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Win32;

namespace TLBrowserSetup;

internal static class Program
{
    public const string AppName = "TL Browser";
    public const string AppExeName = "TLBrowser.exe";
    public const string RepoSlug = "lowji194/tl-browser";
    public const string PortableZipName = "TLBrowser-portable-win64.zip";
    public const string UninstallKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\TLBrowser";

    public static string InstallDir => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "TL Browser",
        "Application");

    public static string UserDataDir => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "TL Browser",
        "User Data");

    [STAThread]
    private static int Main(string[] args)
    {
        ApplicationConfiguration.Initialize();

        bool silent = args.Any(a => string.Equals(a, "--silent", StringComparison.OrdinalIgnoreCase));
        bool uninstall = args.Any(a => string.Equals(a, "--uninstall", StringComparison.OrdinalIgnoreCase));
        bool noLaunch = args.Any(a => string.Equals(a, "--no-launch", StringComparison.OrdinalIgnoreCase));
        bool applyUpdate = args.Any(a => string.Equals(a, "--apply-update", StringComparison.OrdinalIgnoreCase));
        string? localZip = GetArgValue(args, "--package");

        if (applyUpdate)
        {
            int waitPid = 0;
            int.TryParse(GetArgValue(args, "--wait-pid"), out waitPid);
            string sourceDir = GetArgValue(args, "--source") ?? "";
            string targetDir = GetArgValue(args, "--target") ?? InstallDir;
            string version = GetArgValue(args, "--version") ?? "";
            return RunApplyUpdate(waitPid, sourceDir, targetDir, version, silent, !noLaunch);
        }

        if (uninstall)
        {
            return RunUninstall(silent);
        }

        if (silent)
        {
            using var installer = new InstallerEngine();
            installer.RunAsync(localZip, launchAfter: !noLaunch, null, null, CancellationToken.None)
                .GetAwaiter().GetResult();
            return 0;
        }

        bool previewUi = args.Any(a => string.Equals(a, "--preview-ui", StringComparison.OrdinalIgnoreCase));
        if (previewUi)
        {
            Application.Run(new SetupForm(null, launchAfter: false, previewOnly: true));
            return 0;
        }
        bool previewUpdate = args.Any(a => string.Equals(a, "--preview-update", StringComparison.OrdinalIgnoreCase));
        if (previewUpdate)
        {
            Application.Run(new UpdateForm(0, "", "", "v1.1.0", launchAfter: false, previewOnly: true));
            return 0;
        }

        Application.Run(new SetupForm(localZip, launchAfter: !noLaunch));
        return 0;
    }

    private static string? GetArgValue(string[] args, string name)
    {
        string prefix = name + "=";
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i].StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
            {
                return args[i].Substring(prefix.Length).Trim('"');
            }
            if (string.Equals(args[i], name, StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
            {
                return args[i + 1].Trim('"');
            }
        }
        return null;
    }

    private static int RunApplyUpdate(int waitPid, string sourceDir, string targetDir, string version, bool silent, bool launchAfter)
    {
        if (string.IsNullOrWhiteSpace(sourceDir) || !Directory.Exists(sourceDir) || string.IsNullOrWhiteSpace(targetDir))
        {
            if (!silent)
            {
                MessageBox.Show("Không tìm thấy dữ liệu bản cập nhật hợp lệ.", "Cập nhật TL Browser", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            return 2;
        }

        if (silent)
        {
            using var updater = new UpdateEngine();
            updater.ApplyAsync(waitPid, sourceDir, targetDir, version, launchAfter, null, null, CancellationToken.None)
                .GetAwaiter().GetResult();
            return 0;
        }

        Application.Run(new UpdateForm(waitPid, sourceDir, targetDir, version, launchAfter));
        return 0;
    }

    private static int RunUninstall(bool silent)
    {
        if (!silent)
        {
            var ans = MessageBox.Show(
                "Bạn có chắc muốn gỡ cài đặt TL Browser?\n\nDữ liệu cá nhân của bạn sẽ được giữ nguyên an toàn.",
                "Gỡ cài đặt TL Browser",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question);
            if (ans != DialogResult.Yes) return 0;
        }

        try
        {
            foreach (var name in new[] { "TLBrowser" })
            {
                foreach (var p in Process.GetProcessesByName(name))
                {
                    try { p.CloseMainWindow(); } catch { }
                }
            }
            string desktopLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), $"{AppName}.lnk");
            string startLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), $"{AppName}.lnk");
            if (File.Exists(desktopLnk)) File.Delete(desktopLnk);
            if (File.Exists(startLnk)) File.Delete(startLnk);
            Registry.CurrentUser.DeleteSubKeyTree(UninstallKeyPath, throwOnMissingSubKey: false);
            if (Directory.Exists(InstallDir))
            {
                Directory.Delete(InstallDir, recursive: true);
            }
            if (!silent)
            {
                MessageBox.Show("Đã gỡ cài đặt TL Browser.", "Hoàn tất", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            return 0;
        }
        catch (Exception ex)
        {
            if (!silent)
            {
                MessageBox.Show($"Không thể gỡ cài đặt hoàn toàn: {ex.Message}", "Lỗi", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
            return 1;
        }
    }
}

internal static class ProcessGuard
{
    private const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern nint OpenProcess(uint desiredAccess, bool inheritHandle, int processId);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool QueryFullProcessImageNameW(nint hProcess, uint flags, char[] exeName, ref int size);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(nint hObject);

    private static string? TryGetProcessPath(Process p)
    {
        try
        {
            string? path = p.MainModule?.FileName;
            if (!string.IsNullOrEmpty(path)) return path;
        }
        catch { }

        nint handle = nint.Zero;
        try
        {
            handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, p.Id);
            if (handle == nint.Zero) return null;
            char[] buf = new char[1024];
            int len = buf.Length;
            if (QueryFullProcessImageNameW(handle, 0, buf, ref len) && len > 0)
            {
                return new string(buf, 0, len);
            }
        }
        catch { }
        finally
        {
            if (handle != nint.Zero) CloseHandle(handle);
        }
        return null;
    }

    public static List<Process> FindRunningInDir(string targetDir)
    {
        var matches = new List<Process>();
        if (string.IsNullOrWhiteSpace(targetDir)) return matches;
        string normTarget = Path.GetFullPath(targetDir).TrimEnd('\\') + "\\";
        int selfPid = Process.GetCurrentProcess().Id;

        foreach (var p in Process.GetProcesses())
        {
            bool keep = false;
            try
            {
                if (p.Id == selfPid || p.Id <= 4) continue;
                string? path = TryGetProcessPath(p);
                if (!string.IsNullOrEmpty(path) &&
                    Path.GetFullPath(path).StartsWith(normTarget, StringComparison.OrdinalIgnoreCase))
                {
                    matches.Add(p);
                    keep = true;
                }
            }
            catch { }
            finally
            {
                if (!keep) p.Dispose();
            }
        }
        return matches;
    }

    public static bool EnsureClosedBeforeInstall(string targetDir, bool askUser, IProgress<string>? status)
    {
        var running = FindRunningInDir(targetDir);
        if (running.Count == 0) return true;
        foreach (var p in running) p.Dispose();

        if (askUser)
        {
            var ans = MessageBox.Show(
                "TL Browser đang mở trên máy.\n\nBạn có muốn đóng TL Browser để tiếp tục cài đặt không? (Dữ liệu cá nhân của bạn sẽ được giữ nguyên an toàn.)",
                "Đóng TL Browser để tiếp tục",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question);
            if (ans != DialogResult.Yes) return false;
        }

        status?.Report("Đang đóng phiên TL Browser cũ...|Vui lòng chờ trong giây lát");
        ForceStopInDir(targetDir, graceMs: 2500);
        return true;
    }

    public static void ForceStopInDir(string targetDir, int graceMs = 2000)
    {
        // Step 1: polite window close request
        var first = FindRunningInDir(targetDir);
        foreach (var p in first)
        {
            try { if (p.MainWindowHandle != nint.Zero) p.CloseMainWindow(); } catch { }
            p.Dispose();
        }

        var graceDeadline = DateTime.UtcNow.AddMilliseconds(graceMs);
        while (DateTime.UtcNow < graceDeadline)
        {
            var left = FindRunningInDir(targetDir);
            int count = left.Count;
            foreach (var p in left) p.Dispose();
            if (count == 0) return;
            Thread.Sleep(200);
        }

        // Step 2: terminate remaining processes strictly inside targetDir
        var stuck = FindRunningInDir(targetDir);
        foreach (var p in stuck)
        {
            try { p.Kill(entireProcessTree: true); } catch { }
            try { p.WaitForExit(3000); } catch { }
            p.Dispose();
        }

        // Step 3: brief settle for Windows file handle release
        var finalDeadline = DateTime.UtcNow.AddSeconds(6);
        while (DateTime.UtcNow < finalDeadline)
        {
            var left = FindRunningInDir(targetDir);
            int count = left.Count;
            foreach (var p in left) p.Dispose();
            if (count == 0) break;
            Thread.Sleep(250);
        }
    }

    public static void CleanupOldFiles(string rootTargetDir)
    {
        if (string.IsNullOrWhiteSpace(rootTargetDir) || !Directory.Exists(rootTargetDir)) return;
        try
        {
            foreach (string old in Directory.GetFiles(rootTargetDir, "*.tlold.*", SearchOption.AllDirectories))
            {
                try
                {
                    File.SetAttributes(old, FileAttributes.Normal);
                    File.Delete(old);
                }
                catch { }
            }
        }
        catch { }
    }

    public static void CopyFileWithRetry(string srcFile, string dstFile, string rootTargetDir)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(dstFile)!);
        for (int attempt = 0; attempt < 8; attempt++)
        {
            try
            {
                if (File.Exists(dstFile))
                {
                    var attrs = File.GetAttributes(dstFile);
                    if ((attrs & FileAttributes.ReadOnly) != 0)
                    {
                        File.SetAttributes(dstFile, attrs & ~FileAttributes.ReadOnly);
                    }
                }
                File.Copy(srcFile, dstFile, overwrite: true);
                return;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                if (attempt == 1 || attempt == 3)
                {
                    ForceStopInDir(rootTargetDir, graceMs: 1000);
                }
                // On Windows, locked EXE/DLL files can usually be renamed aside while
                // another process still holds them open, letting the new file land cleanly.
                if (attempt >= 2 && File.Exists(dstFile))
                {
                    try
                    {
                        string backup = $"{dstFile}.tlold.{Environment.ProcessId}.{attempt}";
                        File.Move(dstFile, backup, overwrite: true);
                        File.Copy(srcFile, dstFile, overwrite: true);
                        return;
                    }
                    catch { }
                }
                if (attempt == 7)
                {
                    string fileName = Path.GetFileName(dstFile);
                    throw new IOException(
                        $"Không thể cập nhật tệp {fileName} vì TL Browser vẫn đang được sử dụng.\nVui lòng đóng hoàn toàn trình duyệt rồi thử lại.");
                }
                Thread.Sleep(350);
            }
        }
    }
}

internal sealed class InstallerEngine : IDisposable
{
    private readonly HttpClient _http = new() { Timeout = TimeSpan.FromMinutes(10) };

    public InstallerEngine()
    {
        _http.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("TLBrowserSetup", "1.0.0"));
    }

    public void Dispose() => _http.Dispose();

    public async Task RunAsync(
        string? explicitZip,
        bool launchAfter,
        IProgress<int>? progress,
        IProgress<string>? status,
        CancellationToken ct,
        bool silent = true)
    {
        string installDir = Program.InstallDir;
        bool canContinue = ProcessGuard.EnsureClosedBeforeInstall(installDir, askUser: !silent, status);
        if (!canContinue)
        {
            throw new OperationCanceledException("Người dùng đã chọn chưa đóng TL Browser.");
        }

        string tempDir = Path.Combine(Path.GetTempPath(), "TLBrowserSetup_" + Guid.NewGuid().ToString("N")[..8]);
        Directory.CreateDirectory(tempDir);
        string zipPath = Path.Combine(tempDir, Program.PortableZipName);

        try
        {
            string? offlineZip = FindOfflinePackage(explicitZip);
            if (offlineZip != null)
            {
                status?.Report("Đang chuẩn bị cài đặt...|Đang đọc gói có sẵn");
                progress?.Report(25);
                zipPath = offlineZip;
            }
            else
            {
                status?.Report("Đang kiểm tra phiên bản mới nhất...|Đang kết nối máy chủ");
                progress?.Report(6);
                string downloadUrl = await ResolveDownloadUrlAsync(ct);

                status?.Report("Đang tải TL Browser...|Đang bắt đầu tải xuống");
                await DownloadWithProgressAsync(downloadUrl, zipPath, progress, status, ct);
            }

            status?.Report("Đang chuẩn bị dữ liệu trên máy...|Vui lòng giữ cửa sổ mở");
            progress?.Report(78);

            string staging = Path.Combine(tempDir, "extracted");
            Directory.CreateDirectory(staging);
            await Task.Run(() => ZipFile.ExtractToDirectory(zipPath, staging, overwriteFiles: true), ct);

            // Handle zip wrapped inside a single top-level folder
            string sourceRoot = staging;
            string[] topFiles = Directory.GetFiles(staging);
            string[] topDirs = Directory.GetDirectories(staging);
            if (topFiles.Length == 0 && topDirs.Length == 1 &&
                File.Exists(Path.Combine(topDirs[0], Program.AppExeName)))
            {
                sourceRoot = topDirs[0];
            }

            if (!File.Exists(Path.Combine(sourceRoot, Program.AppExeName)))
            {
                throw new InvalidDataException("Gói cài đặt chưa đầy đủ. Vui lòng thử tải lại.");
            }

            status?.Report("Đang đóng phiên TL Browser cũ...|Đảm bảo thay thế tệp an toàn");
            progress?.Report(84);
            await Task.Run(() => ProcessGuard.ForceStopInDir(installDir, graceMs: 1500), ct);

            status?.Report("Đang hoàn tất cài đặt...|Sắp xong rồi");
            progress?.Report(88);
            Directory.CreateDirectory(installDir);
            ProcessGuard.CleanupOldFiles(installDir);
            await Task.Run(() => CopyDirectoryOverwrite(sourceRoot, installDir, installDir), ct);
            ProcessGuard.CleanupOldFiles(installDir);

            // Copy self as uninstaller helper so Settings -> Apps works cleanly
            string selfExe = Environment.ProcessPath ?? "";
            string installedSetup = Path.Combine(installDir, "TLBrowserSetup.exe");
            if (File.Exists(selfExe) && !string.Equals(Path.GetFullPath(selfExe), Path.GetFullPath(installedSetup), StringComparison.OrdinalIgnoreCase))
            {
                try { File.Copy(selfExe, installedSetup, overwrite: true); } catch { }
            }

            status?.Report("Đang tạo lối tắt...");
            progress?.Report(95);
            string targetExe = Path.Combine(installDir, Program.AppExeName);
            string icoPath = Path.Combine(installDir, "tl-browser.ico");
            if (!File.Exists(icoPath)) icoPath = targetExe;

            CreateShortcut(
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), $"{Program.AppName}.lnk"),
                targetExe, installDir, icoPath);
            CreateShortcut(
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), $"{Program.AppName}.lnk"),
                targetExe, installDir, icoPath);
            RegisterUninstaller(installDir, targetExe, installedSetup);

            progress?.Report(100);
            status?.Report("Hoàn tất! Đang mở TL Browser...");

            if (launchAfter && File.Exists(targetExe))
            {
                Process.Start(new ProcessStartInfo(targetExe)
                {
                    WorkingDirectory = installDir,
                    UseShellExecute = true
                });
            }
        }
        finally
        {
            try { Directory.Delete(tempDir, recursive: true); } catch { }
        }
    }

    private static string? FindOfflinePackage(string? explicitZip)
    {
        if (!string.IsNullOrWhiteSpace(explicitZip) && File.Exists(explicitZip))
            return Path.GetFullPath(explicitZip);

        string baseDir = AppContext.BaseDirectory;
        string beside = Path.Combine(baseDir, Program.PortableZipName);
        if (File.Exists(beside)) return beside;
        return null;
    }

    private async Task<string> ResolveDownloadUrlAsync(CancellationToken ct)
    {
        string apiUrl = $"https://api.github.com/repos/{Program.RepoSlug}/releases/latest";
        try
        {
            using var resp = await _http.GetAsync(apiUrl, ct);
            if (resp.IsSuccessStatusCode)
            {
                string json = await resp.Content.ReadAsStringAsync(ct);
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.TryGetProperty("assets", out var assets))
                {
                    foreach (var asset in assets.EnumerateArray())
                    {
                        string name = asset.GetProperty("name").GetString() ?? "";
                        if (name.EndsWith(".zip", StringComparison.OrdinalIgnoreCase) &&
                            name.Contains("TLBrowser", StringComparison.OrdinalIgnoreCase))
                        {
                            return asset.GetProperty("browser_download_url").GetString()!;
                        }
                    }
                }
            }
        }
        catch
        {
            // Fall back to predictable latest-download URL below
        }
        throw new InvalidOperationException(
            "Hiện chưa tải được gói cài đặt TL Browser.\nVui lòng kiểm tra kết nối mạng và thử lại sau.");
    }

    private async Task DownloadWithProgressAsync(
        string url,
        string destPath,
        IProgress<int>? progress,
        IProgress<string>? status,
        CancellationToken ct)
    {
        using var resp = await _http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct);
        resp.EnsureSuccessStatusCode();
        long? total = resp.Content.Headers.ContentLength;
        await using var src = await resp.Content.ReadAsStreamAsync(ct);
        await using var dst = new FileStream(destPath, FileMode.Create, FileAccess.Write, FileShare.None, 81920, true);

        byte[] buffer = new byte[81920];
        long readTotal = 0;
        int read;
        var sw = Stopwatch.StartNew();
        long lastReportMs = 0;
        while ((read = await src.ReadAsync(buffer, ct)) > 0)
        {
            await dst.WriteAsync(buffer.AsMemory(0, read), ct);
            readTotal += read;
            long nowMs = sw.ElapsedMilliseconds;
            if (nowMs - lastReportMs < 80 && (!total.HasValue || readTotal < total.Value))
            {
                continue;
            }
            lastReportMs = nowMs;
            double secs = Math.Max(0.2, sw.Elapsed.TotalSeconds);
            double mbPerSec = (readTotal / 1048576.0) / secs;
            if (total.HasValue && total.Value > 0)
            {
                double pct = (double)readTotal / total.Value;
                int bar = 10 + (int)(pct * 65);
                progress?.Report(Math.Min(75, bar));
                status?.Report($"Đang tải TL Browser...|{readTotal / 1048576.0:0.0} / {total.Value / 1048576.0:0.0} MB · {mbPerSec:0.0} MB/s");
            }
            else
            {
                status?.Report($"Đang tải TL Browser...|{readTotal / 1048576.0:0.0} MB · {mbPerSec:0.0} MB/s");
            }
        }
    }

    private static void CopyDirectoryOverwrite(string sourceDir, string targetDir, string rootTargetDir)
    {
        Directory.CreateDirectory(targetDir);
        foreach (string file in Directory.GetFiles(sourceDir))
        {
            string dest = Path.Combine(targetDir, Path.GetFileName(file));
            ProcessGuard.CopyFileWithRetry(file, dest, rootTargetDir);
        }
        foreach (string dir in Directory.GetDirectories(sourceDir))
        {
            string dirName = Path.GetFileName(dir);
            if (string.Equals(dirName, ".git", StringComparison.OrdinalIgnoreCase)) continue;
            string dest = Path.Combine(targetDir, dirName);
            CopyDirectoryOverwrite(dir, dest, rootTargetDir);
        }
    }

    private static void CreateShortcut(string lnkPath, string targetExe, string workDir, string iconPath)
    {
        Type? shellType = Type.GetTypeFromProgID("WScript.Shell");
        if (shellType == null) return;
        dynamic shell = Activator.CreateInstance(shellType)!;
        dynamic shortcut = shell.CreateShortcut(lnkPath);
        shortcut.TargetPath = targetExe;
        shortcut.WorkingDirectory = workDir;
        shortcut.IconLocation = $"{iconPath},0";
        shortcut.Description = "TL Browser — Trình duyệt nhanh gọn và riêng tư";
        shortcut.Save();
    }

    private static void RegisterUninstaller(string installDir, string exePath, string setupExe)
    {
        using var key = Registry.CurrentUser.CreateSubKey(Program.UninstallKeyPath);
        if (key == null) return;
        key.SetValue("DisplayName", Program.AppName);
        key.SetValue("DisplayVersion", "1.0.0");
        key.SetValue("Publisher", "Nguyễn Lợi (theloi.io.vn)");
        key.SetValue("DisplayIcon", $"{exePath},0");
        key.SetValue("InstallLocation", installDir);
        key.SetValue("UninstallString", $"\"{setupExe}\" --uninstall");
        key.SetValue("QuietUninstallString", $"\"{setupExe}\" --uninstall --silent");
        key.SetValue("URLInfoAbout", "https://github.com/" + Program.RepoSlug);
        key.SetValue("NoModify", 1, RegistryValueKind.DWord);
        key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
    }
}

internal static class NativeWin
{
    public const int WM_NCLBUTTONDOWN = 0xA1;
    public const int HTCAPTION = 0x2;
    public const int CS_DROPSHADOW = 0x00020000;
    private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    private const int DWMWCP_ROUND = 2;

    [DllImport("user32.dll")]
    public static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    public static extern nint SendMessage(nint hWnd, int msg, int wParam, int lParam);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(nint hwnd, int attr, ref int attrValue, int attrSize);

    public static void EnableRoundedCorners(nint handle)
    {
        try
        {
            int pref = DWMWCP_ROUND;
            DwmSetWindowAttribute(handle, DWMWA_WINDOW_CORNER_PREFERENCE, ref pref, sizeof(int));
        }
        catch { }
    }

    public static void BeginDrag(nint handle)
    {
        ReleaseCapture();
        SendMessage(handle, WM_NCLBUTTONDOWN, HTCAPTION, 0);
    }
}

internal static class BrandAssets
{
    public static Bitmap? LoadLogo()
    {
        try
        {
            using Stream? stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("tl-logo.png");
            if (stream != null)
            {
                using var temp = Image.FromStream(stream);
                return new Bitmap(temp);
            }
        }
        catch { }
        return null;
    }

    public static GraphicsPath BuildRoundPath(RectangleF rect, float radius)
    {
        float d = Math.Min(radius * 2, Math.Min(rect.Width, rect.Height));
        var path = new GraphicsPath();
        path.AddArc(rect.X, rect.Y, d, d, 180, 90);
        path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
        path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
        path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    public static void DrawRoundedRect(Graphics g, RectangleF rect, float radius, Brush brush)
    {
        using var path = BuildRoundPath(rect, radius);
        g.FillPath(brush, path);
    }

    public static void DrawRoundedBorder(Graphics g, RectangleF rect, float radius, Pen pen)
    {
        using var path = BuildRoundPath(rect, radius);
        g.DrawPath(pen, path);
    }

    public static void DrawCrispLogo(Graphics g, Image? logo, Rectangle dest)
    {
        if (logo == null) return;
        var prevInterp = g.InterpolationMode;
        var prevSmooth = g.SmoothingMode;
        var prevOffset = g.PixelOffsetMode;
        var prevComp = g.CompositingQuality;

        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.CompositingQuality = CompositingQuality.HighQuality;
        g.DrawImage(logo, dest);

        g.InterpolationMode = prevInterp;
        g.SmoothingMode = prevSmooth;
        g.PixelOffsetMode = prevOffset;
        g.CompositingQuality = prevComp;
    }

    public static void DrawAmbientHero(Graphics g, int width, int heroHeight)
    {
        using (var white = new SolidBrush(Color.White))
        {
            g.FillRectangle(white, 0, 0, width, heroHeight);
        }

        // Soft sapphire radial glow
        using (var gp = new GraphicsPath())
        {
            gp.AddEllipse(width / 2f - 180f, -95f, 360f, 260f);
            using var pgb = new PathGradientBrush(gp)
            {
                CenterColor = Color.FromArgb(30, 37, 99, 235),
                SurroundColors = new[] { Color.FromArgb(0, 255, 255, 255) }
            };
            g.FillPath(pgb, gp);
        }

        // Soft cyan accent glow
        using (var gp2 = new GraphicsPath())
        {
            gp2.AddEllipse(width / 2f - 40f, -65f, 260f, 200f);
            using var pgb2 = new PathGradientBrush(gp2)
            {
                CenterColor = Color.FromArgb(24, 6, 182, 212),
                SurroundColors = new[] { Color.FromArgb(0, 255, 255, 255) }
            };
            g.FillPath(pgb2, gp2);
        }
    }

    public static void DrawLogoTile(Graphics g, Image? logo, Icon? fallback, Rectangle tileRect)
    {
        // Soft smooth layered elevation shadow
        for (int i = 6; i >= 1; i--)
        {
            var sh = new RectangleF(
                tileRect.X - i * 0.8f,
                tileRect.Y + i * 1.4f,
                tileRect.Width + i * 1.6f,
                tileRect.Height + i * 1.0f);
            using var shBrush = new SolidBrush(Color.FromArgb(4 + (7 - i), 30, 58, 138));
            DrawRoundedRect(g, sh, 18f, shBrush);
        }

        using var tileBrush = new SolidBrush(Color.White);
        DrawRoundedRect(g, tileRect, 16f, tileBrush);
        using var borderPen = new Pen(Color.FromArgb(20, 15, 23, 42), 1f);
        DrawRoundedBorder(g, tileRect, 16f, borderPen);

        int pad = Math.Max(8, tileRect.Width / 8);
        var logoRect = new Rectangle(tileRect.X + pad, tileRect.Y + pad, tileRect.Width - pad * 2, tileRect.Height - pad * 2);
        if (logo != null)
        {
            DrawCrispLogo(g, logo, logoRect);
        }
        else if (fallback != null)
        {
            g.DrawIcon(fallback, logoRect);
        }
    }

    public static void SplitStatus(string raw, out string title, out string detail)
    {
        int idx = raw.IndexOf('|');
        if (idx >= 0)
        {
            title = raw[..idx];
            detail = raw[(idx + 1)..];
        }
        else
        {
            title = raw;
            detail = "";
        }
    }
}

internal sealed class ChromeIconButton : Control
{
    private readonly bool _isClose;
    private bool _hovered;
    private bool _pressed;

    public ChromeIconButton(bool isClose)
    {
        _isClose = isClose;
        SetStyle(ControlStyles.AllPaintingInWmPaint |
                 ControlStyles.UserPaint |
                 ControlStyles.OptimizedDoubleBuffer |
                 ControlStyles.SupportsTransparentBackColor, true);
        Size = new Size(30, 28);
        Cursor = Cursors.Hand;
        BackColor = Color.Transparent;
    }

    protected override void OnMouseEnter(EventArgs e) { _hovered = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { _hovered = false; _pressed = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnMouseDown(MouseEventArgs e) { if (e.Button == MouseButtons.Left) { _pressed = true; Invalidate(); } base.OnMouseDown(e); }
    protected override void OnMouseUp(MouseEventArgs e) { _pressed = false; Invalidate(); base.OnMouseUp(e); }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;

        if (_hovered)
        {
            Color bg = _isClose
                ? (_pressed ? Color.FromArgb(220, 38, 38) : Color.FromArgb(239, 68, 68))
                : (_pressed ? Color.FromArgb(203, 213, 225) : Color.FromArgb(226, 232, 240));
            using var brush = new SolidBrush(bg);
            BrandAssets.DrawRoundedRect(g, new RectangleF(1, 1, Width - 2, Height - 2), 8f, brush);
        }

        Color fg = (_hovered && _isClose) ? Color.White : Color.FromArgb(100, 116, 139);
        using var pen = new Pen(fg, 1.5f) { StartCap = LineCap.Round, EndCap = LineCap.Round };
        float cx = Width / 2f;
        float cy = Height / 2f;
        if (_isClose)
        {
            g.DrawLine(pen, cx - 4.2f, cy - 4.2f, cx + 4.2f, cy + 4.2f);
            g.DrawLine(pen, cx + 4.2f, cy - 4.2f, cx - 4.2f, cy + 4.2f);
        }
        else
        {
            g.DrawLine(pen, cx - 4.5f, cy, cx + 4.5f, cy);
        }
    }
}

internal sealed class BrandProgressBar : Control
{
    private int _value;
    private float _shimmerOffset = -0.35f;
    private readonly System.Windows.Forms.Timer _animTimer;

    public BrandProgressBar()
    {
        SetStyle(ControlStyles.AllPaintingInWmPaint |
                 ControlStyles.UserPaint |
                 ControlStyles.OptimizedDoubleBuffer |
                 ControlStyles.ResizeRedraw, true);
        Height = 8;
        _animTimer = new System.Windows.Forms.Timer { Interval = 28 };
        _animTimer.Tick += (_, _) =>
        {
            _shimmerOffset += 0.024f;
            if (_shimmerOffset > 1.35f) _shimmerOffset = -0.35f;
            Invalidate();
        };
    }

    public bool AnimateShimmer
    {
        set
        {
            if (value) _animTimer.Start();
            else _animTimer.Stop();
        }
    }

    public int Value
    {
        get => _value;
        set
        {
            int next = Math.Clamp(value, 0, 100);
            if (_value != next)
            {
                _value = next;
                Invalidate();
            }
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _animTimer.Dispose();
        base.Dispose(disposing);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;

        using var bg = new SolidBrush(Parent?.BackColor ?? Color.FromArgb(248, 250, 252));
        g.FillRectangle(bg, ClientRectangle);

        var trackRect = new RectangleF(0, 0, Width, Height);
        float radius = Height / 2f;
        using var trackBrush = new SolidBrush(Color.FromArgb(226, 232, 240));
        BrandAssets.DrawRoundedRect(g, trackRect, radius, trackBrush);

        if (_value <= 0) return;

        float fillWidth = Math.Max(Height, Width * (_value / 100f));
        fillWidth = Math.Min(Width, fillWidth);
        var fillRect = new RectangleF(0, 0, fillWidth, Height);
        using var clipPath = BrandAssets.BuildRoundPath(fillRect, radius);
        using (var fillBrush = new LinearGradientBrush(
            trackRect,
            Color.FromArgb(29, 78, 216),
            Color.FromArgb(6, 182, 212),
            LinearGradientMode.Horizontal))
        {
            g.FillPath(fillBrush, clipPath);
        }

        if (_value < 100)
        {
            g.SetClip(clipPath);
            float sx = _shimmerOffset * fillWidth;
            float sw = Math.Max(46f, fillWidth * 0.32f);
            var sheenRect = new RectangleF(sx - sw / 2f, 0, sw, Height);
            using var sheen = new LinearGradientBrush(
                sheenRect,
                Color.FromArgb(0, 255, 255, 255),
                Color.FromArgb(0, 255, 255, 255),
                LinearGradientMode.Horizontal);
            sheen.InterpolationColors = new ColorBlend
            {
                Positions = new[] { 0f, 0.5f, 1f },
                Colors = new[]
                {
                    Color.FromArgb(0, 255, 255, 255),
                    Color.FromArgb(115, 255, 255, 255),
                    Color.FromArgb(0, 255, 255, 255)
                }
            };
            g.FillRectangle(sheen, sheenRect);
            g.ResetClip();
        }
    }
}

internal sealed class RotatingHintBanner : Control
{
    private static readonly string[] Hints =
    {
        "Dùng nhiều tài khoản song song, không bao giờ bị lẫn",
        "Lướt web sạch quảng cáo ngay từ lần mở đầu tiên",
        "Mở nhanh các trang quen dùng ngay ở thanh bên phải",
        "Xem tốc độ tải trang và sao chép nhanh một chạm",
        "Chuyển đổi mạng làm việc linh hoạt theo từng phiên",
        "Đồng bộ dấu trang, cài đặt và tiện ích gọn nhẹ"
    };

    private int _index;
    private float _alpha = 1f;
    private int _phase; // 0=hold, 1=fadeOut, 2=fadeIn
    private int _holdTicks;
    private readonly System.Windows.Forms.Timer _timer;

    public RotatingHintBanner()
    {
        SetStyle(ControlStyles.AllPaintingInWmPaint |
                 ControlStyles.UserPaint |
                 ControlStyles.OptimizedDoubleBuffer |
                 ControlStyles.SupportsTransparentBackColor, true);
        BackColor = Color.Transparent;
        Font = new Font("Segoe UI", 9.15f, FontStyle.Regular);
        _timer = new System.Windows.Forms.Timer { Interval = 24 };
        _timer.Tick += OnTick;
        _timer.Start();
    }

    private void OnTick(object? sender, EventArgs e)
    {
        if (_phase == 0)
        {
            _holdTicks++;
            if (_holdTicks >= 125) // ~3.0s hold
            {
                _holdTicks = 0;
                _phase = 1;
            }
        }
        else if (_phase == 1)
        {
            _alpha -= 0.09f;
            if (_alpha <= 0f)
            {
                _alpha = 0f;
                _index = (_index + 1) % Hints.Length;
                _phase = 2;
            }
            Invalidate();
        }
        else
        {
            _alpha += 0.09f;
            if (_alpha >= 1f)
            {
                _alpha = 1f;
                _phase = 0;
            }
            Invalidate();
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) _timer.Dispose();
        base.Dispose(disposing);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
        g.SmoothingMode = SmoothingMode.AntiAlias;

        int textAlpha = Math.Clamp((int)(_alpha * 255), 0, 255);
        using var textBrush = new SolidBrush(Color.FromArgb(textAlpha, 71, 85, 105));
        using var sf = new StringFormat
        {
            Alignment = StringAlignment.Center,
            LineAlignment = StringAlignment.Near,
            Trimming = StringTrimming.EllipsisCharacter,
            FormatFlags = StringFormatFlags.NoWrap
        };
        g.DrawString(Hints[_index], Font, textBrush, new RectangleF(8, 0, Width - 16, 20), sf);

        // Subtle animated carousel indicator dots
        const float dot = 4.5f;
        const float activeW = 14f;
        const float gap = 5f;
        float totalW = activeW + (Hints.Length - 1) * dot + (Hints.Length - 1) * gap;
        float x = (Width - totalW) / 2f;
        float y = 25f;
        for (int i = 0; i < Hints.Length; i++)
        {
            bool active = (i == _index);
            float w = active ? activeW : dot;
            Color c = active ? Color.FromArgb(29, 78, 216) : Color.FromArgb(203, 213, 225);
            using var b = new SolidBrush(c);
            BrandAssets.DrawRoundedRect(g, new RectangleF(x, y, w, dot), dot / 2f, b);
            x += w + gap;
        }
    }
}

internal sealed class SetupForm : Form
{
    private readonly string? _localZip;
    private readonly bool _launchAfter;
    private readonly Bitmap? _logo;
    private readonly Label _statusLabel;
    private readonly Label _detailLabel;
    private readonly Label _pctLabel;
    private readonly BrandProgressBar _bar;
    private readonly CancellationTokenSource _cts = new();

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams cp = base.CreateParams;
            cp.ClassStyle |= NativeWin.CS_DROPSHADOW;
            return cp;
        }
    }

    public SetupForm(string? localZip, bool launchAfter, bool previewOnly = false)
    {
        _localZip = localZip;
        _launchAfter = launchAfter;
        _logo = BrandAssets.LoadLogo();

        Text = "Cài đặt TL Browser";
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(496, 294);
        BackColor = Color.FromArgb(248, 250, 252);
        Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
        DoubleBuffered = true;
        try { Icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath!); } catch { }

        const int heroH = 178;

        var minBtn = new ChromeIconButton(false) { Location = new Point(ClientSize.Width - 72, 12) };
        minBtn.Click += (_, _) => WindowState = FormWindowState.Minimized;
        Controls.Add(minBtn);

        var closeBtn = new ChromeIconButton(true) { Location = new Point(ClientSize.Width - 40, 12) };
        closeBtn.Click += (_, _) => { _cts.Cancel(); Close(); };
        Controls.Add(closeBtn);

        var title = new Label
        {
            Text = "TL Browser",
            Font = new Font("Segoe UI", 20f, FontStyle.Bold),
            ForeColor = Color.FromArgb(15, 23, 42),
            TextAlign = ContentAlignment.MiddleCenter,
            BackColor = Color.Transparent,
            Location = new Point(24, 102),
            Size = new Size(ClientSize.Width - 48, 36)
        };
        Controls.Add(title);

        var tagline = new RotatingHintBanner
        {
            Location = new Point(24, 139),
            Size = new Size(ClientSize.Width - 48, 34)
        };
        Controls.Add(tagline);

        _statusLabel = new Label
        {
            Text = previewOnly ? "Đang tải TL Browser..." : "Đang chuẩn bị cài đặt...",
            Font = new Font("Segoe UI Semibold", 9.75f, FontStyle.Regular),
            ForeColor = Color.FromArgb(15, 23, 42),
            Location = new Point(32, heroH + 18),
            Size = new Size(344, 22),
            AutoEllipsis = true
        };
        Controls.Add(_statusLabel);

        _pctLabel = new Label
        {
            Text = previewOnly ? "43%" : "4%",
            Font = new Font("Segoe UI", 10.5f, FontStyle.Bold),
            ForeColor = Color.FromArgb(29, 78, 216),
            Location = new Point(ClientSize.Width - 96, heroH + 17),
            Size = new Size(64, 24),
            TextAlign = ContentAlignment.MiddleRight
        };
        Controls.Add(_pctLabel);

        _detailLabel = new Label
        {
            Text = previewOnly ? "95,4 / 223,1 MB · 14,8 MB/s" : "Đang kết nối...",
            Font = new Font("Segoe UI", 8.6f),
            ForeColor = Color.FromArgb(100, 116, 139),
            Location = new Point(32, heroH + 40),
            Size = new Size(360, 18)
        };
        Controls.Add(_detailLabel);

        _bar = new BrandProgressBar
        {
            Location = new Point(32, heroH + 66),
            Size = new Size(ClientSize.Width - 64, 8),
            Value = previewOnly ? 43 : 4,
            AnimateShimmer = true
        };
        Controls.Add(_bar);

        var footer = new Label
        {
            Text = "Trình duyệt sẽ tự động mở sau khi hoàn tất",
            Font = new Font("Segoe UI", 8.4f),
            ForeColor = Color.FromArgb(148, 163, 184),
            TextAlign = ContentAlignment.MiddleCenter,
            Location = new Point(24, heroH + 84),
            Size = new Size(ClientSize.Width - 48, 20)
        };
        Controls.Add(footer);

        // Allow dragging frameless card from header or empty surfaces
        void AttachDrag(Control c) => c.MouseDown += (_, e) =>
        {
            if (e.Button == MouseButtons.Left) NativeWin.BeginDrag(Handle);
        };
        AttachDrag(this);
        AttachDrag(title);
        AttachDrag(tagline);
        AttachDrag(footer);

        Paint += (_, e) =>
        {
            var g = e.Graphics;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            BrandAssets.DrawAmbientHero(g, ClientSize.Width, heroH);
            BrandAssets.DrawLogoTile(g, _logo, Icon, new Rectangle(ClientSize.Width / 2 - 33, 24, 66, 66));

            using var divider = new Pen(Color.FromArgb(226, 232, 240), 1f);
            g.DrawLine(divider, 0, heroH, ClientSize.Width, heroH);
        };

        HandleCreated += (_, _) => NativeWin.EnableRoundedCorners(Handle);
        FormClosing += (_, _) => _cts.Cancel();
        FormClosed += (_, _) => _logo?.Dispose();
        if (!previewOnly)
        {
            Shown += async (_, _) => await StartInstallAsync();
        }
    }

    private async Task StartInstallAsync()
    {
        var progress = new Progress<int>(v =>
        {
            int clamped = Math.Clamp(v, 0, 100);
            _bar.Value = clamped;
            _pctLabel.Text = $"{clamped}%";
        });
        var status = new Progress<string>(msg =>
        {
            BrandAssets.SplitStatus(msg, out string main, out string detail);
            _statusLabel.Text = main;
            _detailLabel.Text = string.IsNullOrEmpty(detail) ? "Vui lòng giữ cửa sổ mở" : detail;
        });
        try
        {
            using var engine = new InstallerEngine();
            await engine.RunAsync(_localZip, _launchAfter, progress, status, _cts.Token, silent: false);
            _bar.AnimateShimmer = false;
            await Task.Delay(500);
            Close();
        }
        catch (OperationCanceledException)
        {
            Close();
        }
        catch (Exception ex)
        {
            _bar.AnimateShimmer = false;
            _statusLabel.ForeColor = Color.FromArgb(185, 28, 28);
            _statusLabel.Text = "Cài đặt chưa hoàn tất";
            _detailLabel.Text = "Vui lòng thử lại sau";
            MessageBox.Show(ex.Message, "TL Browser", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }
}

internal sealed class UpdateEngine : IDisposable
{
    public void Dispose() { }

    public async Task ApplyAsync(
        int waitPid,
        string sourceDir,
        string targetDir,
        string version,
        bool launchAfter,
        IProgress<int>? progress,
        IProgress<string>? status,
        CancellationToken ct)
    {
        status?.Report("Đang chuẩn bị cập nhật...");
        progress?.Report(10);

        await Task.Run(() =>
        {
            if (waitPid > 0)
            {
                try
                {
                    using var p = Process.GetProcessById(waitPid);
                    p.WaitForExit(8000);
                }
                catch { }
            }
            ProcessGuard.ForceStopInDir(targetDir, graceMs: 2500);
        }, ct);

        status?.Report("Đang cập nhật TL Browser...");
        progress?.Report(40);

        Directory.CreateDirectory(targetDir);
        ProcessGuard.CleanupOldFiles(targetDir);
        string selfFull = Path.GetFullPath(Environment.ProcessPath ?? "");
        await Task.Run(() => CopyUpdateFiles(sourceDir, targetDir, selfFull, progress), ct);
        ProcessGuard.CleanupOldFiles(targetDir);

        if (!string.IsNullOrWhiteSpace(version))
        {
            TryUpdateUninstallVersion(version.TrimStart('v', 'V'));
        }

        status?.Report("Đang hoàn tất...");
        progress?.Report(92);
        TryCleanupStaging(sourceDir);

        progress?.Report(100);
        status?.Report("Cập nhật hoàn tất! Đang mở lại TL Browser...");

        if (launchAfter)
        {
            string exe = Path.Combine(targetDir, Program.AppExeName);
            if (!File.Exists(exe))
            {
                exe = Path.Combine(targetDir, "chrome.exe");
            }
            if (File.Exists(exe))
            {
                Process.Start(new ProcessStartInfo(exe)
                {
                    WorkingDirectory = targetDir,
                    UseShellExecute = true
                });
            }
        }
    }

    private static void CopyUpdateFiles(string sourceDir, string targetDir, string selfFull, IProgress<int>? progress)
    {
        string[] allFiles = Directory.GetFiles(sourceDir, "*", SearchOption.AllDirectories);
        int total = Math.Max(1, allFiles.Length);
        int done = 0;

        foreach (string srcFile in allFiles)
        {
            string rel = Path.GetRelativePath(sourceDir, srcFile);
            if (rel.Split(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
                   .Any(seg => string.Equals(seg, ".git", StringComparison.OrdinalIgnoreCase)))
            {
                done++;
                continue;
            }
            string dstFile = Path.Combine(targetDir, rel);
            if (!string.IsNullOrEmpty(selfFull) &&
                string.Equals(Path.GetFullPath(dstFile), selfFull, StringComparison.OrdinalIgnoreCase))
            {
                done++;
                continue;
            }
            ProcessGuard.CopyFileWithRetry(srcFile, dstFile, targetDir);
            done++;
            progress?.Report(40 + (int)(50.0 * done / total));
        }
    }

    private static void TryUpdateUninstallVersion(string cleanVersion)
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(Program.UninstallKeyPath, writable: true);
            key?.SetValue("DisplayVersion", cleanVersion);
        }
        catch { }
    }

    private static void TryCleanupStaging(string sourceDir)
    {
        try
        {
            string full = Path.GetFullPath(sourceDir);
            string tempRoot = Path.GetFullPath(Path.Combine(Path.GetTempPath(), "TLBrowserUpdate"));
            if (!full.StartsWith(tempRoot, StringComparison.OrdinalIgnoreCase)) return;
            Directory.Delete(full, recursive: true);
            string? parent = Path.GetDirectoryName(full);
            if (!string.IsNullOrEmpty(parent) &&
                parent.StartsWith(tempRoot, StringComparison.OrdinalIgnoreCase) &&
                Directory.Exists(parent) &&
                Directory.GetFileSystemEntries(parent).Length == 0)
            {
                Directory.Delete(parent, recursive: false);
            }
        }
        catch { }
    }
}

internal sealed class UpdateForm : Form
{
    private readonly int _waitPid;
    private readonly string _sourceDir;
    private readonly string _targetDir;
    private readonly string _version;
    private readonly bool _launchAfter;
    private readonly Bitmap? _logo;
    private readonly Label _statusLabel;
    private readonly Label _pctLabel;
    private readonly BrandProgressBar _bar;

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams cp = base.CreateParams;
            cp.ClassStyle |= NativeWin.CS_DROPSHADOW;
            return cp;
        }
    }

    public UpdateForm(int waitPid, string sourceDir, string targetDir, string version, bool launchAfter, bool previewOnly = false)
    {
        _waitPid = waitPid;
        _sourceDir = sourceDir;
        _targetDir = targetDir;
        _version = version;
        _launchAfter = launchAfter;
        _logo = BrandAssets.LoadLogo();

        Text = "Cập nhật TL Browser";
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(460, 258);
        BackColor = Color.FromArgb(248, 250, 252);
        Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
        DoubleBuffered = true;
        try { Icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath!); } catch { }

        const int heroH = 160;

        var title = new Label
        {
            Text = string.IsNullOrWhiteSpace(version) ? "Đang cập nhật TL Browser" : $"Đang cập nhật ({version})",
            Font = new Font("Segoe UI", 16f, FontStyle.Bold),
            ForeColor = Color.FromArgb(15, 23, 42),
            TextAlign = ContentAlignment.MiddleCenter,
            BackColor = Color.Transparent,
            Location = new Point(24, 90),
            Size = new Size(ClientSize.Width - 48, 30)
        };
        Controls.Add(title);

        var sub = new RotatingHintBanner
        {
            Location = new Point(24, 118),
            Size = new Size(ClientSize.Width - 48, 34)
        };
        Controls.Add(sub);

        _statusLabel = new Label
        {
            Text = previewOnly ? "Đang cập nhật TL Browser..." : "Đang chuẩn bị cập nhật...",
            Font = new Font("Segoe UI Semibold", 9.3f, FontStyle.Regular),
            ForeColor = Color.FromArgb(15, 23, 42),
            Location = new Point(30, heroH + 22),
            Size = new Size(330, 22)
        };
        Controls.Add(_statusLabel);

        _pctLabel = new Label
        {
            Text = previewOnly ? "68%" : "5%",
            Font = new Font("Segoe UI", 10f, FontStyle.Bold),
            ForeColor = Color.FromArgb(29, 78, 216),
            Location = new Point(ClientSize.Width - 90, heroH + 21),
            Size = new Size(60, 24),
            TextAlign = ContentAlignment.MiddleRight
        };
        Controls.Add(_pctLabel);

        _bar = new BrandProgressBar
        {
            Location = new Point(30, heroH + 54),
            Size = new Size(ClientSize.Width - 60, 8),
            Value = previewOnly ? 68 : 5,
            AnimateShimmer = true
        };
        Controls.Add(_bar);

        void AttachDrag(Control c) => c.MouseDown += (_, e) =>
        {
            if (e.Button == MouseButtons.Left) NativeWin.BeginDrag(Handle);
        };
        AttachDrag(this);
        AttachDrag(title);
        AttachDrag(sub);

        Paint += (_, e) =>
        {
            var g = e.Graphics;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;
            g.SmoothingMode = SmoothingMode.AntiAlias;

            BrandAssets.DrawAmbientHero(g, ClientSize.Width, heroH);
            BrandAssets.DrawLogoTile(g, _logo, Icon, new Rectangle(ClientSize.Width / 2 - 28, 22, 56, 56));

            using var divider = new Pen(Color.FromArgb(226, 232, 240), 1f);
            g.DrawLine(divider, 0, heroH, ClientSize.Width, heroH);
        };

        HandleCreated += (_, _) => NativeWin.EnableRoundedCorners(Handle);
        FormClosed += (_, _) => _logo?.Dispose();
        if (!previewOnly)
        {
            Shown += async (_, _) => await StartUpdateAsync();
        }
    }

    private async Task StartUpdateAsync()
    {
        var progress = new Progress<int>(v =>
        {
            int clamped = Math.Clamp(v, 0, 100);
            _bar.Value = clamped;
            _pctLabel.Text = $"{clamped}%";
        });
        var status = new Progress<string>(msg => _statusLabel.Text = msg);
        try
        {
            using var engine = new UpdateEngine();
            await engine.ApplyAsync(_waitPid, _sourceDir, _targetDir, _version, _launchAfter, progress, status, CancellationToken.None);
            _bar.AnimateShimmer = false;
            await Task.Delay(350);
            Close();
        }
        catch (Exception ex)
        {
            _bar.AnimateShimmer = false;
            MessageBox.Show($"Chưa thể hoàn tất cập nhật: {ex.Message}", "TL Browser", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }
}
