using System.Diagnostics;
using System.Text;
using System.Text.Json;

namespace InactiveChemist.Ink;

public sealed class PdfStripItem
{
    public string FilePath { get; set; } = "";
    public double Width { get; set; }
    public double Height { get; set; }
    public double Top { get; set; }
}

public sealed class SplitPdfResult
{
    public bool Ok { get; set; }
    public string? Error { get; set; }
    public string? Warning { get; set; }
    public List<PdfStripItem> Strips { get; set; } = new();
    public string? AnswersJson { get; set; }
    public int AnswerCount { get; set; }
    public int McqCount { get; set; }
    public int TrueFalseCount { get; set; }
    public int ShortAnswerCount { get; set; }
}

public sealed class ExtractAnswersResult
{
    public bool Ok { get; set; }
    public string? Error { get; set; }
    public string? Warning { get; set; }
    public string? AnswersJson { get; set; }
    public int McqCount { get; set; }
    public int TrueFalseCount { get; set; }
    public int ShortAnswerCount { get; set; }
    public int TotalCount => McqCount + TrueFalseCount + ShortAnswerCount;
    public bool SolvedByAi { get; set; }
}

/// <summary>
/// Reuses 100% of the existing python-backend/cli.py (PyMuPDF, python-docx, Gemini OCR/solver)
/// directly from the native WinUI 3 app via UTF-8 JSON stdout on background threads (0 UI freeze).
/// </summary>
internal static class PythonBridge
{
    private static readonly UTF8Encoding Utf8NoBom = new(encoderShouldEmitUTF8Identifier: false);

    private static readonly string StripsDir =
        Path.Combine(NotebookDatabase.DataDir, "strips");

    public static string? FindRepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        for (int i = 0; i < 8 && dir != null; i++, dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "python-backend", "cli.py")))
                return dir.FullName;
        }
        return null;
    }

    public static string? FindDistDir()
    {
        var local = Path.Combine(AppContext.BaseDirectory, "dist");
        if (File.Exists(Path.Combine(local, "widgets.html"))) return local;
        var root = FindRepoRoot();
        if (root != null)
        {
            var dev = Path.Combine(root, "dist");
            if (File.Exists(Path.Combine(dev, "widgets.html"))) return dev;
        }
        return null;
    }

    private static (string PythonExe, string CliPy) ResolveBackend()
    {
        var root = FindRepoRoot() ?? AppContext.BaseDirectory;
        var cli = Path.Combine(root, "python-backend", "cli.py");
        if (!File.Exists(cli))
            throw new FileNotFoundException("Không tìm thấy python-backend/cli.py.", cli);

        var embed = Path.Combine(root, "python-embed", "python.exe");
        var py = File.Exists(embed) ? embed : "python";
        return (py, cli);
    }

    private static Task<JsonDocument> RunCliAsync(
        IEnumerable<string> args,
        string? apiKey = null,
        string? model = null,
        Action<string, double?>? onProgress = null) =>
        Task.Run(async () =>
        {
            var (py, cli) = ResolveBackend();
            var psi = new ProcessStartInfo
            {
                FileName = py,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8,
            };
            psi.Environment["PYTHONIOENCODING"] = "utf-8";
            psi.ArgumentList.Add(cli);
            if (!string.IsNullOrWhiteSpace(apiKey)) { psi.ArgumentList.Add("--api-key"); psi.ArgumentList.Add(apiKey.Trim()); }
            if (!string.IsNullOrWhiteSpace(model)) { psi.ArgumentList.Add("--model"); psi.ArgumentList.Add(model.Trim()); }
            foreach (var a in args) psi.ArgumentList.Add(a);

            using var proc = Process.Start(psi) ?? throw new InvalidOperationException("Không khởi chạy được Python backend.");
            string? lastJsonLine = null;
            var errTask = proc.StandardError.ReadToEndAsync();

            while (await proc.StandardOutput.ReadLineAsync() is { } line)
            {
                if (string.IsNullOrWhiteSpace(line)) continue;
                var trimmed = line.Trim();
                if (!trimmed.StartsWith('{')) continue;
                // Only probe short lines for progress events; skip probing multi-MB result JSON twice
                if (trimmed.Length < 1024 && trimmed.Contains("\"event\""))
                {
                    try
                    {
                        using var probe = JsonDocument.Parse(trimmed);
                        if (probe.RootElement.TryGetProperty("event", out var ev) && ev.GetString() == "progress")
                        {
                            int cur = probe.RootElement.TryGetProperty("current", out var c) ? c.GetInt32() : 0;
                            int tot = probe.RootElement.TryGetProperty("total", out var t) ? t.GetInt32() : 0;
                            string msg = probe.RootElement.TryGetProperty("label", out var l) ? l.GetString() ?? ""
                                : (probe.RootElement.TryGetProperty("message", out var m) ? m.GetString() ?? "" : "");
                            double? pct = tot > 0 ? Math.Clamp(cur * 100.0 / tot, 0, 100) : null;
                            onProgress?.Invoke(tot > 0 ? $"Đang xử lý {cur}/{tot} {msg}".Trim() : msg, pct);
                            continue;
                        }
                    }
                    catch { }
                }
                lastJsonLine = trimmed;
            }

            await proc.WaitForExitAsync();
            var errText = await errTask;
            if (string.IsNullOrEmpty(lastJsonLine))
                throw new InvalidOperationException(string.IsNullOrWhiteSpace(errText) ? "Python backend không trả kết quả." : errText.Trim());

            return JsonDocument.Parse(lastJsonLine);
        });

    public static async Task<SplitPdfResult> SplitPdfAsync(
        string pdfPath,
        string pageId,
        int gapP1,
        int gapP2,
        int gapP3,
        bool fullRes,
        bool extractAnswers,
        string? apiKey,
        string? model,
        Action<string, double?>? onProgress = null)
    {
        var args = new List<string> { "split-pdf", "--input", pdfPath };
        if (fullRes)
        {
            args.Add("--full-res");
            args.Add("--skip-answers");
        }
        else
        {
            args.Add("--gap-px"); args.Add(gapP1.ToString());
            args.Add("--gap-p1"); args.Add(gapP1.ToString());
            args.Add("--gap-p2"); args.Add(gapP2.ToString());
            args.Add("--gap-p3"); args.Add(gapP3.ToString());
            if (extractAnswers) { args.Add("--extract-answers"); args.Add("--use-gemini"); }
            else args.Add("--skip-answers");
        }

        onProgress?.Invoke(extractAnswers ? "Đang tách câu hỏi PDF & bóc đáp án…" : "Đang tách câu hỏi PDF bằng PyMuPDF…", null);
        using var doc = await RunCliAsync(args, apiKey, model, onProgress);

        return await Task.Run(async () =>
        {
            var root = doc.RootElement;
            if (root.TryGetProperty("ok", out var okEl) && !okEl.GetBoolean())
            {
                return new SplitPdfResult { Ok = false, Error = root.TryGetProperty("error", out var e) ? e.GetString() : "Lỗi split-pdf" };
            }

            Directory.CreateDirectory(StripsDir);
            var result = new SplitPdfResult
            {
                Ok = true,
                Warning = root.TryGetProperty("warning", out var w) && w.ValueKind == JsonValueKind.String ? w.GetString() : null,
            };

            if (root.TryGetProperty("pages", out var pagesEl) && pagesEl.ValueKind == JsonValueKind.Array)
            {
                int total = pagesEl.GetArrayLength();
                int idx = 0;
                const double targetW = 960;
                double fallbackY = 40;

                foreach (var p in pagesEl.EnumerateArray())
                {
                    // pdf_splitter.py emits "dataURL" (uppercase URL)
                    string dataUrl = "";
                    if (p.TryGetProperty("dataURL", out var du1)) dataUrl = du1.GetString() ?? "";
                    else if (p.TryGetProperty("dataUrl", out var du2)) dataUrl = du2.GetString() ?? "";
                    if (string.IsNullOrEmpty(dataUrl)) { idx++; continue; }

                    int comma = dataUrl.IndexOf(',');
                    var bytes = Convert.FromBase64String(comma >= 0 ? dataUrl[(comma + 1)..] : dataUrl);
                    var file = Path.Combine(StripsDir, $"{pageId}_{idx:D4}.png");
                    await File.WriteAllBytesAsync(file, bytes);

                    double dispW = p.TryGetProperty("displayWidth", out var dwEl) && dwEl.GetDouble() > 0
                        ? dwEl.GetDouble()
                        : (p.TryGetProperty("width", out var wEl) ? wEl.GetDouble() : targetW);
                    double dispH = p.TryGetProperty("displayHeight", out var dhEl) && dhEl.GetDouble() > 0
                        ? dhEl.GetDouble()
                        : (p.TryGetProperty("height", out var hEl) ? hEl.GetDouble() : 600);
                    double scale = targetW / Math.Max(1, dispW);
                    double scaledH = Math.Max(1, Math.Round(dispH * scale));

                    // Use exact precomputed y from pdf_splitter.py (already includes P.I / P.II / P.III gaps & seamless continuations!)
                    double topY = p.TryGetProperty("y", out var yEl)
                        ? 40 + Math.Round(yEl.GetDouble() * scale)
                        : fallbackY;

                    result.Strips.Add(new PdfStripItem { FilePath = file, Width = targetW, Height = scaledH, Top = topY });
                    fallbackY = topY + scaledH + (fullRes ? 20 : 0);
                    idx++;
                    if (total > 0 && (idx % 3 == 0 || idx == total))
                        onProgress?.Invoke($"Đang nạp khối câu hỏi {idx}/{total}…", idx * 100.0 / total);
                }
            }

            if (root.TryGetProperty("answerKey", out var ak) && ak.ValueKind == JsonValueKind.Object)
            {
                var (mcq, tf, sa) = CountAnswers(ak);
                int count = mcq + tf + sa;
                if (count > 0)
                {
                    result.AnswersJson = ak.GetRawText();
                    result.AnswerCount = count;
                    result.McqCount = mcq;
                    result.TrueFalseCount = tf;
                    result.ShortAnswerCount = sa;
                }
            }

            return result;
        });
    }

    private static (int Mcq, int TrueFalse, int ShortAnswer) CountAnswers(JsonElement ak)
    {
        int mcq = ak.TryGetProperty("mcq", out var m) && m.ValueKind == JsonValueKind.Array ? m.GetArrayLength() : 0;
        int tf = ak.TryGetProperty("true_false", out var t) && t.ValueKind == JsonValueKind.Array ? t.GetArrayLength() : 0;
        int sa = ak.TryGetProperty("short_answer", out var s) && s.ValueKind == JsonValueKind.Array ? s.GetArrayLength() : 0;
        return (mcq, tf, sa);
    }

    public static async Task<ExtractAnswersResult> ExtractAnswersAsync(
        string inputPath,
        bool useGemini,
        bool solveWithAi,
        string? apiKey,
        string? model,
        Action<string, double?>? onProgress = null)
    {
        var args = new List<string> { "extract-answers", "--input", inputPath };
        if (useGemini) args.Add("--use-gemini");
        if (solveWithAi) args.Add("--solve-with-ai");

        onProgress?.Invoke(
            solveWithAi ? "Gemini AI đang đọc và giải đề thi…" : "Đang bóc tách bảng đáp án…",
            null);

        using var doc = await RunCliAsync(args, apiKey, model, onProgress);
        var root = doc.RootElement;
        if (root.TryGetProperty("ok", out var okEl) && !okEl.GetBoolean())
        {
            return new ExtractAnswersResult
            {
                Ok = false,
                Error = root.TryGetProperty("error", out var e) ? e.GetString() : "Lỗi bóc tách / giải đáp án",
            };
        }

        var res = new ExtractAnswersResult
        {
            Ok = true,
            Warning = root.TryGetProperty("warning", out var w) && w.ValueKind == JsonValueKind.String ? w.GetString() : null,
            SolvedByAi = root.TryGetProperty("solvedByAi", out var sEl) && sEl.ValueKind == JsonValueKind.True,
        };

        if (root.TryGetProperty("answers", out var ans) && ans.ValueKind == JsonValueKind.Object)
        {
            var (mcq, tf, sa) = CountAnswers(ans);
            res.McqCount = mcq;
            res.TrueFalseCount = tf;
            res.ShortAnswerCount = sa;
            if (mcq + tf + sa > 0)
                res.AnswersJson = ans.GetRawText();
        }

        return res;
    }

    public static async Task<(bool Ok, string Message)> ExportAnswersDocxAsync(string answersJson, string outputDocx, string title)
    {
        var tmp = Path.Combine(Path.GetTempPath(), $"ic-ans-{Guid.NewGuid():N}.json");
        await File.WriteAllTextAsync(tmp, answersJson, Utf8NoBom);
        try
        {
            using var doc = await RunCliAsync(["export-answers-docx", "--input-json", tmp, "--output", outputDocx, "--title", title]);
            var ok = !doc.RootElement.TryGetProperty("ok", out var o) || o.GetBoolean();
            var err = doc.RootElement.TryGetProperty("error", out var e) ? e.GetString() : null;
            return (ok, ok ? $"Đã xuất đáp án: {Path.GetFileName(outputDocx)}" : (err ?? "Lỗi xuất đáp án"));
        }
        finally { try { File.Delete(tmp); } catch { } }
    }

    public static async Task<(bool Ok, string Message)> OcrToDocxAsync(
        IReadOnlyList<string> inputPaths,
        string outputDocx,
        string? apiKey,
        string? model,
        Action<string, double?>? onProgress)
    {
        var tmp = Path.Combine(Path.GetTempPath(), $"ic-ocr-{Guid.NewGuid():N}.json");
        await File.WriteAllTextAsync(tmp, JsonSerializer.Serialize(new { inputs = inputPaths }), Utf8NoBom);
        try
        {
            using var doc = await RunCliAsync(["ocr-docx", "--inputs-json", tmp, "--output", outputDocx], apiKey, model, onProgress);
            var ok = !doc.RootElement.TryGetProperty("ok", out var o) || o.GetBoolean();
            var err = doc.RootElement.TryGetProperty("error", out var e) ? e.GetString() : null;
            return (ok, ok ? $"Đã xuất Word OCR: {Path.GetFileName(outputDocx)}" : (err ?? "Lỗi OCR"));
        }
        finally { try { File.Delete(tmp); } catch { } }
    }

    public static async Task<(bool Ok, string Message)> ExportPdfAsync(IReadOnlyList<string> pngPaths, string outputPdf, string pageMode = "fit")
    {
        var manifest = Path.Combine(Path.GetTempPath(), $"ic-pdf-{Guid.NewGuid():N}.json");
        // cli.py _run_export_pdf expects { "images": ["path1.png", "path2.png", ...] }
        await File.WriteAllTextAsync(manifest, JsonSerializer.Serialize(new { images = pngPaths }), Utf8NoBom);
        try
        {
            using var doc = await RunCliAsync(["export-pdf", "--manifest", manifest, "--output", outputPdf, "--page-mode", pageMode]);
            var ok = !doc.RootElement.TryGetProperty("ok", out var o) || o.GetBoolean();
            var err = doc.RootElement.TryGetProperty("error", out var e) ? e.GetString() : null;
            return (ok, ok ? $"Đã xuất PDF: {Path.GetFileName(outputPdf)}" : (err ?? "Lỗi xuất PDF"));
        }
        finally { try { File.Delete(manifest); } catch { } }
    }
}
