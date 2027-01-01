using System.Diagnostics;
using System.Drawing.Drawing2D;
using System.IO.Compression;
using System.Net.Http.Headers;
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

        Application.Run(new SetupForm(localZip, launchAfter: !noLaunch));
        return 0;
    }

    private static string? GetArgValue(string[] args, string name)
    {
        for (int i = 0; i < args.Length - 1; i++)
        {
            if (string.Equals(args[i], name, StringComparison.OrdinalIgnoreCase))
            {
                return args[i + 1];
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
                "Bạn có chắc muốn gỡ cài đặt TL Browser?\n\nDữ liệu hồ sơ cá nhân trong AppData sẽ được giữ nguyên an toàn.",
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
        CancellationToken ct)
    {
        string tempDir = Path.Combine(Path.GetTempPath(), "TLBrowserSetup_" + Guid.NewGuid().ToString("N")[..8]);
        Directory.CreateDirectory(tempDir);
        string zipPath = Path.Combine(tempDir, Program.PortableZipName);

        try
        {
            string? offlineZip = FindOfflinePackage(explicitZip);
            if (offlineZip != null)
            {
                status?.Report("Đang chuẩn bị gói cài đặt cục bộ...");
                progress?.Report(25);
                zipPath = offlineZip;
            }
            else
            {
                status?.Report("Đang kiểm tra phiên bản TL Browser mới nhất...");
                progress?.Report(5);
                string downloadUrl = await ResolveDownloadUrlAsync(ct);

                status?.Report("Đang tải xuống TL Browser...");
                await DownloadWithProgressAsync(downloadUrl, zipPath, progress, status, ct);
            }

            status?.Report("Đang giải nén vào máy tính...");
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
                throw new InvalidDataException($"Gói cài đặt thiếu tệp {Program.AppExeName}.");
            }

            status?.Report("Đang cài đặt TL Browser...");
            progress?.Report(88);
            string installDir = Program.InstallDir;
            Directory.CreateDirectory(installDir);
            await Task.Run(() => CopyDirectoryOverwrite(sourceRoot, installDir), ct);

            // Copy self as uninstaller helper so Settings -> Apps works cleanly
            string selfExe = Environment.ProcessPath ?? "";
            string installedSetup = Path.Combine(installDir, "TLBrowserSetup.exe");
            if (File.Exists(selfExe) && !string.Equals(Path.GetFullPath(selfExe), Path.GetFullPath(installedSetup), StringComparison.OrdinalIgnoreCase))
            {
                try { File.Copy(selfExe, installedSetup, overwrite: true); } catch { }
            }

            status?.Report("Đang tạo lối tắt Desktop & Start Menu...");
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
            status?.Report("Cài đặt hoàn tất! Đang mở TL Browser...");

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
            $"Chưa tìm thấy gói phát hành {Program.PortableZipName} trên GitHub Releases.\n" +
            $"Bạn có thể đặt {Program.PortableZipName} cạnh TLBrowserSetup.exe để cài offline.");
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
        while ((read = await src.ReadAsync(buffer, ct)) > 0)
        {
            await dst.WriteAsync(buffer.AsMemory(0, read), ct);
            readTotal += read;
            if (total.HasValue && total.Value > 0)
            {
                double pct = (double)readTotal / total.Value;
                int bar = 10 + (int)(pct * 65);
                progress?.Report(Math.Min(75, bar));
                status?.Report($"Đang tải xuống TL Browser... {readTotal / 1048576.0:0.0} / {total.Value / 1048576.0:0.0} MB");
            }
            else
            {
                status?.Report($"Đang tải xuống TL Browser... {readTotal / 1048576.0:0.0} MB");
            }
        }
    }

    private static void CopyDirectoryOverwrite(string sourceDir, string targetDir)
    {
        Directory.CreateDirectory(targetDir);
        foreach (string file in Directory.GetFiles(sourceDir))
        {
            string dest = Path.Combine(targetDir, Path.GetFileName(file));
            File.Copy(file, dest, overwrite: true);
        }
        foreach (string dir in Directory.GetDirectories(sourceDir))
        {
            string dest = Path.Combine(targetDir, Path.GetFileName(dir));
            CopyDirectoryOverwrite(dir, dest);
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
        shortcut.Description = "TL Browser — Fast, Private, Multi-Session Browser";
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

internal sealed class SetupForm : Form
{
    private readonly string? _localZip;
    private readonly bool _launchAfter;
    private readonly Label _statusLabel;
    private readonly Label _subLabel;
    private readonly ProgressBar _bar;
    private readonly CancellationTokenSource _cts = new();

    public SetupForm(string? localZip, bool launchAfter)
    {
        _localZip = localZip;
        _launchAfter = launchAfter;

        Text = "Cài đặt TL Browser";
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = true;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(460, 212);
        BackColor = Color.FromArgb(247, 250, 255);
        Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
        try { Icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath!); } catch { }

        var title = new Label
        {
            Text = "TL Browser",
            Font = new Font("Segoe UI", 17f, FontStyle.Bold),
            ForeColor = Color.FromArgb(15, 23, 42),
            AutoSize = true,
            Location = new Point(78, 28)
        };
        Controls.Add(title);

        var tagline = new Label
        {
            Text = "Đa phiên · Proxy · Chặn quảng cáo 100% · Đồng bộ E2EE",
            Font = new Font("Segoe UI", 8.8f, FontStyle.Regular),
            ForeColor = Color.FromArgb(71, 85, 105),
            AutoSize = true,
            Location = new Point(80, 60)
        };
        Controls.Add(tagline);

        _statusLabel = new Label
        {
            Text = "Đang khởi tạo trình cài đặt...",
            Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
            ForeColor = Color.FromArgb(30, 64, 175),
            Location = new Point(28, 108),
            Size = new Size(404, 22)
        };
        Controls.Add(_statusLabel);

        _bar = new ProgressBar
        {
            Location = new Point(28, 136),
            Size = new Size(404, 16),
            Style = ProgressBarStyle.Continuous,
            Minimum = 0,
            Maximum = 100,
            Value = 4
        };
        Controls.Add(_bar);

        _subLabel = new Label
        {
            Text = "Cài đặt cho tài khoản hiện tại • Không cần quyền quản trị viên",
            Font = new Font("Segoe UI", 8.3f),
            ForeColor = Color.FromArgb(100, 116, 139),
            Location = new Point(28, 162),
            Size = new Size(404, 22)
        };
        Controls.Add(_subLabel);

        Paint += (_, e) =>
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            if (Icon != null)
            {
                e.Graphics.DrawIcon(Icon, new Rectangle(24, 28, 44, 44));
            }
            using var pen = new Pen(Color.FromArgb(219, 234, 254), 1);
            e.Graphics.DrawLine(pen, 24, 92, 436, 92);
        };

        FormClosing += (_, _) => _cts.Cancel();
        Shown += async (_, _) => await StartInstallAsync();
    }

    private async Task StartInstallAsync()
    {
        var progress = new Progress<int>(v => _bar.Value = Math.Clamp(v, 0, 100));
        var status = new Progress<string>(msg => _statusLabel.Text = msg);
        try
        {
            using var engine = new InstallerEngine();
            await engine.RunAsync(_localZip, _launchAfter, progress, status, _cts.Token);
            await Task.Delay(500);
            Close();
        }
        catch (OperationCanceledException)
        {
            Close();
        }
        catch (Exception ex)
        {
            _statusLabel.ForeColor = Color.FromArgb(185, 28, 28);
            _statusLabel.Text = "Cài đặt chưa hoàn tất";
            MessageBox.Show(ex.Message, "TL Browser Setup", MessageBoxButtons.OK, MessageBoxIcon.Error);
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
        status?.Report("Đang chờ TL Browser đóng hoàn toàn...");
        progress?.Report(10);

        await Task.Run(() => WaitForProcessesToExit(waitPid, targetDir), ct);

        status?.Report("Đang cập nhật tệp ứng dụng...");
        progress?.Report(40);

        Directory.CreateDirectory(targetDir);
        string selfFull = Path.GetFullPath(Environment.ProcessPath ?? "");
        await Task.Run(() => CopyUpdateFiles(sourceDir, targetDir, selfFull, progress), ct);

        if (!string.IsNullOrWhiteSpace(version))
        {
            TryUpdateUninstallVersion(version.TrimStart('v', 'V'));
        }

        status?.Report("Đang dọn dẹp tệp tạm...");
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

    private static void WaitForProcessesToExit(int waitPid, string targetDir)
    {
        if (waitPid > 0)
        {
            try
            {
                using var p = Process.GetProcessById(waitPid);
                p.WaitForExit(30000);
            }
            catch { }
        }

        string normTarget = Path.GetFullPath(targetDir).TrimEnd('\\') + "\\";
        var deadline = DateTime.UtcNow.AddSeconds(15);
        while (DateTime.UtcNow < deadline)
        {
            bool anyAlive = false;
            foreach (var name in new[] { "TLBrowser", "chrome" })
            {
                foreach (var p in Process.GetProcessesByName(name))
                {
                    try
                    {
                        if (p.Id == Process.GetCurrentProcess().Id) continue;
                        string? path = p.MainModule?.FileName;
                        if (!string.IsNullOrEmpty(path) &&
                            Path.GetFullPath(path).StartsWith(normTarget, StringComparison.OrdinalIgnoreCase))
                        {
                            anyAlive = true;
                        }
                    }
                    catch { }
                    finally { p.Dispose(); }
                }
            }
            if (!anyAlive) break;
            Thread.Sleep(250);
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
            string dstFile = Path.Combine(targetDir, rel);
            if (!string.IsNullOrEmpty(selfFull) &&
                string.Equals(Path.GetFullPath(dstFile), selfFull, StringComparison.OrdinalIgnoreCase))
            {
                done++;
                continue;
            }
            Directory.CreateDirectory(Path.GetDirectoryName(dstFile)!);
            for (int attempt = 0; attempt < 6; attempt++)
            {
                try
                {
                    File.Copy(srcFile, dstFile, overwrite: true);
                    break;
                }
                catch (IOException) when (attempt < 5)
                {
                    Thread.Sleep(300);
                }
                catch (UnauthorizedAccessException) when (attempt < 5)
                {
                    Thread.Sleep(300);
                }
            }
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
    private readonly Label _statusLabel;
    private readonly ProgressBar _bar;

    public UpdateForm(int waitPid, string sourceDir, string targetDir, string version, bool launchAfter)
    {
        _waitPid = waitPid;
        _sourceDir = sourceDir;
        _targetDir = targetDir;
        _version = version;
        _launchAfter = launchAfter;

        Text = "Cập nhật TL Browser";
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = false;
        MinimizeBox = false;
        ControlBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(420, 150);
        BackColor = Color.FromArgb(247, 250, 255);
        Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);
        try { Icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath!); } catch { }

        var title = new Label
        {
            Text = string.IsNullOrWhiteSpace(version) ? "Đang cập nhật TL Browser" : $"Đang cập nhật TL Browser ({version})",
            Font = new Font("Segoe UI", 12f, FontStyle.Bold),
            ForeColor = Color.FromArgb(15, 23, 42),
            Location = new Point(24, 24),
            Size = new Size(372, 26)
        };
        Controls.Add(title);

        _statusLabel = new Label
        {
            Text = "Đang chuẩn bị cập nhật...",
            ForeColor = Color.FromArgb(30, 64, 175),
            Location = new Point(24, 60),
            Size = new Size(372, 22)
        };
        Controls.Add(_statusLabel);

        _bar = new ProgressBar
        {
            Location = new Point(24, 92),
            Size = new Size(372, 16),
            Style = ProgressBarStyle.Continuous,
            Minimum = 0,
            Maximum = 100,
            Value = 5
        };
        Controls.Add(_bar);

        Shown += async (_, _) => await StartUpdateAsync();
    }

    private async Task StartUpdateAsync()
    {
        var progress = new Progress<int>(v => _bar.Value = Math.Clamp(v, 0, 100));
        var status = new Progress<string>(msg => _statusLabel.Text = msg);
        try
        {
            using var engine = new UpdateEngine();
            await engine.ApplyAsync(_waitPid, _sourceDir, _targetDir, _version, _launchAfter, progress, status, CancellationToken.None);
            await Task.Delay(350);
            Close();
        }
        catch (Exception ex)
        {
            MessageBox.Show($"Không thể hoàn tất cập nhật: {ex.Message}", "Cập nhật TL Browser", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }
}
