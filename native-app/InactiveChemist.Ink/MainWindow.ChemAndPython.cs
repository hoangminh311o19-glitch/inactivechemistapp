using Microsoft.Graphics.Canvas;
using Microsoft.Graphics.Canvas.Geometry;
using Microsoft.UI;
using System.Numerics;
using WInk = Windows.UI.Input.Inking;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.Web.WebView2.Core;
using System.Text.Json;
using Windows.ApplicationModel.DataTransfer;
using Windows.Foundation;
using Windows.Graphics.Imaging;
using Windows.Storage;
using Windows.Storage.Pickers;
using Windows.Storage.Streams;
using Windows.UI;

namespace InactiveChemist.Ink;

/// <summary>
/// Phase 3 integration:
/// - Preloaded WebView2 bridge for the 5 React chemistry widgets (Formula, Organic, Labware, Periodic Table, CASIO Calculator)
/// - Python backend bridge (Smart Split PDF with P.I–III gaps + answer key, OCR to Word, Export PDF)
/// - AI Settings (Gemini API key & model chain)
/// </summary>
public sealed partial class MainWindow
{
    private bool _webViewReady;
    private bool _autoUpdateChecked;
    private CalculatorWindow? _calculatorWindow;
    private string? _pendingWidget;
    private string? _pendingAnswersJson;
    private string _pendingAnswersTitle = "Đáp án";
    private bool _pendingAnswersSolvedByAi;
    private string? _pendingSolveFilePath;
    private string _pendingSolveTitle = "DeThi";

    private void SetBusyProgress(bool active, string? message = null, double? percent = null)
    {
        void Apply()
        {
            if (!active)
            {
                TaskProgressPanel.Visibility = Visibility.Collapsed;
                TaskProgressBar.IsIndeterminate = false;
                TaskProgressBar.Value = 0;
                TaskProgressText.Text = "";
                return;
            }
            TaskProgressPanel.Visibility = Visibility.Visible;
            if (percent.HasValue)
            {
                TaskProgressBar.IsIndeterminate = false;
                TaskProgressBar.Value = Math.Clamp(percent.Value, 0, 100);
                TaskProgressText.Text = $"{Math.Round(percent.Value)}%";
            }
            else
            {
                TaskProgressBar.IsIndeterminate = true;
                TaskProgressText.Text = "";
            }
            if (!string.IsNullOrEmpty(message)) ShowStatus(message);
        }

        if (DispatcherQueue.HasThreadAccess) Apply();
        else DispatcherQueue.TryEnqueue(Apply);
    }

    private static readonly string[] GeminiModels =
    [
        "gemini-4-carbon",
        "gemini-helium",
        "gemini-hydrogen",
        "gemini-3.5-flash-lite",
    ];

    // ═════════════════════════ WebView2 Chemistry Widgets ═════════════════════════

    private async Task InitWebViewAsync()
    {
        try
        {
            var distDir = PythonBridge.FindDistDir();
            if (distDir == null) return;

            await ChemWebView.EnsureCoreWebView2Async();
            var core = ChemWebView.CoreWebView2;
            core.SetVirtualHostNameToFolderMapping(
                "widgets.inactivechemist.local",
                distDir,
                CoreWebView2HostResourceAccessKind.Allow);
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.WebMessageReceived += ChemWebView_MessageReceived;
            ChemWebView.Source = new Uri("https://widgets.inactivechemist.local/widgets.html");
        }
        catch (Exception ex)
        {
            ShowStatus($"WebView2 chưa sẵn sàng: {ex.Message}");
        }
    }

    private async void ChemWebView_MessageReceived(CoreWebView2 sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        try
        {
            using var doc = JsonDocument.Parse(args.WebMessageAsJson);
            var root = doc.RootElement;
            var type = root.TryGetProperty("type", out var t) ? t.GetString() : null;

            if (type == "ready")
            {
                _webViewReady = true;
                if (_pendingWidget != null)
                {
                    var w = _pendingWidget;
                    _pendingWidget = null;
                    OpenChemWidget(w);
                }
            }
            else if (type == "closed")
            {
                CloseChemWidget();
            }
            else if (type == "insert-image" || type == "insert-text")
            {
                await HandleExternalWidgetMessageAsync(type, root, closeOverlay: true);
            }
        }
        catch (Exception ex)
        {
            ShowStatus($"Lỗi cầu nối widget: {ex.Message}");
        }
    }

    public async Task HandleExternalWidgetMessageAsync(string type, JsonElement root, bool closeOverlay)
    {
        if (_currentPage == null) return;
        if (type == "insert-image")
        {
            string png = root.TryGetProperty("pngBase64", out var p) ? p.GetString() ?? "" : "";
            double w = root.TryGetProperty("width", out var wEl) ? wEl.GetDouble() : 240;
            double h = root.TryGetProperty("height", out var hEl) ? hEl.GetDouble() : 120;
            string kind = root.TryGetProperty("kind", out var kEl) ? kEl.GetString() ?? "image" : "image";
            string? meta = root.TryGetProperty("meta", out var mEl) ? mEl.GetRawText() : null;

            var center = ViewportCenterOnBoard();
            await _objects.InsertImageAsync(_currentPage.Id, png, center.X - w / 2, center.Y - h / 2, w, h, kind, meta);
            if (closeOverlay) CloseChemWidget();
            SetTool(ToolMode.Lasso);
            ShowStatus("Đã chèn lên bảng — kéo để di chuyển, kéo chấm đỏ góc dưới để phóng to/thu nhỏ.");
        }
        else if (type == "insert-text")
        {
            string text = root.TryGetProperty("text", out var tx) ? tx.GetString() ?? "" : "";
            if (!string.IsNullOrEmpty(text))
            {
                var center = ViewportCenterOnBoard();
                await _objects.InsertTextAsync(_currentPage.Id, text, center.X - 80, center.Y - 22, _dark);
                if (closeOverlay) CloseChemWidget();
                SetTool(ToolMode.Lasso);
                ShowStatus("Đã chèn kết quả lên bảng — kéo để di chuyển.");
            }
        }
    }

    public void ReportWidgetError(string message) => ShowStatus(message);

    private Point ViewportCenterOnBoard()
    {
        double z = Math.Max(0.01, Scroller.ZoomFactor);
        double cx = (Scroller.HorizontalOffset + Scroller.ViewportWidth * 0.5) / z;
        double cy = (Scroller.VerticalOffset + Scroller.ViewportHeight * 0.45) / z;
        return new Point(Math.Clamp(cx, 120, BoardWidth - 120), Math.Max(80, cy));
    }

    private void OpenChemWidget(string widget)
    {
        if (!_webViewReady || ChemWebView.CoreWebView2 == null)
        {
            _pendingWidget = widget;
            _ = InitWebViewAsync();
            ShowStatus("Đang nạp công cụ Hóa học…");
            return;
        }

        // Suspend DirectInk & mouse ink while WebView2 overlay is open to prevent HWND/InputSite deadlocks & pointer conflicts
        Ink.InkPresenter.IsInputEnabled = false;
        Ink.InkPresenter.InputDeviceTypes = Windows.UI.Core.CoreInputDeviceTypes.None;
        Ink.Visibility = Visibility.Collapsed;
        OverlayLayer.IsHitTestVisible = false;
        OverlayLayer.Background = null;
        _laser.Clear();

        ChemWidgetOverlay.Visibility = Visibility.Visible;
        ChemWebView.CoreWebView2.PostWebMessageAsJson(
            JsonSerializer.Serialize(new { type = "open", widget, dark = _dark }));

        // Defer focus by 1 frame so WebView2 HWND is mapped before taking focus (prevents Not Responding freeze)
        DispatcherQueue.TryEnqueue(Microsoft.UI.Dispatching.DispatcherQueuePriority.Low, () =>
        {
            if (ChemWidgetOverlay.Visibility == Visibility.Visible)
                ChemWebView.Focus(FocusState.Programmatic);
        });
    }

    private void CloseChemWidget()
    {
        if (ChemWidgetOverlay.Visibility != Visibility.Visible) return;
        ChemWidgetOverlay.Visibility = Visibility.Collapsed;
        try
        {
            ChemWebView.CoreWebView2?.PostWebMessageAsJson("{\"type\":\"close\"}");
        }
        catch { }

        // Restore DirectInk (pen + mouse ink) according to current tool & toggle
        ApplyActiveTool();
        DispatcherQueue.TryEnqueue(Microsoft.UI.Dispatching.DispatcherQueuePriority.Low, () =>
        {
            Scroller.Focus(FocusState.Programmatic);
        });
    }

    private void OpenCalculatorWindow()
    {
        if (_calculatorWindow == null)
            _calculatorWindow = new CalculatorWindow(this, _dark);
        _calculatorWindow.ShowAndFocus(_dark);
    }

    private void OpenFormula_Click(object sender, RoutedEventArgs e) => OpenChemWidget("formula");
    private void OpenOrganic_Click(object sender, RoutedEventArgs e) => OpenChemWidget("organic");
    private void OpenLabware_Click(object sender, RoutedEventArgs e) => OpenChemWidget("labware");
    private void OpenPeriodic_Click(object sender, RoutedEventArgs e) => OpenChemWidget("periodic");
    private void OpenCalculator_Click(object sender, RoutedEventArgs e) => OpenCalculatorWindow();
    private void CloseChemWidget_Click(object sender, RoutedEventArgs e) => CloseChemWidget();

    // ═════════════════════════ External Clipboard Paste (Ctrl+V) & Insert Image ═════════════════════════

    private async Task HandlePasteAsync()
    {
        if (_currentPage == null) return;
        try
        {
            var data = Clipboard.GetContent();
            if (data != null)
            {
                // 1. Screenshot / copied image (Win+Shift+S, Chrome, Word, PowerPoint...)
                if (data.Contains(StandardDataFormats.Bitmap))
                {
                    var bmpRef = await data.GetBitmapAsync();
                    using var stream = await bmpRef.OpenReadAsync();
                    if (await InsertImageStreamAtCenterAsync(stream))
                    {
                        ShowStatus("Đã dán ảnh từ Clipboard — kéo để di chuyển, kéo chấm đỏ góc dưới để chỉnh cỡ.");
                        return;
                    }
                }

                // 2. Copied image file(s) from File Explorer
                if (data.Contains(StandardDataFormats.StorageItems))
                {
                    var items = await data.GetStorageItemsAsync();
                    int inserted = 0;
                    foreach (var item in items)
                    {
                        if (item is not StorageFile file) continue;
                        var ext = Path.GetExtension(file.Path).ToLowerInvariant();
                        if (ext is not (".png" or ".jpg" or ".jpeg" or ".webp" or ".bmp" or ".gif")) continue;
                        using var stream = await file.OpenReadAsync();
                        if (await InsertImageStreamAtCenterAsync(stream, inserted * 24)) inserted++;
                    }
                    if (inserted > 0)
                    {
                        ShowStatus($"Đã dán {inserted} ảnh lên bảng.");
                        return;
                    }
                }
            }

            // 3. Internal DirectInk strokes copied via Lasso (Ctrl+C)
            double z = Math.Max(0.01, Scroller.ZoomFactor);
            var pt = new Point((Scroller.HorizontalOffset + Scroller.ViewportWidth * 0.35) / z, (Scroller.VerticalOffset + Scroller.ViewportHeight * 0.35) / z);
            if (_lasso.PasteAt(pt))
            {
                SetTool(ToolMode.Lasso);
                ShowStatus("Đã dán nét viết.");
                return;
            }

            // 4. Plain text from Clipboard
            if (data != null && data.Contains(StandardDataFormats.Text))
            {
                var text = (await data.GetTextAsync())?.Trim();
                if (!string.IsNullOrEmpty(text))
                {
                    var center = ViewportCenterOnBoard();
                    await _objects.InsertTextAsync(_currentPage.Id, text, center.X - 100, center.Y - 22, _dark);
                    SetTool(ToolMode.Lasso);
                    ShowStatus("Đã dán văn bản lên bảng.");
                }
            }
        }
        catch (Exception ex)
        {
            ShowStatus($"Không dán được từ Clipboard: {ex.Message}");
        }
    }

    private async void InsertImageFile_Click(object sender, RoutedEventArgs e)
    {
        if (_currentPage == null) return;
        var open = new FileOpenPicker { SuggestedStartLocation = PickerLocationId.PicturesLibrary };
        foreach (var ext in new[] { ".png", ".jpg", ".jpeg", ".webp", ".bmp" }) open.FileTypeFilter.Add(ext);
        WinRT.Interop.InitializeWithWindow.Initialize(open, WinRT.Interop.WindowNative.GetWindowHandle(this));
        var files = await open.PickMultipleFilesAsync();
        if (files == null || files.Count == 0) return;

        int count = 0;
        foreach (var f in files)
        {
            try
            {
                using var stream = await f.OpenReadAsync();
                if (await InsertImageStreamAtCenterAsync(stream, count * 24)) count++;
            }
            catch { }
        }
        if (count > 0) ShowStatus($"Đã chèn {count} ảnh lên bảng.");
    }

    private async Task<bool> InsertImageStreamAtCenterAsync(IRandomAccessStream stream, double offset = 0)
    {
        if (_currentPage == null) return false;
        var decoder = await BitmapDecoder.CreateAsync(stream);
        uint pxW = decoder.PixelWidth;
        uint pxH = decoder.PixelHeight;
        if (pxW == 0 || pxH == 0) return false;

        using var softBmp = await decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied);
        using var pngStream = new InMemoryRandomAccessStream();
        var encoder = await BitmapEncoder.CreateAsync(BitmapEncoder.PngEncoderId, pngStream);
        encoder.SetSoftwareBitmap(softBmp);
        await encoder.FlushAsync();

        var bytes = new byte[pngStream.Size];
        pngStream.Seek(0);
        using (var reader = new DataReader(pngStream.GetInputStreamAt(0)))
        {
            await reader.LoadAsync((uint)bytes.Length);
            reader.ReadBytes(bytes);
        }

        // Fit comfortably inside the board width while preserving exact aspect ratio
        double scale = pxW > 760 ? 760.0 / pxW : 1.0;
        double dispW = Math.Max(40, Math.Round(pxW * scale));
        double dispH = Math.Max(30, Math.Round(pxH * scale));
        var center = ViewportCenterOnBoard();
        await _objects.InsertImageAsync(
            _currentPage.Id,
            Convert.ToBase64String(bytes),
            center.X - dispW / 2 + offset,
            center.Y - dispH / 2 + offset,
            dispW,
            dispH,
            "image");
        SetTool(ToolMode.Lasso);
        return true;
    }

    // ═════════════════════════ Smart Import PDF (Native or PyMuPDF Splits) ═════════════════════════

    private void SmartImportPdf_Click(object sender, RoutedEventArgs e)
    {
        var flyout = new Flyout();
        var splitCheck = new CheckBox { Content = "Tự động tách câu & thêm khoảng trắng (P.I / P.II / P.III)", IsChecked = true, FontSize = 12 };
        var gapP1 = new TextBox { Header = "P.I (px)", Text = "140", Width = 78 };
        var gapP2 = new TextBox { Header = "P.II (px)", Text = "180", Width = 78 };
        var gapP3 = new TextBox { Header = "P.III (px)", Text = "180", Width = 78 };
        var gapRow = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8, Children = { gapP1, gapP2, gapP3 } };
        var ansCheck = new CheckBox { Content = "Tự động bóc tách đáp án (.docx)", IsChecked = false, FontSize = 12 };

        splitCheck.Checked += (_, _) => gapRow.Opacity = 1;
        splitCheck.Unchecked += (_, _) => gapRow.Opacity = 0.45;

        var startBtn = new Button
        {
            Content = "Chọn file PDF…",
            HorizontalAlignment = HorizontalAlignment.Stretch,
            Background = (Brush)Application.Current.Resources["IcAccent"],
            Foreground = (Brush)Application.Current.Resources["IcChalk"],
            CornerRadius = new CornerRadius(8),
            Padding = new Thickness(12, 7, 12, 7),
        };

        startBtn.Click += async (_, _) =>
        {
            bool useSplit = splitCheck.IsChecked == true;
            bool extractAns = ansCheck.IsChecked == true;
            int p1 = int.TryParse(gapP1.Text, out var v1) ? Math.Max(0, v1) : 140;
            int p2 = int.TryParse(gapP2.Text, out var v2) ? Math.Max(0, v2) : 180;
            int p3 = int.TryParse(gapP3.Text, out var v3) ? Math.Max(0, v3) : 180;
            flyout.Hide();

            var picker = new FileOpenPicker { SuggestedStartLocation = PickerLocationId.DocumentsLibrary };
            picker.FileTypeFilter.Add(".pdf");
            WinRT.Interop.InitializeWithWindow.Initialize(picker, WinRT.Interop.WindowNative.GetWindowHandle(this));
            var file = await picker.PickSingleFileAsync();
            if (file == null) return;

            await SaveCurrentPageAsync(force: true);
            var title = Path.GetFileNameWithoutExtension(file.Path);

            if (!useSplit && !extractAns)
            {
                // Instant native Windows.Data.Pdf mode (0ms Python overhead)
                _currentPage = _db.CreatePage(_currentNotebook.Id, title, file.Path, "white", "none");
                RefreshPagesUi();
                await LoadPageIntoBoardAsync(_currentPage, restoreScroll: false);
                PersistUiSettings();
                return;
            }

            // PyMuPDF question-split + optional answer extraction
            var page = _db.CreatePage(_currentNotebook.Id, title, file.Path, "white", "none");
            SetBusyProgress(true, extractAns ? "Đang tách câu hỏi PDF & bóc đáp án…" : "Đang tách câu hỏi PDF…");
            try
            {
                var (apiKey, model) = GetAiConfig();
                var res = await PythonBridge.SplitPdfAsync(
                    file.Path, page.Id, p1, p2, p3,
                    fullRes: !useSplit, extractAnswers: extractAns,
                    apiKey, model,
                    (msg, pct) => SetBusyProgress(true, msg, pct));

                if (!res.Ok)
                {
                    _db.DeletePage(page.Id);
                    ShowStatus($"Lỗi Import PDF: {res.Error}");
                    return;
                }

                if (res.Strips.Count > 0)
                {
                    page.PdfStripsJson = JsonSerializer.Serialize(res.Strips);
                    _db.UpdatePage(page);
                }

                _currentPage = page;
                RefreshPagesUi();
                await LoadPageIntoBoardAsync(_currentPage, restoreScroll: false);
                PersistUiSettings();

                if (!string.IsNullOrEmpty(res.AnswersJson) && res.AnswerCount > 0)
                {
                    ShowAnswersFoundBanner(
                        res.AnswersJson, title,
                        res.McqCount, res.TrueFalseCount, res.ShortAnswerCount,
                        solvedByAi: false, warning: res.Warning);
                }
                else if (extractAns)
                {
                    ShowSolveWithAiSuggestionBanner(
                        file.Path, title,
                        $"Không tìm thấy bảng đáp án sẵn trong \"{title}\".");
                }
                else if (!string.IsNullOrEmpty(res.Warning))
                {
                    ShowStatus(res.Warning);
                }
                else
                {
                    ShowStatus($"Đã nhập {res.Strips.Count} khối câu hỏi có khoảng trắng.");
                }
            }
            catch (Exception ex)
            {
                _db.DeletePage(page.Id);
                ShowStatus($"Lỗi backend Python: {ex.Message}");
            }
            finally
            {
                SetBusyProgress(false);
            }
        };

        flyout.Content = new StackPanel
        {
            Spacing = 10, Width = 270,
            Children =
            {
                new TextBlock { Text = "Nhập PDF đề thi / tài liệu", FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, FontSize = 13 },
                splitCheck,
                gapRow,
                ansCheck,
                startBtn,
            },
        };
        ShowFlyoutGuarded(flyout, (FrameworkElement)sender);
    }

    private void LayoutStripsFromJson(string json)
    {
        try
        {
            var strips = JsonSerializer.Deserialize<List<PdfStripItem>>(json);
            if (strips == null || strips.Count == 0) return;
            _strips = strips;
            _stripSlots.Clear();
            // Do NOT eagerly create 200+ BitmapImages — virtualize strictly by viewport!
            foreach (var s in _strips)
            {
                if (File.Exists(s.FilePath))
                    _stripSlots.Add(new StripSlot { Item = s });
            }
        }
        catch { }
    }

    /// <summary>
    /// Viewport virtualization for question-split PNG strips:
    /// only mounts Image nodes & decodes BitmapImages near the current scroll window,
    /// unloading far-away strips so 200+ strip / 74,000px pages open in ~10ms with flat RAM.
    /// </summary>
    private void UpdateVisibleStrips()
    {
        if (_stripSlots.Count == 0) return;
        double z = Math.Max(0.01, Scroller.ZoomFactor);
        double top = Scroller.VerticalOffset / z;
        double vh = Scroller.ViewportHeight > 10 ? Scroller.ViewportHeight / z : 1000;
        double bottom = top + vh;
        double loadMargin = Math.Max(600, vh * 1.2);
        double unloadMargin = Math.Max(1800, vh * 3.5);
        double left = (BoardWidth - PageWidth) / 2;

        foreach (var slot in _stripSlots)
        {
            double sTop = slot.Item.Top;
            double sBottom = sTop + slot.Item.Height;
            bool near = sBottom >= top - loadMargin && sTop <= bottom + loadMargin;
            bool far = sBottom < top - unloadMargin || sTop > bottom + unloadMargin;

            if (near && !slot.Loaded)
            {
                var bmp = new BitmapImage(new Uri(slot.Item.FilePath))
                {
                    DecodePixelWidth = 1280,
                    DecodePixelType = DecodePixelType.Logical,
                };
                var img = new Image
                {
                    Width = slot.Item.Width,
                    Height = slot.Item.Height,
                    Stretch = Stretch.Fill,
                    Source = bmp,
                };
                Canvas.SetLeft(img, left);
                Canvas.SetTop(img, sTop);
                PageLayer.Children.Add(img);
                slot.Image = img;
                slot.Loaded = true;
            }
            else if (far && slot.Loaded)
            {
                if (slot.Image != null)
                {
                    slot.Image.Source = null;
                    PageLayer.Children.Remove(slot.Image);
                    slot.Image = null;
                }
                slot.Loaded = false;
            }
        }
    }

    private void ShowAnswersFoundBanner(
        string answersJson,
        string title,
        int mcq,
        int tf,
        int sa,
        bool solvedByAi,
        string? warning = null)
    {
        _pendingAnswersJson = answersJson;
        _pendingAnswersTitle = title;
        _pendingAnswersSolvedByAi = solvedByAi;
        _pendingSolveFilePath = null;

        int total = mcq + tf + sa;
        string prefix = solvedByAi ? "Gemini AI đã giải xong" : "Đã tìm thấy bảng đáp án";
        AnswerBannerText.Text = $"{prefix} {total} câu (P.I: {mcq} · P.II: {tf} · P.III: {sa}) — \"{title}\".";
        SolveWithAiBannerBtn.Visibility = Visibility.Collapsed;
        PreviewAnswersBannerBtn.Visibility = Visibility.Visible;
        CopyAnswersBannerBtn.Visibility = Visibility.Visible;
        ExportAnswersBannerBtn.Visibility = Visibility.Visible;
        AnswerBanner.Visibility = Visibility.Visible;

        if (!string.IsNullOrEmpty(warning)) ShowStatus(warning);
        else ShowStatus(AnswerBannerText.Text);
    }

    private void ShowSolveWithAiSuggestionBanner(string filePath, string title, string message)
    {
        _pendingAnswersJson = null;
        _pendingSolveFilePath = filePath;
        _pendingSolveTitle = title;

        AnswerBannerText.Text = message;
        SolveWithAiBannerBtn.Visibility = Visibility.Visible;
        PreviewAnswersBannerBtn.Visibility = Visibility.Collapsed;
        CopyAnswersBannerBtn.Visibility = Visibility.Collapsed;
        ExportAnswersBannerBtn.Visibility = Visibility.Collapsed;
        AnswerBanner.Visibility = Visibility.Visible;
        ShowStatus(message);
    }

    private void ExtractOrSolveAnswers_Click(object sender, RoutedEventArgs e)
    {
        var flyout = new Flyout();
        var panel = new StackPanel { Spacing = 8, Width = 280 };
        panel.Children.Add(new TextBlock
        {
            Text = "Giải đề & Bóc tách đáp án (AI)",
            FontWeight = Microsoft.UI.Text.FontWeights.SemiBold,
            FontSize = 13,
        });
        panel.Children.Add(new TextBlock
        {
            Text = "Hỗ trợ cấu trúc đề P.I (A/B/C/D), P.II (Đúng/Sai a-d), P.III (Trả lời ngắn) và xuất file Word (.docx).",
            FontSize = 11,
            Foreground = (Brush)Application.Current.Resources["IcMuted"],
            TextWrapping = TextWrapping.Wrap,
        });

        var solveAiBtn = new Button
        {
            Content = "Gemini AI tự giải đề (PDF / Word / Ảnh)…",
            HorizontalAlignment = HorizontalAlignment.Stretch,
            Background = (Brush)Application.Current.Resources["IcAccent"],
            Foreground = (Brush)Application.Current.Resources["IcChalk"],
            CornerRadius = new CornerRadius(8),
            Padding = new Thickness(12, 7, 12, 7),
            FontSize = 12,
        };
        solveAiBtn.Click += async (_, _) =>
        {
            flyout.Hide();
            await PickAndRunAnswersAsync(solveWithAi: true);
        };
        panel.Children.Add(solveAiBtn);

        if (_currentPage != null && !string.IsNullOrWhiteSpace(_currentPage.PdfPath) && File.Exists(_currentPage.PdfPath))
        {
            var curPdfPath = _currentPage.PdfPath;
            var curTitle = _currentPage.Title;
            var solveCurBtn = new Button
            {
                Content = $"Giải đề PDF trang hiện tại",
                HorizontalAlignment = HorizontalAlignment.Stretch,
                CornerRadius = new CornerRadius(8),
                Padding = new Thickness(12, 6, 12, 6),
                FontSize = 12,
                BorderBrush = (Brush)Application.Current.Resources["IcWood"],
            };
            solveCurBtn.Click += async (_, _) =>
            {
                flyout.Hide();
                await RunExtractOrSolveAnswersAsync(curPdfPath, curTitle, solveWithAi: true);
            };
            panel.Children.Add(solveCurBtn);
        }

        var extractOnlyBtn = new Button
        {
            Content = "Bóc tách bảng đáp án có sẵn (PDF / Word / Ảnh)…",
            HorizontalAlignment = HorizontalAlignment.Stretch,
            CornerRadius = new CornerRadius(8),
            Padding = new Thickness(12, 6, 12, 6),
            FontSize = 12,
        };
        extractOnlyBtn.Click += async (_, _) =>
        {
            flyout.Hide();
            await PickAndRunAnswersAsync(solveWithAi: false);
        };
        panel.Children.Add(extractOnlyBtn);

        flyout.Content = panel;
        ShowFlyoutGuarded(flyout, (FrameworkElement)sender);
    }

    private async Task PickAndRunAnswersAsync(bool solveWithAi)
    {
        var open = new FileOpenPicker { SuggestedStartLocation = PickerLocationId.DocumentsLibrary };
        foreach (var ext in new[] { ".pdf", ".docx", ".png", ".jpg", ".jpeg", ".webp" }) open.FileTypeFilter.Add(ext);
        WinRT.Interop.InitializeWithWindow.Initialize(open, WinRT.Interop.WindowNative.GetWindowHandle(this));
        var file = await open.PickSingleFileAsync();
        if (file == null) return;

        var title = Path.GetFileNameWithoutExtension(file.Path);
        await RunExtractOrSolveAnswersAsync(file.Path, title, solveWithAi);
    }

    private async Task RunExtractOrSolveAnswersAsync(string filePath, string title, bool solveWithAi)
    {
        var (apiKey, model) = GetAiConfig();
        if (solveWithAi && string.IsNullOrWhiteSpace(apiKey))
        {
            ShowStatus("Chưa có GEMINI_API_KEY — hãy bấm biểu tượng Cài đặt (⚙) ở góc trên Sidebar để nhập API key.");
            return;
        }

        SetBusyProgress(
            true,
            solveWithAi
                ? $"Gemini AI ({model}) đang đọc và giải đề \"{title}\"…"
                : $"Đang bóc tách bảng đáp án từ \"{title}\"…",
            null);

        try
        {
            var res = await PythonBridge.ExtractAnswersAsync(
                filePath,
                useGemini: solveWithAi || !string.IsNullOrWhiteSpace(apiKey),
                solveWithAi: solveWithAi,
                apiKey,
                model,
                (msg, pct) => SetBusyProgress(true, msg, pct));

            SetBusyProgress(false);

            if (!res.Ok)
            {
                ShowStatus($"Lỗi giải đề / bóc đáp án: {res.Error}");
                return;
            }

            if (!string.IsNullOrEmpty(res.AnswersJson) && res.TotalCount > 0)
            {
                ShowAnswersFoundBanner(
                    res.AnswersJson, title,
                    res.McqCount, res.TrueFalseCount, res.ShortAnswerCount,
                    res.SolvedByAi, res.Warning);
                await ShowAnswersDialogAsync();
            }
            else if (!solveWithAi)
            {
                ShowSolveWithAiSuggestionBanner(
                    filePath, title,
                    $"Không tìm thấy bảng đáp án sẵn trong \"{title}\".");
            }
            else
            {
                ShowStatus("Gemini AI không trích xuất được câu hỏi nào từ tài liệu này.");
            }
        }
        catch (Exception ex)
        {
            SetBusyProgress(false);
            ShowStatus($"Lỗi giải đề / bóc đáp án: {ex.Message}");
        }
    }

    private async void SolvePendingExamWithAi_Click(object sender, RoutedEventArgs e)
    {
        if (string.IsNullOrWhiteSpace(_pendingSolveFilePath) || !File.Exists(_pendingSolveFilePath))
        {
            ShowStatus("Không tìm thấy file đề gốc để giải.");
            return;
        }
        await RunExtractOrSolveAnswersAsync(_pendingSolveFilePath, _pendingSolveTitle, solveWithAi: true);
    }

    private async void PreviewAnswers_Click(object sender, RoutedEventArgs e) =>
        await ShowAnswersDialogAsync();

    private void CopyAnswers_Click(object sender, RoutedEventArgs e)
    {
        if (string.IsNullOrEmpty(_pendingAnswersJson)) return;
        CopyPendingAnswersToClipboard();
    }

    private void CopyPendingAnswersToClipboard()
    {
        if (string.IsNullOrEmpty(_pendingAnswersJson)) return;
        var text = FormatAnswersPlainText(_pendingAnswersJson, _pendingAnswersTitle, _pendingAnswersSolvedByAi);
        var pkg = new DataPackage();
        pkg.SetText(text);
        Clipboard.SetContent(pkg);
        ShowStatus("Đã sao chép toàn bộ bảng đáp án vào Clipboard.");
    }

    private async Task ShowAnswersDialogAsync()
    {
        if (string.IsNullOrEmpty(_pendingAnswersJson)) return;
        var formatted = FormatAnswersPlainText(_pendingAnswersJson, _pendingAnswersTitle, _pendingAnswersSolvedByAi);

        var textBox = new TextBox
        {
            Text = formatted,
            IsReadOnly = true,
            AcceptsReturn = true,
            TextWrapping = TextWrapping.Wrap,
            FontFamily = new FontFamily("Consolas"),
            FontSize = 12,
            MaxHeight = 420,
            MinWidth = 460,
        };
        ScrollViewer.SetVerticalScrollBarVisibility(textBox, ScrollBarVisibility.Auto);

        var dialog = new ContentDialog
        {
            XamlRoot = Root.XamlRoot,
            Title = _pendingAnswersSolvedByAi
                ? $"Bảng đáp án do Gemini AI giải — {_pendingAnswersTitle}"
                : $"Bảng đáp án — {_pendingAnswersTitle}",
            Content = textBox,
            PrimaryButtonText = "Xuất đáp án (.docx)",
            SecondaryButtonText = "Sao chép",
            CloseButtonText = "Đóng",
            DefaultButton = ContentDialogButton.Primary,
        };

        PushInkSuspend();
        ContentDialogResult result;
        try
        {
            result = await dialog.ShowAsync();
        }
        finally
        {
            PopInkSuspend();
        }

        if (result == ContentDialogResult.Primary)
        {
            await ExportPendingAnswersDocxAsync();
        }
        else if (result == ContentDialogResult.Secondary)
        {
            CopyPendingAnswersToClipboard();
        }
    }

    private static string FormatAnswersPlainText(string answersJson, string title, bool solvedByAi)
    {
        var sb = new System.Text.StringBuilder();
        sb.AppendLine(solvedByAi ? $"ĐÁP ÁN DO GEMINI AI GIẢI: {title}" : $"BẢNG ĐÁP ÁN: {title}");
        try
        {
            using var doc = JsonDocument.Parse(answersJson);
            var root = doc.RootElement;

            if (root.TryGetProperty("mcq", out var mcq) && mcq.ValueKind == JsonValueKind.Array && mcq.GetArrayLength() > 0)
            {
                sb.AppendLine();
                sb.AppendLine($"PHẦN I — Trắc nghiệm ({mcq.GetArrayLength()} câu):");
                var items = new List<string>();
                foreach (var item in mcq.EnumerateArray())
                {
                    var q = item.TryGetProperty("question", out var qEl) ? qEl.ToString() : "";
                    var a = item.TryGetProperty("answer", out var aEl) ? aEl.ToString() : "";
                    items.Add($"{q}: {a}");
                }
                for (int i = 0; i < items.Count; i += 5)
                    sb.AppendLine("  " + string.Join("  |  ", items.Skip(i).Take(5)));
            }

            if (root.TryGetProperty("true_false", out var tf) && tf.ValueKind == JsonValueKind.Array && tf.GetArrayLength() > 0)
            {
                sb.AppendLine();
                sb.AppendLine($"PHẦN II — Đúng / Sai ({tf.GetArrayLength()} câu):");
                foreach (var item in tf.EnumerateArray())
                {
                    var q = item.TryGetProperty("question", out var qEl) ? qEl.ToString() : "";
                    var parts = new List<string>();
                    foreach (var prop in item.EnumerateObject())
                    {
                        if (prop.Name.Equals("question", StringComparison.OrdinalIgnoreCase)) continue;
                        parts.Add($"{prop.Name}:{prop.Value}");
                    }
                    sb.AppendLine($"  {q}: {string.Join(" · ", parts)}");
                }
            }

            if (root.TryGetProperty("short_answer", out var sa) && sa.ValueKind == JsonValueKind.Array && sa.GetArrayLength() > 0)
            {
                sb.AppendLine();
                sb.AppendLine($"PHẦN III — Trả lời ngắn ({sa.GetArrayLength()} câu):");
                foreach (var item in sa.EnumerateArray())
                {
                    var q = item.TryGetProperty("question", out var qEl) ? qEl.ToString() : "";
                    var a = item.TryGetProperty("answer", out var aEl) ? aEl.ToString() : "";
                    sb.AppendLine($"  {q}: {a}");
                }
            }
        }
        catch
        {
            sb.AppendLine(answersJson);
        }
        return sb.ToString().TrimEnd();
    }

    private async void ExportAnswers_Click(object sender, RoutedEventArgs e) =>
        await ExportPendingAnswersDocxAsync();

    private async Task ExportPendingAnswersDocxAsync()
    {
        if (string.IsNullOrEmpty(_pendingAnswersJson)) return;
        var save = new FileSavePicker
        {
            SuggestedStartLocation = PickerLocationId.DocumentsLibrary,
            SuggestedFileName = $"Dap_an_{_pendingAnswersTitle}",
        };
        save.FileTypeChoices.Add("Word Document", [".docx"]);
        WinRT.Interop.InitializeWithWindow.Initialize(save, WinRT.Interop.WindowNative.GetWindowHandle(this));
        var file = await save.PickSaveFileAsync();
        if (file == null) return;

        SetBusyProgress(true, "Đang tạo file Word đáp án (.docx)…");
        try
        {
            var (_, msg) = await PythonBridge.ExportAnswersDocxAsync(_pendingAnswersJson, file.Path, _pendingAnswersTitle);
            AnswerBanner.Visibility = Visibility.Collapsed;
            ShowStatus(msg);
        }
        finally { SetBusyProgress(false); }
    }

    private void CloseAnswerBanner_Click(object sender, RoutedEventArgs e) =>
        AnswerBanner.Visibility = Visibility.Collapsed;

    // ═════════════════════════ OCR to Word (.docx) ═════════════════════════

    private async void OcrToWord_Click(object sender, RoutedEventArgs e)
    {
        var open = new FileOpenPicker { SuggestedStartLocation = PickerLocationId.DocumentsLibrary };
        foreach (var ext in new[] { ".png", ".jpg", ".jpeg", ".webp", ".pdf" }) open.FileTypeFilter.Add(ext);
        WinRT.Interop.InitializeWithWindow.Initialize(open, WinRT.Interop.WindowNative.GetWindowHandle(this));
        var files = await open.PickMultipleFilesAsync();
        if (files == null || files.Count == 0) return;

        var save = new FileSavePicker
        {
            SuggestedStartLocation = PickerLocationId.DocumentsLibrary,
            SuggestedFileName = Path.GetFileNameWithoutExtension(files[0].Path) + "_OCR",
        };
        save.FileTypeChoices.Add("Word Document", [".docx"]);
        WinRT.Interop.InitializeWithWindow.Initialize(save, WinRT.Interop.WindowNative.GetWindowHandle(this));
        var outFile = await save.PickSaveFileAsync();
        if (outFile == null) return;

        var (apiKey, model) = GetAiConfig();
        SetBusyProgress(true, $"Đang OCR {files.Count} file bằng {model}…", 0);
        try
        {
            var paths = files.Select(f => f.Path).ToList();
            var (_, msg) = await PythonBridge.OcrToDocxAsync(
                paths, outFile.Path, apiKey, model,
                (p, pct) => SetBusyProgress(true, p, pct));
            ShowStatus(msg);
        }
        catch (Exception ex) { ShowStatus($"Lỗi OCR: {ex.Message}"); }
        finally { SetBusyProgress(false); }
    }

    // ═════════════════════════ Export Current Page to PDF (Win2D + PyMuPDF) ═════════════════════════

    private async void ExportPdf_Click(object sender, RoutedEventArgs e)
    {
        if (_currentPage == null) return;
        var save = new FileSavePicker
        {
            SuggestedStartLocation = PickerLocationId.DocumentsLibrary,
            SuggestedFileName = $"{_currentNotebook.Name} - {_currentPage.Title}",
        };
        save.FileTypeChoices.Add("PDF Document", [".pdf"]);
        WinRT.Interop.InitializeWithWindow.Initialize(save, WinRT.Interop.WindowNative.GetWindowHandle(this));
        var outFile = await save.PickSaveFileAsync();
        if (outFile == null) return;

        SetBusyProgress(true, "Đang kết xuất trang & nét viết ra PDF…", 5);
        var tempPngs = new List<string>();
        try
        {
            var device = CanvasDevice.GetSharedDevice();
            double totalH = Board.Height;
            var strokes = Ink.InkPresenter.StrokeContainer.GetStrokes();
            double maxContentY = 1200;
            if (_strips.Count > 0) maxContentY = Math.Max(maxContentY, _strips[^1].Top + _strips[^1].Height + 80);
            if (_pages.Count > 0) maxContentY = Math.Max(maxContentY, _pages[^1].Top + _pages[^1].Height + 80);
            if (strokes.Count > 0)
            {
                var br = Ink.InkPresenter.StrokeContainer.BoundingRect;
                maxContentY = Math.Max(maxContentY, br.Bottom + 100);
            }
            foreach (var obj in _objects.Objects)
                maxContentY = Math.Max(maxContentY, obj.Y + obj.Height + 80);

            double exportH = Math.Min(totalH, maxContentY);
            const float dpi = 144f; // 1.5x crisp export
            const double sliceH = 3600; // slice very long boards to stay within GPU max texture size
            int totalSlices = Math.Max(1, (int)Math.Ceiling(exportH / sliceH));
            int sliceIdx = 0;

            for (double y0 = 0; y0 < exportH; y0 += sliceH)
            {
                sliceIdx++;
                SetBusyProgress(true, $"Đang kết xuất phần {sliceIdx}/{totalSlices}…", sliceIdx * 80.0 / totalSlices);
                double h = Math.Min(sliceH, exportH - y0);
                using var target = new CanvasRenderTarget(device, (float)BoardWidth, (float)h, dpi);
                using (var ds = target.CreateDrawingSession())
                {
                    ds.Transform = System.Numerics.Matrix3x2.CreateTranslation(0, (float)-y0);
                    BoardBackground.Draw(ds, new Rect(0, y0, BoardWidth, h), _dark, _grid);

                    double left = (BoardWidth - PageWidth) / 2;
                    // Draw PyMuPDF strips
                    foreach (var s in _strips)
                    {
                        if (s.Top + s.Height < y0 || s.Top > y0 + h || !File.Exists(s.FilePath)) continue;
                        using var bmp = await CanvasBitmap.LoadAsync(device, s.FilePath);
                        ds.DrawImage(bmp, new Rect(left, s.Top, s.Width, s.Height));
                    }
                    // Draw native PDF pages
                    if (_pdf != null)
                    {
                        foreach (var slot in _pages)
                        {
                            if (slot.Top + slot.Height < y0 || slot.Top > y0 + h) continue;
                            using var pdfPage = _pdf.GetPage(slot.Index);
                            using var ms = new InMemoryRandomAccessStream();
                            await pdfPage.RenderToStreamAsync(ms, new Windows.Data.Pdf.PdfPageRenderOptions
                            {
                                DestinationWidth = (uint)(PageWidth * 1.5),
                                BackgroundColor = Colors.White,
                            });
                            ms.Seek(0);
                            using var bmp = await CanvasBitmap.LoadAsync(device, ms);
                            ds.DrawImage(bmp, new Rect(left, slot.Top, PageWidth, slot.Height));
                        }
                    }
                    // Draw inserted chemistry objects
                    foreach (var obj in _objects.Objects)
                    {
                        if (obj.Y + obj.Height < y0 || obj.Y > y0 + h) continue;
                        if (obj.Kind == "text")
                        {
                            ds.DrawText(obj.Payload, (float)obj.X + 6, (float)obj.Y + 4,
                                _dark ? Color.FromArgb(255, 0xF5, 0xF3, 0xEE) : Colors.Black);
                        }
                        else
                        {
                            try
                            {
                                var bytes = Convert.FromBase64String(obj.Payload);
                                using var ms = new InMemoryRandomAccessStream();
                                using (var w = new DataWriter(ms.GetOutputStreamAt(0)))
                                {
                                    w.WriteBytes(bytes);
                                    await w.StoreAsync();
                                    await w.FlushAsync();
                                    w.DetachStream();
                                }
                                ms.Seek(0);
                                using var bmp = await CanvasBitmap.LoadAsync(device, ms);
                                ds.DrawImage(bmp, new Rect(obj.X, obj.Y, obj.Width, obj.Height));
                            }
                            catch { }
                        }
                    }
                    // Draw vector DirectInk strokes natively via Win2D cubic Bézier paths
                    if (strokes.Count > 0) DrawInkStrokes(ds, strokes);
                }

                var pngPath = Path.Combine(Path.GetTempPath(), $"ic-exp-{Guid.NewGuid():N}.png");
                await target.SaveAsync(pngPath, CanvasBitmapFileFormat.Png);
                tempPngs.Add(pngPath);
            }

            SetBusyProgress(true, "Đang ghép file PDF bằng PyMuPDF…", 90);
            var (_, msg) = await PythonBridge.ExportPdfAsync(tempPngs, outFile.Path, "fit");
            ShowStatus(msg);
        }
        catch (Exception ex) { ShowStatus($"Lỗi xuất PDF: {ex.Message}"); }
        finally
        {
            SetBusyProgress(false);
            foreach (var p in tempPngs) try { File.Delete(p); } catch { }
        }
    }

    private static void DrawInkStrokes(CanvasDrawingSession ds, IReadOnlyList<WInk.InkStroke> strokes)
    {
        using var style = new CanvasStrokeStyle
        {
            StartCap = CanvasCapStyle.Round,
            EndCap = CanvasCapStyle.Round,
            LineJoin = CanvasLineJoin.Round,
        };
        foreach (var stroke in strokes)
        {
            var da = stroke.DrawingAttributes;
            var col = da.Color;
            var pts = stroke.GetInkPoints();
            if (pts.Count == 0) continue;

            if (da.DrawAsHighlighter)
            {
                col = Color.FromArgb(115, col.R, col.G, col.B);
                float hlWidth = (float)Math.Max(da.Size.Width, da.Size.Height);
                if (pts.Count == 1)
                {
                    var p = pts[0].Position;
                    ds.FillCircle((float)p.X, (float)p.Y, hlWidth * 0.5f, col);
                    continue;
                }
                var segs = stroke.GetRenderingSegments();
                using var pb = new CanvasPathBuilder(ds);
                var p0 = pts[0].Position;
                pb.BeginFigure((float)p0.X, (float)p0.Y);
                if (segs.Count > 0)
                {
                    foreach (var seg in segs)
                    {
                        pb.AddCubicBezier(
                            new Vector2((float)seg.BezierControlPoint1.X, (float)seg.BezierControlPoint1.Y),
                            new Vector2((float)seg.BezierControlPoint2.X, (float)seg.BezierControlPoint2.Y),
                            new Vector2((float)seg.Position.X, (float)seg.Position.Y));
                    }
                }
                else
                {
                    for (int i = 1; i < pts.Count; i++)
                        pb.AddLine((float)pts[i].Position.X, (float)pts[i].Position.Y);
                }
                pb.EndFigure(CanvasFigureLoop.Open);
                using var geom = CanvasGeometry.CreatePath(pb);
                ds.DrawGeometry(geom, col, hlWidth, style);
                continue;
            }

            // Pressure-modulated pen rendering matching Windows DirectInk's on-screen stroke weight 1:1
            float baseSize = (float)Math.Max(0.4, (da.Size.Width + da.Size.Height) * 0.5);
            float WidthForPressure(float pressure)
            {
                if (da.IgnorePressure) return Math.Max(0.4f, baseSize * 0.72f);
                float p = Math.Clamp(pressure, 0.05f, 1.0f);
                return Math.Max(0.35f, baseSize * (0.24f + 0.76f * p));
            }

            if (pts.Count == 1)
            {
                var p = pts[0].Position;
                ds.FillCircle((float)p.X, (float)p.Y, WidthForPressure(pts[0].Pressure) * 0.5f, col);
                continue;
            }

            for (int i = 1; i < pts.Count; i++)
            {
                var a = pts[i - 1];
                var b = pts[i];
                float w = (WidthForPressure(a.Pressure) + WidthForPressure(b.Pressure)) * 0.5f;
                ds.DrawLine(
                    (float)a.Position.X, (float)a.Position.Y,
                    (float)b.Position.X, (float)b.Position.Y,
                    col, w, style);
            }
        }
    }

    // ═════════════════════════ AI Settings (Gemini Key & Model) ═════════════════════════

    private (string? ApiKey, string Model) GetAiConfig()
    {
        var key = _db.GetSetting("gemini_api_key");
        if (string.IsNullOrWhiteSpace(key))
        {
            var root = PythonBridge.FindRepoRoot();
            var envFile = root != null ? Path.Combine(root, ".env") : null;
            if (envFile != null && File.Exists(envFile))
            {
                foreach (var line in File.ReadAllLines(envFile))
                {
                    if (line.StartsWith("GEMINI_API_KEY=", StringComparison.OrdinalIgnoreCase))
                    {
                        key = line["GEMINI_API_KEY=".Length..].Trim().Trim('"');
                        break;
                    }
                }
            }
        }
        var model = _db.GetSetting("gemini_model");
        if (string.IsNullOrWhiteSpace(model)) model = GeminiModels[0];
        return (key, model);
    }

    private void AiSettings_Click(object sender, RoutedEventArgs e)
    {
        var (curKey, curModel) = GetAiConfig();
        var flyout = new Flyout();
        var keyBox = new PasswordBox { Header = "Gemini API Key", Password = curKey ?? "", Width = 280 };
        var modelCombo = new ComboBox { Header = "Model ưu tiên", Width = 280, ItemsSource = GeminiModels, SelectedItem = curModel };
        var saveBtn = new Button
        {
            Content = "Lưu cài đặt AI",
            HorizontalAlignment = HorizontalAlignment.Stretch,
            Background = (Brush)Application.Current.Resources["IcAccent"],
            Foreground = (Brush)Application.Current.Resources["IcChalk"],
            CornerRadius = new CornerRadius(8),
        };
        saveBtn.Click += (_, _) =>
        {
            _db.SetSetting("gemini_api_key", keyBox.Password.Trim());
            if (modelCombo.SelectedItem is string m) _db.SetSetting("gemini_model", m);
            flyout.Hide();
            ShowStatus("Đã lưu cài đặt Gemini AI.");
        };

        // ── Backup / Restore Notebooks (.zip) & Migrate from Electron ──
        var backupBtn = new Button { Content = "Sao lưu (.zip)", HorizontalAlignment = HorizontalAlignment.Stretch, CornerRadius = new CornerRadius(6), FontSize = 12 };
        var restoreBtn = new Button { Content = "Nhập (.zip)", HorizontalAlignment = HorizontalAlignment.Stretch, CornerRadius = new CornerRadius(6), FontSize = 12 };
        var migrateElectronBtn = new Button
        {
            Content = "Nhập sổ tay từ bản Electron cũ (1-click)",
            HorizontalAlignment = HorizontalAlignment.Stretch,
            CornerRadius = new CornerRadius(6),
            FontSize = 12,
            BorderBrush = (Brush)Application.Current.Resources["IcWood"],
        };
        migrateElectronBtn.Click += async (_, _) =>
        {
            flyout.Hide();
            await SaveCurrentPageAsync(force: true);
            SetBusyProgress(true, "Đang quét dữ liệu bản Electron cũ…", 2);
            try
            {
                var summary = await ElectronMigrator.ImportFromElectronAsync(
                    _db, null,
                    (msg, pct) => SetBusyProgress(true, msg, pct));
                var allNbs = _db.ListNotebooks();
                if (allNbs.Count > 0)
                {
                    _currentNotebook = allNbs[^1];
                    var pgs = _db.ListPages(_currentNotebook.Id);
                    if (pgs.Count > 0) _currentPage = pgs[0];
                    RefreshNotebooksUi();
                    RefreshPagesUi();
                    await LoadPageIntoBoardAsync(_currentPage, restoreScroll: false);
                    PersistUiSettings();
                }
                ShowStatus($"Đã nhập {summary.NotebooksImported} sổ tay, {summary.PagesImported} trang, {summary.StrokesConverted} nét bút, {summary.ObjectsImported} đối tượng từ Electron!");
            }
            catch (Exception ex) { ShowStatus($"Lỗi nhập từ Electron: {ex.Message}"); }
            finally { SetBusyProgress(false); }
        };
        backupBtn.Click += async (_, _) =>
        {
            flyout.Hide();
            await SaveCurrentPageAsync(force: true);
            var save = new FileSavePicker { SuggestedStartLocation = PickerLocationId.DocumentsLibrary, SuggestedFileName = $"InactiveChemist_Backup_{DateTime.Now:yyyyMMdd}" };
            save.FileTypeChoices.Add("Gói sao lưu sổ tay", [".zip"]);
            WinRT.Interop.InitializeWithWindow.Initialize(save, WinRT.Interop.WindowNative.GetWindowHandle(this));
            var f = await save.PickSaveFileAsync();
            if (f == null) return;
            SetBusyProgress(true, "Đang sao lưu toàn bộ sổ tay…");
            try
            {
                await UpdateChecker.ExportBackupZipAsync(f.Path);
                ShowStatus($"Đã sao lưu sổ tay: {Path.GetFileName(f.Path)}");
            }
            catch (Exception ex) { ShowStatus($"Lỗi sao lưu: {ex.Message}"); }
            finally { SetBusyProgress(false); }
        };
        restoreBtn.Click += async (_, _) =>
        {
            flyout.Hide();
            var open = new FileOpenPicker { SuggestedStartLocation = PickerLocationId.DocumentsLibrary };
            open.FileTypeFilter.Add(".zip");
            WinRT.Interop.InitializeWithWindow.Initialize(open, WinRT.Interop.WindowNative.GetWindowHandle(this));
            var f = await open.PickSingleFileAsync();
            if (f == null) return;
            SetBusyProgress(true, "Đang nhập dữ liệu sổ tay…");
            try
            {
                await UpdateChecker.ImportBackupZipAsync(f.Path);
                await InitializeDataAsync();
                ShowStatus("Đã nhập sổ tay thành công!");
            }
            catch (Exception ex) { ShowStatus($"Lỗi nhập sổ tay: {ex.Message}"); }
            finally { SetBusyProgress(false); }
        };

        // ── Version & GitHub Auto-Update ──
        var verText = new TextBlock { Text = $"Phiên bản hiện tại: v{UpdateChecker.CurrentVersion} (Native DirectInk)", FontSize = 12, Foreground = (Brush)Application.Current.Resources["IcWood"] };
        var updateStatus = new TextBlock { Text = "Nhấn kiểm tra để tìm bản cập nhật trên GitHub.", FontSize = 11, Foreground = (Brush)Application.Current.Resources["IcMuted"], TextWrapping = TextWrapping.Wrap, MaxWidth = 280 };
        var checkBtn = new Button { Content = "Kiểm tra cập nhật", HorizontalAlignment = HorizontalAlignment.Stretch, CornerRadius = new CornerRadius(6), FontSize = 12 };
        var installUpdateBtn = new Button
        {
            Content = "Tải & Cài bản mới",
            HorizontalAlignment = HorizontalAlignment.Stretch,
            Background = (Brush)Application.Current.Resources["IcAccent"],
            Foreground = (Brush)Application.Current.Resources["IcChalk"],
            CornerRadius = new CornerRadius(6),
            FontSize = 12,
            Visibility = Visibility.Collapsed,
        };
        UpdateCheckResult? foundUpdate = null;

        checkBtn.Click += async (_, _) =>
        {
            checkBtn.IsEnabled = false;
            updateStatus.Text = "Đang kiểm tra GitHub Releases…";
            var res = await UpdateChecker.CheckLatestAsync();
            foundUpdate = res;
            updateStatus.Text = res.Message;
            installUpdateBtn.Visibility = res.HasUpdate ? Visibility.Visible : Visibility.Collapsed;
            checkBtn.IsEnabled = true;
        };
        installUpdateBtn.Click += async (_, _) =>
        {
            if (foundUpdate == null) return;
            flyout.Hide();
            await DownloadAndInstallUpdateAsync(foundUpdate);
        };

        var backupRow = new Grid { ColumnSpacing = 6 };
        backupRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        backupRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        Grid.SetColumn(backupBtn, 0); Grid.SetColumn(restoreBtn, 1);
        backupRow.Children.Add(backupBtn); backupRow.Children.Add(restoreBtn);

        flyout.Content = new StackPanel
        {
            Spacing = 9, Width = 284,
            Children =
            {
                new TextBlock { Text = "Cài đặt AI (OCR & Giải đề)", FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, FontSize = 13 },
                keyBox,
                modelCombo,
                saveBtn,
                new Border { Height = 1, Background = (Brush)Application.Current.Resources["IcBorder"], Margin = new Thickness(0, 2, 0, 2) },
                new TextBlock { Text = "Sao lưu & Chuyển dữ liệu Sổ tay", FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, FontSize = 12 },
                backupRow,
                migrateElectronBtn,
                new Border { Height = 1, Background = (Brush)Application.Current.Resources["IcBorder"], Margin = new Thickness(0, 2, 0, 2) },
                verText,
                updateStatus,
                checkBtn,
                installUpdateBtn,
            },
        };
        ShowFlyoutGuarded(flyout, (FrameworkElement)sender);
    }

    // ═════════════════════════ Auto Update Check & Prompt ═════════════════════════

    private async Task AutoCheckForUpdatesAsync()
    {
        if (_autoUpdateChecked) return;
        _autoUpdateChecked = true;
        try
        {
            await Task.Delay(2500);
            var res = await UpdateChecker.CheckLatestAsync();
            if (!res.HasUpdate || string.IsNullOrEmpty(res.DownloadUrl) || string.IsNullOrEmpty(res.AssetName))
                return;

            var skipped = _db.GetSetting("skipped_update_version");
            if (string.Equals(skipped, res.LatestTag, StringComparison.OrdinalIgnoreCase))
                return;

            if (Root.XamlRoot == null) return;

            var bodyPanel = new StackPanel { Spacing = 10, MaxWidth = 440 };
            bodyPanel.Children.Add(new TextBlock
            {
                Text = $"Phiên bản mới v{res.LatestTag} đã có mặt trên GitHub (bản hiện tại: v{UpdateChecker.CurrentVersion}).\nBạn có muốn tải xuống và cập nhật ngay không?",
                TextWrapping = TextWrapping.Wrap,
                FontSize = 13,
            });

            if (!string.IsNullOrWhiteSpace(res.ReleaseNotes))
            {
                var notesBox = new TextBox
                {
                    Text = res.ReleaseNotes.Trim(),
                    IsReadOnly = true,
                    AcceptsReturn = true,
                    TextWrapping = TextWrapping.Wrap,
                    FontSize = 12,
                    MaxHeight = 200,
                };
                ScrollViewer.SetVerticalScrollBarVisibility(notesBox, ScrollBarVisibility.Auto);
                bodyPanel.Children.Add(notesBox);
            }

            var dialog = new ContentDialog
            {
                XamlRoot = Root.XamlRoot,
                Title = $"Có bản cập nhật mới v{res.LatestTag}",
                Content = bodyPanel,
                PrimaryButtonText = "Cập nhật ngay",
                SecondaryButtonText = "Bỏ qua bản này",
                CloseButtonText = "Để sau",
                DefaultButton = ContentDialogButton.Primary,
            };

            PushInkSuspend();
            ContentDialogResult choice;
            try
            {
                choice = await dialog.ShowAsync();
            }
            finally
            {
                PopInkSuspend();
            }

            if (choice == ContentDialogResult.Primary)
            {
                await DownloadAndInstallUpdateAsync(res);
            }
            else if (choice == ContentDialogResult.Secondary)
            {
                _db.SetSetting("skipped_update_version", res.LatestTag);
                ShowStatus($"Đã bỏ qua nhắc cập nhật cho v{res.LatestTag}. Bạn vẫn có thể cập nhật thủ công trong Cài đặt (⚙).");
            }
        }
        catch
        {
            // Silent on startup network/dialog errors so normal app launch is never disrupted
        }
    }

    private async Task DownloadAndInstallUpdateAsync(UpdateCheckResult update)
    {
        if (string.IsNullOrEmpty(update.DownloadUrl) || string.IsNullOrEmpty(update.AssetName)) return;
        SetBusyProgress(true, $"Đang tải bản cập nhật v{update.LatestTag}…", 0);
        try
        {
            await SaveCurrentPageAsync(force: true);
            PersistUiSettings();
            _closingSaved = true;
            var exe = await UpdateChecker.DownloadInstallerAsync(
                update.DownloadUrl, update.AssetName,
                pct => SetBusyProgress(true, $"Đang tải v{update.LatestTag}…", pct));
            SetBusyProgress(false);
            UpdateChecker.LaunchInstaller(exe);
            Application.Current.Exit();
            Environment.Exit(0);
        }
        catch (Exception ex)
        {
            SetBusyProgress(false);
            ShowStatus($"Lỗi tải cập nhật: {ex.Message}");
        }
    }
}
