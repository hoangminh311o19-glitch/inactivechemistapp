using System.Diagnostics;
using System.IO.Compression;
using System.Net.Http;
using System.Text.Json;

namespace InactiveChemist.Ink;

public sealed record UpdateCheckResult(
    bool HasUpdate,
    string LatestTag,
    string? DownloadUrl,
    string? AssetName,
    string Message,
    string? ReleaseNotes = null);

/// <summary>
/// Lightweight GitHub Releases updater + portable notebook backup/restore (.zip).
/// </summary>
internal static class UpdateChecker
{
    public const string CurrentVersion = "2.0.7";
    private const string RepoApiUrl = "https://api.github.com/repos/hoangminh311o19-glitch/inactivechemistapp/releases/latest";

    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(20) };

    static UpdateChecker()
    {
        Http.DefaultRequestHeaders.UserAgent.ParseAdd($"InactiveChemistNative/{CurrentVersion}");
        Http.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
    }

    public static async Task<UpdateCheckResult> CheckLatestAsync()
    {
        try
        {
            using var resp = await Http.GetAsync(RepoApiUrl);
            if (!resp.IsSuccessStatusCode)
                return new(false, CurrentVersion, null, null, $"Không kiểm tra được (HTTP {(int)resp.StatusCode}).");

            var json = await resp.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            string tag = root.TryGetProperty("tag_name", out var t) ? (t.GetString() ?? "").TrimStart('v', 'V') : "";

            string? url = null;
            string? name = null;
            if (root.TryGetProperty("assets", out var assets) && assets.ValueKind == JsonValueKind.Array)
            {
                foreach (var a in assets.EnumerateArray())
                {
                    var an = a.TryGetProperty("name", out var n) ? n.GetString() ?? "" : "";
                    if (an.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) &&
                        an.Contains("Native", StringComparison.OrdinalIgnoreCase))
                    {
                        name = an;
                        url = a.TryGetProperty("browser_download_url", out var u) ? u.GetString() : null;
                        break;
                    }
                }
            }

            if (Version.TryParse(tag.Split('-')[0], out var latestVer) &&
                Version.TryParse(CurrentVersion, out var curVer) &&
                latestVer > curVer &&
                !string.IsNullOrEmpty(url))
            {
                string? body = root.TryGetProperty("body", out var b) && b.ValueKind == JsonValueKind.String ? b.GetString() : null;
                return new(true, tag, url, name, $"Có bản mới v{tag} sẵn sàng tải!", body);
            }

            return new(false, string.IsNullOrEmpty(tag) ? CurrentVersion : tag, null, null, $"Bạn đang dùng bản mới nhất (v{CurrentVersion}).");
        }
        catch (Exception ex)
        {
            return new(false, CurrentVersion, null, null, $"Không kiểm tra được cập nhật: {ex.Message}");
        }
    }

    public static async Task<string> DownloadInstallerAsync(string url, string assetName, Action<double?> onProgress)
    {
        var dest = Path.Combine(Path.GetTempPath(), assetName);
        using var resp = await Http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead);
        resp.EnsureSuccessStatusCode();
        long? total = resp.Content.Headers.ContentLength;
        await using var src = await resp.Content.ReadAsStreamAsync();
        await using var dst = File.Create(dest);
        var buf = new byte[65536];
        long readTotal = 0;
        int n;
        while ((n = await src.ReadAsync(buf)) > 0)
        {
            await dst.WriteAsync(buf.AsMemory(0, n));
            readTotal += n;
            if (total is > 0) onProgress(readTotal * 100.0 / total.Value);
        }
        return dest;
    }

    public static void LaunchInstaller(string exePath)
    {
        Process.Start(new ProcessStartInfo { FileName = exePath, UseShellExecute = true });
    }

    // ── Portable Notebook Backup / Restore (.zip) ──

    public static Task ExportBackupZipAsync(string zipPath) => Task.Run(() =>
    {
        if (File.Exists(zipPath)) File.Delete(zipPath);
        using var zip = ZipFile.Open(zipPath, ZipArchiveMode.Create);
        var dbPath = Path.Combine(NotebookDatabase.DataDir, "notebooks.db");
        if (File.Exists(dbPath)) zip.CreateEntryFromFile(dbPath, "notebooks.db");

        foreach (var sub in new[] { "ink", "strips" })
        {
            var dir = Path.Combine(NotebookDatabase.DataDir, sub);
            if (!Directory.Exists(dir)) continue;
            foreach (var f in Directory.GetFiles(dir))
                zip.CreateEntryFromFile(f, $"{sub}/{Path.GetFileName(f)}");
        }
    });

    public static Task ImportBackupZipAsync(string zipPath) => Task.Run(() =>
    {
        Directory.CreateDirectory(NotebookDatabase.DataDir);
        Directory.CreateDirectory(NotebookDatabase.InkDir);
        Directory.CreateDirectory(Path.Combine(NotebookDatabase.DataDir, "strips"));
        using var zip = ZipFile.OpenRead(zipPath);
        foreach (var entry in zip.Entries)
        {
            if (string.IsNullOrEmpty(entry.Name)) continue;
            var dest = Path.GetFullPath(Path.Combine(NotebookDatabase.DataDir, entry.FullName));
            if (!dest.StartsWith(NotebookDatabase.DataDir, StringComparison.OrdinalIgnoreCase)) continue;
            Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
            entry.ExtractToFile(dest, overwrite: true);
        }
    });
}
