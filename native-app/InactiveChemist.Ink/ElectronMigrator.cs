using System.Text;
using System.Text.Json;
using Windows.Foundation;
using Windows.Storage.Streams;
using Windows.UI;
using WInk = Windows.UI.Input.Inking;

namespace InactiveChemist.Ink;

public sealed record MigrationSummary(int NotebooksImported, int PagesImported, int StrokesConverted, int ObjectsImported);

/// <summary>
/// Reads notebooks directly from the legacy Electron app's Chromium IndexedDB
/// (%APPDATA%\Inactive Chemist\IndexedDB\*.indexeddb.blob), decompresses Blink Snappy blobs
/// in native C#, and imports Notebooks, Pages, PDF strips, inserted objects, AND converts
/// Excalidraw freedraw strokes into native DirectInk (.isf) strokes with 1:1 alignment.
/// </summary>
internal static class ElectronMigrator
{
    private const double BoardWidth = 1120;
    private const double TargetPageWidth = 960;
    private const double TargetLeft = (BoardWidth - TargetPageWidth) / 2.0; // 80
    private const double TargetTop = 40;

    private static readonly string StripsDir = Path.Combine(NotebookDatabase.DataDir, "strips");

    public static string? FindElectronBlobFile()
    {
        var appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        foreach (var folderName in new[] { "Inactive Chemist", "inactive-chemist" })
        {
            var idbDir = Path.Combine(appData, folderName, "IndexedDB");
            if (!Directory.Exists(idbDir)) continue;

            // Find the largest/newest blob file inside *.indexeddb.blob
            var blobs = Directory.GetFiles(idbDir, "*", SearchOption.AllDirectories)
                .Where(f => f.Contains(".indexeddb.blob", StringComparison.OrdinalIgnoreCase))
                .Select(f => new FileInfo(f))
                .Where(fi => fi.Length > 1024)
                .OrderByDescending(fi => fi.LastWriteTimeUtc)
                .ThenByDescending(fi => fi.Length)
                .ToList();

            if (blobs.Count > 0) return blobs[0].FullName;
        }
        return null;
    }

    public static Task<MigrationSummary> ImportFromElectronAsync(
        NotebookDatabase db,
        string? customFilePath,
        Action<string, double?>? onProgress = null) =>
        Task.Run(async () =>
        {
            var blobPath = customFilePath ?? FindElectronBlobFile();
            if (string.IsNullOrEmpty(blobPath) || !File.Exists(blobPath))
                throw new FileNotFoundException("Không tìm thấy dữ liệu bản Electron cũ trong %APPDATA%\\Inactive Chemist\\IndexedDB.");

            onProgress?.Invoke("Đang giải nén dữ liệu sổ tay từ bản Electron cũ…", 5);
            string jsonText = ExtractJsonFromBlobOrFile(blobPath);

            onProgress?.Invoke("Đang phân tích cấu trúc sổ tay & trang…", 18);
            using var doc = JsonDocument.Parse(jsonText);
            var root = doc.RootElement;
            if (!root.TryGetProperty("state", out var stateEl)) stateEl = root;
            if (!stateEl.TryGetProperty("notebooks", out var nbsEl) || nbsEl.ValueKind != JsonValueKind.Array)
                throw new InvalidDataException("Không tìm thấy danh sách sổ tay trong dữ liệu Electron.");

            string globalBg = stateEl.TryGetProperty("background", out var bgEl) && bgEl.GetString() == "chalkboard"
                ? "board" : "white";

            // Count total pages for smooth progress reporting
            int totalPages = 0;
            foreach (var nb in nbsEl.EnumerateArray())
                if (nb.TryGetProperty("pages", out var ps) && ps.ValueKind == JsonValueKind.Array)
                    totalPages += ps.GetArrayLength();

            Directory.CreateDirectory(StripsDir);
            int nbCount = 0, pageCount = 0, totalStrokes = 0, totalObjects = 0;
            int donePages = 0;

            foreach (var nbEl in nbsEl.EnumerateArray())
            {
                string nbName = nbEl.TryGetProperty("name", out var nEl) ? (nEl.GetString() ?? "Sổ tay Electron") : "Sổ tay Electron";
                var nbRec = db.CreateNotebook($"{nbName} (Electron)");
                nbCount++;

                if (!nbEl.TryGetProperty("pages", out var pagesEl) || pagesEl.ValueKind != JsonValueKind.Array)
                    continue;

                foreach (var pgEl in pagesEl.EnumerateArray())
                {
                    donePages++;
                    string pgTitle = pgEl.TryGetProperty("title", out var tEl) ? (tEl.GetString() ?? $"Trang {donePages}") : $"Trang {donePages}";
                    double pct = 20 + (totalPages > 0 ? donePages * 75.0 / totalPages : 75);
                    onProgress?.Invoke($"Đang chuyển trang {donePages}/{totalPages}: {pgTitle}", pct);

                    string? srcPdf = pgEl.TryGetProperty("sourcePdfPath", out var spEl) && spEl.ValueKind == JsonValueKind.String
                        ? spEl.GetString() : null;
                    string pattern = pgEl.TryGetProperty("pattern", out var ptEl) ? (ptEl.GetString() ?? "none") : "none";
                    string grid = pattern switch { "ruled" => "ruled", "grid" => "squares", "hex" => "hex", _ => "none" };

                    var pgRec = db.CreatePage(nbRec.Id, pgTitle, srcPdf, globalBg, grid);
                    pageCount++;

                    if (!pgEl.TryGetProperty("scene", out var sceneEl) || sceneEl.ValueKind != JsonValueKind.Object)
                        continue;

                    var filesMap = new Dictionary<string, (string DataUrl, string Mime)>();
                    if (sceneEl.TryGetProperty("files", out var filesEl) && filesEl.ValueKind == JsonValueKind.Object)
                    {
                        foreach (var prop in filesEl.EnumerateObject())
                        {
                            string du = prop.Value.TryGetProperty("dataURL", out var duEl) ? duEl.GetString() ?? "" : "";
                            string mime = prop.Value.TryGetProperty("mimeType", out var mEl) ? mEl.GetString() ?? "image/png" : "image/png";
                            if (!string.IsNullOrEmpty(du)) filesMap[prop.Name] = (du, mime);
                        }
                    }

                    if (!sceneEl.TryGetProperty("elements", out var elemsEl) || elemsEl.ValueKind != JsonValueKind.Array)
                        continue;

                    // First pass: collect active elements & compute bounding box for 1:1 alignment
                    var activeElems = new List<JsonElement>();
                    double minLockedX = double.MaxValue, minLockedY = double.MaxValue, maxLockedW = 0;
                    double minAllX = double.MaxValue, minAllY = double.MaxValue;

                    foreach (var el in elemsEl.EnumerateArray())
                    {
                        if (el.TryGetProperty("isDeleted", out var del) && del.ValueKind == JsonValueKind.True) continue;
                        activeElems.Add(el);
                        double x = el.TryGetProperty("x", out var xEl) ? xEl.GetDouble() : 0;
                        double y = el.TryGetProperty("y", out var yEl) ? yEl.GetDouble() : 0;
                        double w = el.TryGetProperty("width", out var wEl) ? wEl.GetDouble() : 0;
                        if (x < minAllX) minAllX = x;
                        if (y < minAllY) minAllY = y;

                        string type = el.TryGetProperty("type", out var tyEl) ? tyEl.GetString() ?? "" : "";
                        bool locked = el.TryGetProperty("locked", out var lkEl) && lkEl.ValueKind == JsonValueKind.True;
                        if (type == "image" && locked && w > 100)
                        {
                            if (x < minLockedX) minLockedX = x;
                            if (y < minLockedY) minLockedY = y;
                            if (w > maxLockedW) maxLockedW = w;
                        }
                    }

                    double scale = maxLockedW > 100 ? TargetPageWidth / maxLockedW : 1.0;
                    double originX = minLockedX < double.MaxValue ? minLockedX : (minAllX < double.MaxValue ? minAllX : 0);
                    double originY = minLockedY < double.MaxValue ? minLockedY : (minAllY < double.MaxValue ? minAllY : 0);
                    double offsetX = TargetLeft - originX * scale;
                    double offsetY = TargetTop - originY * scale;

                    var strips = new List<PdfStripItem>();
                    var strokeContainer = new WInk.InkStrokeContainer();
                    var strokeBuilder = new WInk.InkStrokeBuilder();
                    int stripIdx = 0;
                    int objZ = 0;

                    foreach (var el in activeElems)
                    {
                        string type = el.TryGetProperty("type", out var tyEl) ? tyEl.GetString() ?? "" : "";
                        double ex = el.TryGetProperty("x", out var xEl) ? xEl.GetDouble() : 0;
                        double ey = el.TryGetProperty("y", out var yEl) ? yEl.GetDouble() : 0;
                        double ew = el.TryGetProperty("width", out var wEl) ? Math.Abs(wEl.GetDouble()) : 100;
                        double eh = el.TryGetProperty("height", out var hEl) ? Math.Abs(hEl.GetDouble()) : 40;
                        bool locked = el.TryGetProperty("locked", out var lkEl) && lkEl.ValueKind == JsonValueKind.True;

                        double tx = ex * scale + offsetX;
                        double ty = ey * scale + offsetY;
                        double tw = Math.Max(1, ew * scale);
                        double th = Math.Max(1, eh * scale);

                        if (type == "image")
                        {
                            string fid = el.TryGetProperty("fileId", out var fEl) ? fEl.GetString() ?? "" : "";
                            if (!filesMap.TryGetValue(fid, out var fileInfo)) continue;
                            int comma = fileInfo.DataUrl.IndexOf(',');
                            if (comma < 0) continue;
                            string b64 = fileInfo.DataUrl[(comma + 1)..];
                            bool isSvg = fileInfo.Mime.Contains("svg", StringComparison.OrdinalIgnoreCase);

                            if (locked && !isSvg)
                            {
                                var bytes = Convert.FromBase64String(b64);
                                var stripPath = Path.Combine(StripsDir, $"{pgRec.Id}_{stripIdx:D4}.png");
                                await File.WriteAllBytesAsync(stripPath, bytes);
                                strips.Add(new PdfStripItem { FilePath = stripPath, Width = tw, Height = th, Top = Math.Max(0, ty) });
                                stripIdx++;
                            }
                            else if (!isSvg)
                            {
                                db.UpsertObject(new BoardObjectRecord
                                {
                                    PageId = pgRec.Id,
                                    Kind = "image",
                                    X = Math.Max(0, tx),
                                    Y = Math.Max(0, ty),
                                    Width = tw,
                                    Height = th,
                                    Payload = b64,
                                    ZIndex = objZ++,
                                });
                                totalObjects++;
                            }
                        }
                        else if (type == "text")
                        {
                            string text = el.TryGetProperty("text", out var txEl) ? txEl.GetString() ?? "" : "";
                            if (!string.IsNullOrWhiteSpace(text))
                            {
                                db.UpsertObject(new BoardObjectRecord
                                {
                                    PageId = pgRec.Id,
                                    Kind = "text",
                                    X = Math.Max(0, tx),
                                    Y = Math.Max(0, ty),
                                    Width = Math.Max(60, tw + 16),
                                    Height = Math.Max(36, th + 8),
                                    Payload = text,
                                    MetaJson = globalBg == "board" ? "dark" : "light",
                                    ZIndex = objZ++,
                                });
                                totalObjects++;
                            }
                        }
                        else if (type == "freedraw" && el.TryGetProperty("points", out var ptsEl) && ptsEl.ValueKind == JsonValueKind.Array)
                        {
                            var inkPts = new List<WInk.InkPoint>();
                            JsonElement pressuresEl = default;
                            bool hasPressures = el.TryGetProperty("pressures", out pressuresEl) && pressuresEl.ValueKind == JsonValueKind.Array;
                            int pIdx = 0;

                            foreach (var pt in ptsEl.EnumerateArray())
                            {
                                if (pt.ValueKind != JsonValueKind.Array || pt.GetArrayLength() < 2) continue;
                                double px = (ex + pt[0].GetDouble()) * scale + offsetX;
                                double py = (ey + pt[1].GetDouble()) * scale + offsetY;
                                float pressure = 0.5f;
                                if (hasPressures && pIdx < pressuresEl.GetArrayLength())
                                    pressure = Math.Clamp((float)pressuresEl[pIdx].GetDouble(), 0.05f, 1.0f);
                                inkPts.Add(new WInk.InkPoint(new Point(Math.Max(0, px), Math.Max(0, py)), pressure));
                                pIdx++;
                            }

                            if (inkPts.Count > 0)
                            {
                                string colHex = el.TryGetProperty("strokeColor", out var cEl) ? cEl.GetString() ?? "#111111" : "#111111";
                                double sw = el.TryGetProperty("strokeWidth", out var swEl) ? swEl.GetDouble() : 1.0;
                                double opacity = el.TryGetProperty("opacity", out var opEl) ? opEl.GetDouble() : 100.0;
                                bool isHighlighter = opacity < 85.0;

                                var da = new WInk.InkDrawingAttributes
                                {
                                    Color = PenPreset.ParseHex(colHex),
                                    FitToCurve = true,
                                    IgnorePressure = isHighlighter,
                                    DrawAsHighlighter = isHighlighter,
                                    PenTip = isHighlighter ? WInk.PenTipShape.Rectangle : WInk.PenTipShape.Circle,
                                    Size = isHighlighter
                                        ? new Size(Math.Max(4, sw * 2.5 * scale), Math.Max(10, sw * 5.0 * scale))
                                        : new Size(Math.Clamp(sw * 1.4 * scale, 0.5, 16), Math.Clamp(sw * 1.4 * scale, 0.5, 16)),
                                };
                                strokeBuilder.SetDefaultDrawingAttributes(da);
                                var stroke = strokeBuilder.CreateStrokeFromInkPoints(inkPts, System.Numerics.Matrix3x2.Identity);
                                strokeContainer.AddStroke(stroke);
                                totalStrokes++;
                            }
                        }
                    }

                    if (strips.Count > 0)
                    {
                        strips.Sort((a, b) => a.Top.CompareTo(b.Top));
                        pgRec.PdfStripsJson = JsonSerializer.Serialize(strips);
                        db.UpdatePage(pgRec);
                    }

                    if (strokeContainer.GetStrokes().Count > 0)
                    {
                        var inkPath = NotebookDatabase.InkPathFor(pgRec.Id);
                        using var fs = File.Create(inkPath);
                        using var os = fs.AsOutputStream();
                        await strokeContainer.SaveAsync(os);
                        await os.FlushAsync();
                    }
                }
            }

            onProgress?.Invoke("Hoàn tất chuyển dữ liệu từ Electron!", 100);
            return new MigrationSummary(nbCount, pageCount, totalStrokes, totalObjects);
        });

    /// <summary>
    /// Decodes a Chromium Blink IndexedDB blob (Snappy-compressed or raw V8 SerializedScriptValue)
    /// or plain UTF-8 JSON file into the Zustand persisted JSON string.
    /// </summary>
    private static string ExtractJsonFromBlobOrFile(string path)
    {
        var raw = File.ReadAllBytes(path);
        if (raw.Length == 0) throw new InvalidDataException("File dữ liệu trống.");

        // Plain JSON file?
        if (raw[0] == (byte)'{' || (raw.Length >= 3 && raw[0] == 0xEF && raw[1] == 0xBB && raw[2] == 0xBF))
            return Encoding.UTF8.GetString(raw).TrimStart('\uFEFF');

        // Chromium Blink IndexedDB Snappy wrapper: magic 0xFF 0x11 0x02
        byte[] payload = (raw.Length > 4 && raw[0] == 0xFF && raw[1] == 0x11 && raw[2] == 0x02)
            ? DecompressSnappy(raw, 3)
            : raw;

        // Locate UTF-16LE `{"state":` (V8 two-byte string) or UTF-8 `{"state":` (V8 one-byte string)
        ReadOnlySpan<byte> utf16Marker = "{\"state\":"u8.Length > 0 ? Encoding.Unicode.GetBytes("{\"state\":") : [];
        int idx16 = payload.AsSpan().IndexOf(utf16Marker);
        if (idx16 >= 0)
        {
            int byteLen = (payload.Length - idx16) & ~1;
            string s = Encoding.Unicode.GetString(payload, idx16, byteLen);
            int lastBrace = s.LastIndexOf('}');
            return lastBrace > 0 ? s[..(lastBrace + 1)] : s;
        }

        ReadOnlySpan<byte> utf8Marker = "{\"state\":"u8;
        int idx8 = payload.AsSpan().IndexOf(utf8Marker);
        if (idx8 >= 0)
        {
            string s = Encoding.UTF8.GetString(payload, idx8, payload.Length - idx8);
            int lastBrace = s.LastIndexOf('}');
            return lastBrace > 0 ? s[..(lastBrace + 1)] : s;
        }

        throw new InvalidDataException("Không nhận diện được định dạng dữ liệu IndexedDB của Electron.");
    }

    /// <summary>Fast pure-C# Snappy block decompressor (~150ms for 180MB).</summary>
    private static byte[] DecompressSnappy(byte[] src, int offset)
    {
        int i = offset, shift = 0;
        long uncompressedLen = 0;
        while (i < src.Length)
        {
            byte c = src[i++];
            uncompressedLen |= (long)(c & 0x7F) << shift;
            if ((c & 0x80) == 0) break;
            shift += 7;
        }

        var dst = new byte[uncompressedLen];
        int o = 0;

        while (i < src.Length && o < dst.Length)
        {
            byte tag = src[i++];
            int tagType = tag & 3;
            if (tagType == 0)
            {
                int len = tag >> 2;
                if (len < 60) len += 1;
                else
                {
                    int extra = len - 59;
                    len = 0;
                    for (int b = 0; b < extra; b++) len |= src[i++] << (8 * b);
                    len += 1;
                }
                System.Buffer.BlockCopy(src, i, dst, o, len);
                i += len;
                o += len;
            }
            else
            {
                int len, copyOffset;
                if (tagType == 1)
                {
                    len = ((tag >> 2) & 7) + 4;
                    copyOffset = ((tag & 0xE0) << 3) | src[i++];
                }
                else if (tagType == 2)
                {
                    len = (tag >> 2) + 1;
                    copyOffset = src[i] | (src[i + 1] << 8);
                    i += 2;
                }
                else
                {
                    len = (tag >> 2) + 1;
                    copyOffset = src[i] | (src[i + 1] << 8) | (src[i + 2] << 16) | (src[i + 3] << 24);
                    i += 4;
                }

                int srcPos = o - copyOffset;
                if (copyOffset >= len)
                {
                    System.Buffer.BlockCopy(dst, srcPos, dst, o, len);
                    o += len;
                }
                else
                {
                    for (int k = 0; k < len; k++) dst[o++] = dst[srcPos + k];
                }
            }
        }
        return dst;
    }
}
