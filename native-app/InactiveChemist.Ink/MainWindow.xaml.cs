using Microsoft.Graphics.Canvas.UI.Xaml;
using Microsoft.UI;
using Microsoft.UI.Input;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Controls.Primitives;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Microsoft.UI.Xaml.Shapes;
using Windows.Data.Pdf;
using Windows.Foundation;
using Windows.Storage;
using Windows.Storage.Pickers;
using Windows.Storage.Streams;
using Windows.System;
using Windows.UI;
using Windows.UI.Core;
using DispatcherQueuePriority = Microsoft.UI.Dispatching.DispatcherQueuePriority;
using DispatcherQueueTimer = Microsoft.UI.Dispatching.DispatcherQueueTimer;
using WInk = Windows.UI.Input.Inking;

namespace InactiveChemist.Ink;

public sealed class PageListItem
{
    public required PageRecord Record { get; init; }
    public string Title => Record.Title;
    public string IconGlyph => string.IsNullOrEmpty(Record.PdfPath) ? "\uE7C3" : "\uEA90";
}

public sealed partial class MainWindow : Window
{
    private const double BoardWidth = 1120;
    private const double PageWidth = 960;
    private const double PageGap = 28;
    private const double PageTop = 40;
    private const double BlankHeight = 3200;
    private const double AddSpaceStep = 1600;

    private enum ToolMode { Pen, Eraser, Lasso, Laser }

    private sealed class PageSlot
    {
        public uint Index;
        public double Top, Height;
        public required Image Image;
        public bool Rendered, Rendering;
    }

    private sealed class StripSlot
    {
        public required PdfStripItem Item;
        public Image? Image;
        public bool Loaded;
    }

    private readonly NotebookDatabase _db = new();
    private readonly InkHistory _history = new();
    private readonly DispatcherQueueTimer _saveTimer;
    private readonly List<PageSlot> _pages = new();
    private readonly List<ToggleButton> _penButtons = new();

    private List<PenPreset> _pens = new();
    private List<NotebookRecord> _notebooks = new();
    private List<PageListItem> _pageItems = new();
    private NotebookRecord _currentNotebook = null!;
    private PageRecord _currentPage = null!;

    private LassoController _lasso = null!;
    private LaserOverlay _laser = null!;
    private BoardObjectManager _objects = null!;
    private List<PdfStripItem> _strips = new();
    private readonly List<StripSlot> _stripSlots = new();

    private PdfDocument? _pdf;
    private int _pdfGeneration;
    private ToolMode _tool = ToolMode.Pen;
    private int _penIndex;
    private bool _dark;
    private GridKind _grid = GridKind.None;
    private bool _mouseInk = true;
    private bool _teachMode;
    private bool _sidebarVisible = true;
    private bool _chromeHidden;
    private bool _inkDirty;
    private bool _closingSaved;
    private bool _suppressUiEvents;
    private bool _switchingPage;
    private int _inkSuspendCount;
    private uint? _overlayPointerId;
    private bool _scrollLockedForOverlay;
    private string _lastDevice = "—";
    private string? _transient;

    public MainWindow()
    {
        InitializeComponent();
        _pens = _db.LoadPens();
        _mouseInk = _db.GetSetting("mouse_ink") != "0";
        _teachMode = _db.GetSetting("teach_mode") == "1";
        _sidebarVisible = _db.GetSetting("sidebar_visible") != "0";
        _penIndex = int.TryParse(_db.GetSetting("pen_index"), out var pi) ? Math.Clamp(pi, 0, Math.Max(0, _pens.Count - 1)) : 0;

        SetupWindowChrome();
        SetupInk();

        _lasso = new LassoController(OverlayLayer, Ink.InkPresenter.StrokeContainer, _history, MarkDirty)
        {
            UseRectangle = _db.GetSetting("lasso_shape") == "rect",
        };
        _laser = new LaserOverlay(OverlayLayer);
        _objects = new BoardObjectManager(ObjectLayer, _db);
        UpdateLassoModeVisual();

        BuildPenGallery();

        _saveTimer = DispatcherQueue.CreateTimer();
        _saveTimer.Interval = TimeSpan.FromSeconds(1.2);
        _saveTimer.IsRepeating = false;
        _saveTimer.Tick += async (_, _) => await SaveCurrentPageAsync();

        BgCombo.DropDownOpened += (_, _) => PushInkSuspend();
        BgCombo.DropDownClosed += (_, _) => PopInkSuspend();
        GridCombo.DropDownOpened += (_, _) => PushInkSuspend();
        GridCombo.DropDownClosed += (_, _) => PopInkSuspend();
        NotebookCombo.DropDownOpened += (_, _) => PushInkSuspend();
        NotebookCombo.DropDownClosed += (_, _) => PopInkSuspend();

        Root.KeyDown += Root_KeyDown;
        Root.Loaded += async (_, _) =>
        {
            await InitializeDataAsync();
            _ = InitWebViewAsync();
            _ = AutoCheckForUpdatesAsync();
        };
    }

    // ═════════════════════════ Window Chrome ═════════════════════════

    private void SetupWindowChrome()
    {
        var icon = System.IO.Path.Combine(AppContext.BaseDirectory, "icon.ico");
        if (File.Exists(icon)) AppWindow.SetIcon(icon);
        var logo = System.IO.Path.Combine(AppContext.BaseDirectory, "icon.png");
        if (File.Exists(logo)) LogoBrush.ImageSource = new BitmapImage(new Uri(logo));

        var tb = AppWindow.TitleBar;
        tb.BackgroundColor = Color.FromArgb(255, 0x2D, 0x37, 0x32);
        tb.ForegroundColor = Color.FromArgb(255, 0xF5, 0xF3, 0xEE);
        tb.InactiveBackgroundColor = tb.BackgroundColor;
        tb.ButtonBackgroundColor = tb.BackgroundColor;
        tb.ButtonForegroundColor = tb.ForegroundColor;
        tb.ButtonHoverBackgroundColor = Color.FromArgb(255, 0x3E, 0x4A, 0x44);
        tb.ButtonInactiveBackgroundColor = tb.BackgroundColor;

        AppWindow.Resize(new Windows.Graphics.SizeInt32(1440, 920));
        if (AppWindow.Presenter is OverlappedPresenter p) p.Maximize();

        AppWindow.Closing += async (_, e) =>
        {
            if (_closingSaved) return;
            e.Cancel = true;
            await SaveCurrentPageAsync(force: true);
            PersistUiSettings();
            _calculatorWindow?.ForceClose();
            _closingSaved = true;
            Close();
        };
    }

    // ═════════════════════════ DirectInk + UnprocessedInput ═════════════════════════

    private void SetupInk()
    {
        var ip = Ink.InkPresenter;
        ip.InputDeviceTypes = CoreInputDeviceTypes.Pen | (_mouseInk ? CoreInputDeviceTypes.Mouse : CoreInputDeviceTypes.None);
        ip.StrokesCollected += (_, e) => { _history.RecordAdded(e.Strokes); MarkDirty(); };
        ip.StrokesErased += (_, e) => { _history.RecordRemoved(e.Strokes); MarkDirty(); };
        ip.StrokeInput.StrokeStarted += (_, e) =>
        {
            _lastDevice = e.CurrentPoint.PointerDevice.PointerDeviceType switch
            {
                Windows.Devices.Input.PointerDeviceType.Pen => "Bút (áp lực thật)",
                Windows.Devices.Input.PointerDeviceType.Mouse => "Chuột",
                _ => "Cảm ứng",
            };
        };

        // Lasso Select (L) & Laser Pointer (K) run directly on OverlayLayer on the UI thread,
        // while Pen & Eraser keep OverlayLayer IsHitTestVisible=false for 0-latency DirectInk.
        OverlayLayer.PointerPressed += Overlay_PointerPressed;
        OverlayLayer.PointerMoved += Overlay_PointerMoved;
        OverlayLayer.PointerReleased += Overlay_PointerReleased;
        OverlayLayer.PointerCanceled += Overlay_PointerReleased;
        OverlayLayer.PointerCaptureLost += Overlay_PointerReleased;
    }

    private void Overlay_PointerPressed(object sender, PointerRoutedEventArgs e)
    {
        if (_tool != ToolMode.Lasso && _tool != ToolMode.Laser) return;
        // Keep touch for palm rejection / ScrollViewer pan & pinch-zoom
        if (e.Pointer.PointerDeviceType == PointerDeviceType.Touch) return;

        // Prevent ScrollViewer DirectManipulation from hijacking Stylus/Pen drags into page scrolling
        if (e.Pointer.PointerDeviceType == PointerDeviceType.Pen)
        {
            Scroller.CancelDirectManipulations();
            Scroller.VerticalScrollMode = ScrollMode.Disabled;
            Scroller.HorizontalScrollMode = ScrollMode.Disabled;
            _scrollLockedForOverlay = true;
        }

        _overlayPointerId = e.Pointer.PointerId;
        OverlayLayer.CapturePointer(e.Pointer);
        var pt = e.GetCurrentPoint(OverlayLayer).Position;
        if (_tool == ToolMode.Lasso)
        {
            if (_objects.TryPointerPressed(pt)) { _lasso.ClearSelection(); }
            else { _lasso.PointerPressed(pt); }
        }
        else if (_tool == ToolMode.Laser) _laser.Begin(pt);
        e.Handled = true;
    }

    private void Overlay_PointerMoved(object sender, PointerRoutedEventArgs e)
    {
        if (_tool != ToolMode.Lasso && _tool != ToolMode.Laser) return;
        if (e.Pointer.PointerDeviceType == PointerDeviceType.Touch) return;
        if (_overlayPointerId != e.Pointer.PointerId) return;
        var cur = e.GetCurrentPoint(OverlayLayer);
        if (!cur.IsInContact) return;
        if (_tool == ToolMode.Lasso)
        {
            if (!_objects.TryPointerMoved(cur.Position)) _lasso.PointerMoved(cur.Position);
        }
        else if (_tool == ToolMode.Laser) _laser.Move(cur.Position);
        e.Handled = true;
    }

    private void Overlay_PointerReleased(object sender, PointerRoutedEventArgs e)
    {
        if (_overlayPointerId != null && e.Pointer.PointerId != _overlayPointerId) return;
        _overlayPointerId = null;

        if (_scrollLockedForOverlay)
        {
            _scrollLockedForOverlay = false;
            Scroller.VerticalScrollMode = ScrollMode.Auto;
            Scroller.HorizontalScrollMode = ScrollMode.Auto;
        }

        if (_tool != ToolMode.Lasso && _tool != ToolMode.Laser) return;
        OverlayLayer.ReleasePointerCaptures();
        if (_tool == ToolMode.Lasso)
        {
            if (!_objects.TryPointerReleased())
            {
                _lasso.PointerReleased();
                if (!_lasso.HasSelection && !_lasso.LastDragBounds.IsEmpty)
                    _objects.TrySelectInRect(_lasso.LastDragBounds);
            }
        }
        else if (_tool == ToolMode.Laser) _laser.End();
        e.Handled = true;
    }

    // ═════════════════════════ OneNote-Style Pen Gallery ═════════════════════════

    private void BuildPenGallery()
    {
        PenPanel.Children.Clear();
        _penButtons.Clear();

        for (int i = 0; i < _pens.Count; i++)
        {
            int idx = i;
            var pen = _pens[i];
            var dot = new Ellipse
            {
                Width = pen.IsHighlighter ? 18 : 14,
                Height = pen.IsHighlighter ? 10 : 14,
                Fill = new SolidColorBrush(pen.ResolveColor(_dark)),
                Stroke = new SolidColorBrush(Color.FromArgb(255, 0x52, 0x62, 0x5A)),
                StrokeThickness = 1.2,
            };
            var btn = new ToggleButton
            {
                Content = dot,
                Padding = new Thickness(8, 6, 8, 6),
                CornerRadius = new CornerRadius(8),
                MinWidth = 0,
            };
            var hotkey = idx < 9 ? $" ({idx + 1})" : "";
            ToolTipService.SetToolTip(btn, $"{pen.Name} · {pen.Width:0.##}px{hotkey} — Nhấn lại để chỉnh màu/độ dày");
            btn.Click += (_, _) =>
            {
                if (_tool == ToolMode.Pen && _penIndex == idx)
                {
                    btn.IsChecked = true;
                    OpenPenEditorFlyout(btn, idx);
                }
                else
                {
                    SelectPen(idx);
                }
            };
            _penButtons.Add(btn);
            PenPanel.Children.Add(btn);
        }
        SyncPenButtonVisuals();
    }

    private void SyncPenButtonVisuals()
    {
        for (int i = 0; i < _penButtons.Count && i < _pens.Count; i++)
        {
            _penButtons[i].IsChecked = _tool == ToolMode.Pen && i == _penIndex;
            if (_penButtons[i].Content is Ellipse dot)
            {
                dot.Fill = new SolidColorBrush(_pens[i].ResolveColor(_dark));
                dot.Width = _pens[i].IsHighlighter ? 18 : 14;
                dot.Height = _pens[i].IsHighlighter ? 10 : 14;
            }
        }
    }

    private void OpenPenEditorFlyout(FrameworkElement target, int idx)
    {
        var pen = _pens[idx];
        var panel = new StackPanel { Spacing = 10, Width = 264, Padding = new Thickness(2) };

        // Name & Type
        var nameBox = new TextBox { Text = pen.Name, Header = "Tên bút", FontSize = 12 };
        nameBox.TextChanged += (_, _) => { pen.Name = nameBox.Text; _db.SavePens(_pens); };
        panel.Children.Add(nameBox);

        var typePanel = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8 };
        var penType = new ToggleButton { Content = "Bút bi", IsChecked = !pen.IsHighlighter, FontSize = 12, CornerRadius = new CornerRadius(6) };
        var hlType = new ToggleButton { Content = "Dạ quang", IsChecked = pen.IsHighlighter, FontSize = 12, CornerRadius = new CornerRadius(6) };
        penType.Click += (_, _) => { pen.IsHighlighter = false; penType.IsChecked = true; hlType.IsChecked = false; ApplyActiveTool(); _db.SavePens(_pens); };
        hlType.Click += (_, _) => { pen.IsHighlighter = true; pen.AutoContrast = false; hlType.IsChecked = true; penType.IsChecked = false; ApplyActiveTool(); _db.SavePens(_pens); };
        typePanel.Children.Add(penType);
        typePanel.Children.Add(hlType);
        panel.Children.Add(typePanel);

        // Width slider
        var widthRow = new Grid();
        var wTitle = new TextBlock { Text = $"Độ dày: {pen.Width:0.##} px", FontSize = 12, Foreground = (Brush)Application.Current.Resources["IcChalk"] };
        widthRow.Children.Add(wTitle);
        panel.Children.Add(widthRow);
        var slider = new Slider { Minimum = 0.25, Maximum = 16, StepFrequency = 0.25, Value = pen.Width };
        slider.ValueChanged += (_, e) =>
        {
            pen.Width = e.NewValue;
            wTitle.Text = $"Độ dày: {pen.Width:0.##} px";
            _suppressUiEvents = true;
            WidthSlider.Value = pen.Width;
            WidthLabel.Text = pen.Width.ToString("0.##");
            _suppressUiEvents = false;
            ApplyActiveTool();
            _db.SavePens(_pens);
        };
        panel.Children.Add(slider);

        // Full color swatch grid
        var grid = new Grid { RowSpacing = 6, ColumnSpacing = 6 };
        for (int c = 0; c < 6; c++) grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        for (int r = 0; r < 3; r++) grid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        for (int k = 0; k < PenPreset.SwatchPalette.Length; k++)
        {
            string hex = PenPreset.SwatchPalette[k];
            var swatchBtn = new Button
            {
                Width = 34, Height = 26, Padding = new Thickness(0), CornerRadius = new CornerRadius(6),
                Background = new SolidColorBrush(PenPreset.ParseHex(hex)),
                BorderBrush = new SolidColorBrush(Color.FromArgb(160, 0xFF, 0xFF, 0xFF)),
                BorderThickness = new Thickness(1),
            };
            swatchBtn.Click += (_, _) =>
            {
                pen.AutoContrast = false;
                pen.ColorHex = hex;
                ApplyActiveTool();
                _db.SavePens(_pens);
            };
            Grid.SetRow(swatchBtn, k / 6);
            Grid.SetColumn(swatchBtn, k % 6);
            grid.Children.Add(swatchBtn);
        }
        panel.Children.Add(grid);

        // Free ColorPicker expander
        var pickerExpander = new Expander { Header = "Chọn màu tự do (RGB / Hex)", HorizontalAlignment = HorizontalAlignment.Stretch };
        var colorPicker = new ColorPicker
        {
            Color = pen.ResolveColor(_dark),
            IsAlphaEnabled = false,
            IsColorChannelTextInputVisible = false,
            IsHexInputVisible = true,
            IsColorPreviewVisible = true,
        };
        colorPicker.ColorChanged += (_, e) =>
        {
            pen.AutoContrast = false;
            pen.ColorHex = PenPreset.ToHex(e.NewColor);
            ApplyActiveTool();
            _db.SavePens(_pens);
        };
        pickerExpander.Content = colorPicker;
        panel.Children.Add(pickerExpander);

        var flyout = new Flyout { Content = panel };

        // Delete button (keep at least 1 pen)
        if (_pens.Count > 1)
        {
            var delBtn = new Button
            {
                Content = "Xóa cây bút này",
                HorizontalAlignment = HorizontalAlignment.Stretch,
                Foreground = new SolidColorBrush(Color.FromArgb(255, 0xFF, 0x7A, 0x70)),
            };
            delBtn.Click += (_, _) =>
            {
                flyout.Hide();
                _pens.RemoveAt(idx);
                _penIndex = Math.Clamp(_penIndex, 0, _pens.Count - 1);
                _db.SavePens(_pens);
                BuildPenGallery();
                ApplyActiveTool();
            };
            panel.Children.Add(delBtn);
        }

        ShowFlyoutGuarded(flyout, target);
    }

    private void AddPen_Click(object sender, RoutedEventArgs e)
    {
        var newPen = new PenPreset
        {
            Name = $"Bút {_pens.Count + 1}",
            ColorHex = "#9333EA",
            Width = 1.25,
            IsHighlighter = false,
        };
        _pens.Add(newPen);
        _penIndex = _pens.Count - 1;
        _tool = ToolMode.Pen;
        _db.SavePens(_pens);
        BuildPenGallery();
        ApplyActiveTool();
        if (_penIndex < _penButtons.Count)
            OpenPenEditorFlyout(_penButtons[_penIndex], _penIndex);
    }

    private void SelectPen(int index)
    {
        _penIndex = Math.Clamp(index, 0, Math.Max(0, _pens.Count - 1));
        _tool = ToolMode.Pen;
        _lasso.ClearSelection();
        _laser.Clear();
        ApplyActiveTool();
        _db.SetSetting("pen_index", _penIndex.ToString());
    }

    private void SetTool(ToolMode mode)
    {
        _tool = mode;
        if (mode != ToolMode.Lasso) { _lasso.ClearSelection(); _objects.ClearSelection(); }
        if (mode != ToolMode.Laser) _laser.Clear();
        ApplyActiveTool();
    }

    private void PushInkSuspend()
    {
        _inkSuspendCount++;
        ApplyActiveTool();
    }

    private void PopInkSuspend()
    {
        _inkSuspendCount = Math.Max(0, _inkSuspendCount - 1);
        ApplyActiveTool();
    }

    private void ShowFlyoutGuarded(Flyout flyout, FrameworkElement target)
    {
        PushInkSuspend();
        flyout.Closed += (_, _) => PopInkSuspend();
        flyout.ShowAt(target);
    }

    private void ApplyActiveTool()
    {
        EraserToggle.IsChecked = _tool == ToolMode.Eraser;
        LassoToggle.IsChecked = _tool == ToolMode.Lasso;
        LaserToggle.IsChecked = _tool == ToolMode.Laser;
        SyncPenButtonVisuals();

        var ip = Ink.InkPresenter;
        bool widgetOpen = ChemWidgetOverlay.Visibility == Visibility.Visible;
        bool suspended = widgetOpen || _inkSuspendCount > 0;
        bool useOverlay = _tool == ToolMode.Lasso || _tool == ToolMode.Laser;
        OverlayLayer.IsHitTestVisible = !suspended && useOverlay;
        OverlayLayer.Background = (!suspended && useOverlay) ? new SolidColorBrush(Colors.Transparent) : null;
        // Disable System DirectManipulation on OverlayLayer when Lasso/Laser is active so Pen drags select instead of scrolling
        OverlayLayer.ManipulationMode = (!suspended && useOverlay)
            ? (ManipulationModes.TranslateX | ManipulationModes.TranslateY)
            : ManipulationModes.System;
        if ((!useOverlay || suspended) && _scrollLockedForOverlay)
        {
            _scrollLockedForOverlay = false;
            _overlayPointerId = null;
            Scroller.VerticalScrollMode = ScrollMode.Auto;
            Scroller.HorizontalScrollMode = ScrollMode.Auto;
        }
        Ink.Visibility = widgetOpen ? Visibility.Collapsed : Visibility.Visible;
        ip.IsInputEnabled = !suspended && !useOverlay;
        ip.InputDeviceTypes = suspended
            ? CoreInputDeviceTypes.None
            : (CoreInputDeviceTypes.Pen | (_mouseInk ? CoreInputDeviceTypes.Mouse : CoreInputDeviceTypes.None));

        switch (_tool)
        {
            case ToolMode.Pen:
                {
                    var pen = _pens[_penIndex];
                    _suppressUiEvents = true;
                    WidthSlider.Value = pen.Width;
                    WidthLabel.Text = pen.Width.ToString("0.##");
                    _suppressUiEvents = false;

                    var da = new WInk.InkDrawingAttributes
                    {
                        Color = pen.ResolveColor(_dark),
                        FitToCurve = true,
                        IgnorePressure = pen.IsHighlighter,
                        DrawAsHighlighter = pen.IsHighlighter,
                        PenTip = pen.IsHighlighter ? WInk.PenTipShape.Rectangle : WInk.PenTipShape.Circle,
                        Size = pen.IsHighlighter
                            ? new Size(pen.Width * 2.0 + 4, pen.Width * 5.5 + 10)
                            : new Size(pen.Width, pen.Width),
                    };
                    ip.UpdateDefaultDrawingAttributes(da);
                    ip.InputProcessingConfiguration.Mode = InkInputProcessingMode.Inking;
                    break;
                }
            case ToolMode.Eraser:
                ip.InputProcessingConfiguration.Mode = InkInputProcessingMode.Erasing;
                break;
            case ToolMode.Lasso:
            case ToolMode.Laser:
                ip.InputProcessingConfiguration.Mode = InkInputProcessingMode.None;
                break;
        }
        UpdateStatus();
    }

    private void Eraser_Click(object sender, RoutedEventArgs e) =>
        SetTool(EraserToggle.IsChecked == true ? ToolMode.Eraser : ToolMode.Pen);

    private void Lasso_Click(object sender, RoutedEventArgs e) =>
        SetTool(LassoToggle.IsChecked == true ? ToolMode.Lasso : ToolMode.Pen);

    private void UpdateLassoModeVisual()
    {
        bool rect = _lasso.UseRectangle;
        LassoIcon.Glyph = rect ? "\uF407" : "\uEF20";
        LassoLabel.Text = rect ? "Chọn □" : "Chọn";
        ToolTipService.SetToolTip(
            LassoToggle,
            rect
                ? "Chọn vùng hình chữ nhật & di chuyển nét/công thức (L)"
                : "Khoanh chọn tự do & di chuyển nét/công thức (L)");
    }

    private void LassoMode_Click(object sender, RoutedEventArgs e)
    {
        var flyout = new Flyout();
        var freeBtn = new Button
        {
            Content = _lasso.UseRectangle ? "Khoanh tự do (Lasso)" : "✓ Khoanh tự do (Lasso)",
            HorizontalAlignment = HorizontalAlignment.Stretch,
            HorizontalContentAlignment = HorizontalAlignment.Left,
            CornerRadius = new CornerRadius(6),
            FontSize = 12,
        };
        var rectBtn = new Button
        {
            Content = _lasso.UseRectangle ? "✓ Chọn hình chữ nhật (□)" : "Chọn hình chữ nhật (□)",
            HorizontalAlignment = HorizontalAlignment.Stretch,
            HorizontalContentAlignment = HorizontalAlignment.Left,
            CornerRadius = new CornerRadius(6),
            FontSize = 12,
        };
        freeBtn.Click += (_, _) =>
        {
            _lasso.UseRectangle = false;
            _db.SetSetting("lasso_shape", "freehand");
            UpdateLassoModeVisual();
            SetTool(ToolMode.Lasso);
            flyout.Hide();
            ShowStatus("Chế độ chọn: Khoanh tự do (Lasso).");
        };
        rectBtn.Click += (_, _) =>
        {
            _lasso.UseRectangle = true;
            _db.SetSetting("lasso_shape", "rect");
            UpdateLassoModeVisual();
            SetTool(ToolMode.Lasso);
            flyout.Hide();
            ShowStatus("Chế độ chọn: Hình chữ nhật (□).");
        };

        flyout.Content = new StackPanel
        {
            Spacing = 6,
            Width = 210,
            Children =
            {
                new TextBlock { Text = "Kiểu vùng chọn (L)", FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, FontSize = 12 },
                freeBtn,
                rectBtn,
            },
        };
        ShowFlyoutGuarded(flyout, (FrameworkElement)sender);
    }

    private void Laser_Click(object sender, RoutedEventArgs e) =>
        SetTool(LaserToggle.IsChecked == true ? ToolMode.Laser : ToolMode.Pen);

    private void WidthSlider_ValueChanged(object sender, RangeBaseValueChangedEventArgs e)
    {
        if (_suppressUiEvents || _pens.Count == 0) return;
        _pens[_penIndex].Width = e.NewValue;
        if (WidthLabel != null) WidthLabel.Text = e.NewValue.ToString("0.##");
        if (_tool == ToolMode.Pen) ApplyActiveTool();
        _db.SavePens(_pens);
    }

    private void MouseToggle_Click(object sender, RoutedEventArgs e)
    {
        _mouseInk = MouseToggle.IsChecked == true;
        Ink.InkPresenter.InputDeviceTypes = CoreInputDeviceTypes.Pen |
            (_mouseInk ? CoreInputDeviceTypes.Mouse : CoreInputDeviceTypes.None);
        _db.SetSetting("mouse_ink", _mouseInk ? "1" : "0");
    }

    // ═════════════════════════ Modes & Hide/Show UI ═════════════════════════

    private void ApplyModeAndChrome()
    {
        PrepModeBtn.IsChecked = !_teachMode;
        TeachModeBtn.IsChecked = _teachMode;

        bool showSidebar = _sidebarVisible && !_chromeHidden;
        SidebarPanel.Visibility = showSidebar ? Visibility.Visible : Visibility.Collapsed;
        SidebarCol.Width = showSidebar ? new GridLength(256) : new GridLength(0);
        SidebarToggleIcon.Glyph = showSidebar ? "\uE76B" : "\uE76C";

        TopBar.Visibility = _chromeHidden ? Visibility.Collapsed : Visibility.Visible;
        StatusBar.Visibility = _chromeHidden ? Visibility.Collapsed : Visibility.Visible;
        RestoreChromeBtn.Visibility = _chromeHidden ? Visibility.Visible : Visibility.Collapsed;
    }

    private void PrepMode_Click(object sender, RoutedEventArgs e)
    {
        _teachMode = false;
        _sidebarVisible = true;
        _chromeHidden = false;
        ApplyModeAndChrome();
        PersistUiSettings();
    }

    private void TeachMode_Click(object sender, RoutedEventArgs e)
    {
        _teachMode = true;
        _sidebarVisible = false;
        ApplyModeAndChrome();
        PersistUiSettings();
    }

    private void ToggleSidebar_Click(object sender, RoutedEventArgs e)
    {
        _sidebarVisible = !_sidebarVisible;
        ApplyModeAndChrome();
        PersistUiSettings();
    }

    private void HideChrome_Click(object sender, RoutedEventArgs e)
    {
        _chromeHidden = true;
        ApplyModeAndChrome();
    }

    private void ShowChrome_Click(object sender, RoutedEventArgs e)
    {
        _chromeHidden = false;
        ApplyModeAndChrome();
    }

    private void PersistUiSettings()
    {
        _db.SetSetting("teach_mode", _teachMode ? "1" : "0");
        _db.SetSetting("sidebar_visible", _sidebarVisible ? "1" : "0");
        _db.SetSetting("mouse_ink", _mouseInk ? "1" : "0");
        _db.SetSetting("pen_index", _penIndex.ToString());
        if (_currentNotebook != null) _db.SetSetting("active_notebook_id", _currentNotebook.Id);
        if (_currentPage != null) _db.SetSetting("active_page_id", _currentPage.Id);
    }

    // ═════════════════════════ Notebooks & Pages (SQLite) ═════════════════════════

    private async Task InitializeDataAsync()
    {
        MouseToggle.IsChecked = _mouseInk;
        ApplyModeAndChrome();

        var (nb, page) = _db.EnsureInitialData();
        _currentNotebook = nb;
        _currentPage = page;

        RefreshNotebooksUi();
        RefreshPagesUi();
        await LoadPageIntoBoardAsync(page, restoreScroll: true);
        ApplyActiveTool();
    }

    private void RefreshNotebooksUi()
    {
        _suppressUiEvents = true;
        _notebooks = _db.ListNotebooks();
        NotebookCombo.ItemsSource = _notebooks;
        NotebookCombo.SelectedItem = _notebooks.FirstOrDefault(n => n.Id == _currentNotebook.Id) ?? _notebooks.FirstOrDefault();
        _suppressUiEvents = false;
    }

    private void RefreshPagesUi()
    {
        _suppressUiEvents = true;
        var pages = _db.ListPages(_currentNotebook.Id);
        _pageItems = pages.Select(p => new PageListItem { Record = p }).ToList();
        PagesList.ItemsSource = _pageItems;
        PagesList.SelectedItem = _pageItems.FirstOrDefault(p => p.Record.Id == _currentPage.Id) ?? _pageItems.FirstOrDefault();
        _suppressUiEvents = false;
    }

    private async void NotebookCombo_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_suppressUiEvents || _switchingPage || NotebookCombo.SelectedItem is not NotebookRecord nb || nb.Id == _currentNotebook?.Id) return;
        _switchingPage = true;
        try
        {
            await SaveCurrentPageAsync(force: true);
            _currentNotebook = nb;
            var pages = _db.ListPages(nb.Id);
            if (pages.Count == 0) pages.Add(_db.CreatePage(nb.Id, "Trang 1"));
            _currentPage = pages[0];
            RefreshPagesUi();
            await LoadPageIntoBoardAsync(_currentPage, restoreScroll: true);
            PersistUiSettings();
        }
        finally { _switchingPage = false; }
    }

    private async void PagesList_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_suppressUiEvents || _switchingPage || PagesList.SelectedItem is not PageListItem item || item.Record.Id == _currentPage?.Id) return;
        _switchingPage = true;
        try
        {
            await SaveCurrentPageAsync(force: true);
            _currentPage = item.Record;
            await LoadPageIntoBoardAsync(_currentPage, restoreScroll: true);
            PersistUiSettings();
        }
        finally { _switchingPage = false; }
    }

    private void NewNotebook_Click(object sender, RoutedEventArgs e)
    {
        ShowPromptFlyout((FrameworkElement)sender, "Tạo sổ tay mới", $"Sổ tay {_notebooks.Count + 1}", async name =>
        {
            await SaveCurrentPageAsync(force: true);
            _currentNotebook = _db.CreateNotebook(name);
            _currentPage = _db.CreatePage(_currentNotebook.Id, "Trang 1");
            RefreshNotebooksUi();
            RefreshPagesUi();
            await LoadPageIntoBoardAsync(_currentPage, restoreScroll: false);
            PersistUiSettings();
            ShowStatus($"Đã tạo sổ tay \"{name}\".");
        });
    }

    private void RenameNotebook_Click(object sender, RoutedEventArgs e)
    {
        ShowPromptFlyout((FrameworkElement)sender, "Đổi tên sổ tay", _currentNotebook.Name, name =>
        {
            _db.RenameNotebook(_currentNotebook.Id, name);
            _currentNotebook.Name = name;
            RefreshNotebooksUi();
            UpdateWindowTitle();
            return Task.CompletedTask;
        });
    }

    private void DeleteNotebook_Click(object sender, RoutedEventArgs e)
    {
        if (_notebooks.Count <= 1) { ShowStatus("Cần giữ lại ít nhất 1 sổ tay."); return; }
        ShowConfirmFlyout((FrameworkElement)sender, $"Xóa sổ tay \"{_currentNotebook.Name}\" và toàn bộ các trang?", "Xóa sổ tay", async () =>
        {
            if (_switchingPage) return;
            _switchingPage = true;
            try
            {
                _db.DeleteNotebook(_currentNotebook.Id);
                var (nb, pg) = _db.EnsureInitialData();
                _currentNotebook = nb;
                _currentPage = pg;
                RefreshNotebooksUi();
                RefreshPagesUi();
                await LoadPageIntoBoardAsync(_currentPage, restoreScroll: true);
                PersistUiSettings();
            }
            finally { _switchingPage = false; }
        });
    }

    private async void NewBlankPage_Click(object sender, RoutedEventArgs e)
    {
        await SaveCurrentPageAsync(force: true);
        _currentPage = _db.CreatePage(_currentNotebook.Id, $"Trang {_pageItems.Count + 1}", null, _dark ? "board" : "white", _currentPage?.Grid ?? "none");
        RefreshPagesUi();
        await LoadPageIntoBoardAsync(_currentPage, restoreScroll: false);
        PersistUiSettings();
    }

    private async void OpenPdfPage_Click(object sender, RoutedEventArgs e)
    {
        var picker = new FileOpenPicker { SuggestedStartLocation = PickerLocationId.DocumentsLibrary };
        picker.FileTypeFilter.Add(".pdf");
        WinRT.Interop.InitializeWithWindow.Initialize(picker, WinRT.Interop.WindowNative.GetWindowHandle(this));
        var file = await picker.PickSingleFileAsync();
        if (file == null) return;

        await SaveCurrentPageAsync(force: true);
        var title = System.IO.Path.GetFileNameWithoutExtension(file.Path);
        _currentPage = _db.CreatePage(_currentNotebook.Id, title, file.Path, "white", "none");
        RefreshPagesUi();
        await LoadPageIntoBoardAsync(_currentPage, restoreScroll: false);
        PersistUiSettings();
    }

    private void RenamePage_Click(object sender, RoutedEventArgs e)
    {
        ShowPromptFlyout((FrameworkElement)sender, "Đổi tên trang", _currentPage.Title, name =>
        {
            _currentPage.Title = name;
            _db.UpdatePage(_currentPage);
            RefreshPagesUi();
            UpdateWindowTitle();
            return Task.CompletedTask;
        });
    }

    private void DeletePage_Click(object sender, RoutedEventArgs e)
    {
        if (_pageItems.Count <= 1) { ShowStatus("Mỗi sổ tay cần ít nhất 1 trang."); return; }
        ShowConfirmFlyout((FrameworkElement)sender, $"Xóa trang \"{_currentPage.Title}\" và toàn bộ nét viết?", "Xóa trang", async () =>
        {
            _db.DeletePage(_currentPage.Id);
            var remaining = _db.ListPages(_currentNotebook.Id);
            _currentPage = remaining[0];
            RefreshPagesUi();
            await LoadPageIntoBoardAsync(_currentPage, restoreScroll: true);
            PersistUiSettings();
        });
    }

    // ═════════════════════════ Page Loading & PDF ═════════════════════════

    private void UpdateWindowTitle() =>
        Title = $"{_currentPage.Title} — {_currentNotebook.Name} · Inactive Chemist";

    private async Task LoadPageIntoBoardAsync(PageRecord page, bool restoreScroll)
    {
        _lasso.ClearSelection();
        _objects.ClearSelection();
        _laser.Clear();
        _pdfGeneration++;
        _pdf = null;
        _pages.Clear();
        _strips.Clear();
        _stripSlots.Clear();
        PageLayer.Children.Clear();
        UpdateWindowTitle();

        _suppressUiEvents = true;
        _dark = page.Background == "board";
        _grid = page.Grid switch { "ruled" => GridKind.Ruled, "squares" => GridKind.Squares, "hex" => GridKind.Hex, _ => GridKind.None };
        BgCombo.SelectedIndex = _dark ? 1 : 0;
        GridCombo.SelectedIndex = _grid switch { GridKind.Ruled => 1, GridKind.Squares => 2, GridKind.Hex => 3, _ => 0 };
        Board.Background = new SolidColorBrush(_dark ? Color.FromArgb(255, 0x23, 0x2B, 0x27) : Colors.White);
        _suppressUiEvents = false;

        if (!string.IsNullOrEmpty(page.PdfStripsJson))
        {
            LayoutStripsFromJson(page.PdfStripsJson);
        }
        else if (!string.IsNullOrEmpty(page.PdfPath) && File.Exists(page.PdfPath))
        {
            try
            {
                var file = await StorageFile.GetFileFromPathAsync(page.PdfPath);
                _pdf = await PdfDocument.LoadFromFileAsync(file);
                LayoutPdfPages();
            }
            catch (Exception ex) { ShowStatus($"Không mở được PDF: {ex.Message}"); }
        }

        ApplyBoardSize();
        await _objects.LoadPageAsync(page.Id);
        await LoadInkFileAsync(page.Id);
        if (_tool == ToolMode.Pen) ApplyActiveTool();

        double sx = restoreScroll ? page.ScrollX : 0;
        double sy = restoreScroll ? page.ScrollY : 0;
        float z = restoreScroll ? Math.Clamp(page.Zoom, 0.25f, 6f) : 1f;
        DispatcherQueue.TryEnqueue(DispatcherQueuePriority.Low, () =>
        {
            Scroller.ChangeView(sx, sy, z, true);
            UpdateVisiblePages();
            UpdateVisibleStrips();
            Scroller.Focus(FocusState.Programmatic);
        });
    }

    private void LayoutPdfPages()
    {
        if (_pdf == null) return;
        double left = (BoardWidth - PageWidth) / 2, y = PageTop;
        for (uint i = 0; i < _pdf.PageCount; i++)
        {
            using var page = _pdf.GetPage(i);
            double h = Math.Round(PageWidth * page.Size.Height / Math.Max(1, page.Size.Width));

            var paper = new Rectangle
            {
                Width = PageWidth, Height = h, Fill = new SolidColorBrush(Colors.White),
                Stroke = new SolidColorBrush(Color.FromArgb(60, 0, 0, 0)), StrokeThickness = 1,
            };
            Canvas.SetLeft(paper, left); Canvas.SetTop(paper, y);
            var img = new Image { Width = PageWidth, Height = h, Stretch = Stretch.Fill };
            Canvas.SetLeft(img, left); Canvas.SetTop(img, y);
            PageLayer.Children.Add(paper);
            PageLayer.Children.Add(img);

            _pages.Add(new PageSlot { Index = i, Top = y, Height = h, Image = img });
            y += h + PageGap;
        }
    }

    private void UpdateVisiblePages()
    {
        if (_pdf == null || _pages.Count == 0) return;
        double z = Math.Max(0.01, Scroller.ZoomFactor);
        double top = Scroller.VerticalOffset / z, bottom = top + Scroller.ViewportHeight / z;
        double span = Math.Max(400, bottom - top);

        foreach (var slot in _pages)
        {
            double sTop = slot.Top, sBottom = slot.Top + slot.Height;
            bool near = sBottom >= top - span && sTop <= bottom + span;
            bool far = sBottom < top - span * 4 || sTop > bottom + span * 4;
            if (near && !slot.Rendered && !slot.Rendering) _ = RenderPageAsync(slot, _pdfGeneration);
            else if (far && slot.Rendered) { slot.Image.Source = null; slot.Rendered = false; }
        }
    }

    private async Task RenderPageAsync(PageSlot slot, int generation)
    {
        if (_pdf == null) return;
        slot.Rendering = true;
        try
        {
            double scale = (Root.XamlRoot?.RasterizationScale ?? 1.0) * 1.6;
            uint pxWidth = (uint)Math.Min(3000, PageWidth * scale);
            using var page = _pdf.GetPage(slot.Index);
            using var stream = new InMemoryRandomAccessStream();
            await page.RenderToStreamAsync(stream, new PdfPageRenderOptions { DestinationWidth = pxWidth, BackgroundColor = Colors.White });
            if (generation != _pdfGeneration) return;
            stream.Seek(0);
            var bmp = new BitmapImage();
            await bmp.SetSourceAsync(stream);
            if (generation != _pdfGeneration) return;
            slot.Image.Source = bmp;
            slot.Rendered = true;
        }
        catch (Exception ex) { ShowStatus($"Lỗi render trang {slot.Index + 1}: {ex.Message}"); }
        finally { slot.Rendering = false; }
    }

    private void Scroller_ViewChanged(object? sender, ScrollViewerViewChangedEventArgs e)
    {
        UpdateVisiblePages();
        UpdateVisibleStrips();
        UpdateStatus();
        if (!e.IsIntermediate && _currentPage != null)
        {
            _currentPage.ScrollX = Scroller.HorizontalOffset;
            _currentPage.ScrollY = Scroller.VerticalOffset;
            _currentPage.Zoom = Scroller.ZoomFactor;
            _db.UpdatePage(_currentPage);
        }
    }

    // ═════════════════════════ Background / Grid / Sizing ═════════════════════════

    private void BgCanvas_RegionsInvalidated(CanvasVirtualControl sender, CanvasRegionsInvalidatedEventArgs args)
    {
        foreach (var region in args.InvalidatedRegions)
        {
            using var ds = sender.CreateDrawingSession(region);
            BoardBackground.Draw(ds, region, _dark, _grid);
        }
    }

    private void BgCombo_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_suppressUiEvents || BgCombo.SelectedItem is not ComboBoxItem { Tag: string tag }) return;
        _dark = tag == "board";
        _currentPage.Background = tag;
        Board.Background = new SolidColorBrush(_dark ? Color.FromArgb(255, 0x23, 0x2B, 0x27) : Colors.White);
        BgCanvas.Invalidate();
        if (_tool == ToolMode.Pen) ApplyActiveTool();
        else SyncPenButtonVisuals();
        _db.UpdatePage(_currentPage);
    }

    private void GridCombo_SelectionChanged(object sender, SelectionChangedEventArgs e)
    {
        if (_suppressUiEvents || GridCombo.SelectedItem is not ComboBoxItem { Tag: string tag }) return;
        _grid = tag switch { "ruled" => GridKind.Ruled, "squares" => GridKind.Squares, "hex" => GridKind.Hex, _ => GridKind.None };
        _currentPage.Grid = tag;
        BgCanvas.Invalidate();
        _db.UpdatePage(_currentPage);
    }

    private void ApplyBoardSize()
    {
        double baseH = BlankHeight;
        if (_strips.Count > 0) baseH = Math.Max(BlankHeight, _strips[^1].Top + _strips[^1].Height + 240);
        else if (_pages.Count > 0) baseH = _pages[^1].Top + _pages[^1].Height + PageGap * 4;
        double h = baseH + (_currentPage?.ExtraHeight ?? 0);
        foreach (FrameworkElement el in new FrameworkElement[] { Board, BgCanvas, PageLayer, ObjectLayer, Ink, OverlayLayer })
        {
            el.Width = BoardWidth;
            el.Height = h;
        }
        BgCanvas.Invalidate();
        UpdateStatus();
    }

    private void AddSpace_Click(object sender, RoutedEventArgs e)
    {
        _currentPage.ExtraHeight += AddSpaceStep;
        ApplyBoardSize();
        _db.UpdatePage(_currentPage);
    }

    // ═════════════════════════ Undo / Redo / Clear ═════════════════════════

    private void Undo_Click(object sender, RoutedEventArgs e) => Undo();
    private void Redo_Click(object sender, RoutedEventArgs e) => Redo();

    private void Undo()
    {
        _lasso.ClearSelection();
        if (_history.Undo(Ink.InkPresenter.StrokeContainer)) MarkDirty();
    }

    private void Redo()
    {
        _lasso.ClearSelection();
        if (_history.Redo(Ink.InkPresenter.StrokeContainer)) MarkDirty();
    }

    private void Clear_Click(object sender, RoutedEventArgs e)
    {
        var strokes = Ink.InkPresenter.StrokeContainer.GetStrokes();
        if (strokes.Count == 0) return;
        ShowConfirmFlyout((FrameworkElement)sender, $"Xóa toàn bộ {strokes.Count} nét trên trang này? (Có thể Ctrl+Z)", "Xóa hết", () =>
        {
            _lasso.ClearSelection();
            _history.RecordRemoved(strokes);
            Ink.InkPresenter.StrokeContainer.Clear();
            MarkDirty();
            return Task.CompletedTask;
        });
    }

    // ═════════════════════════ Keyboard Shortcuts ═════════════════════════

    private void Root_KeyDown(object sender, KeyRoutedEventArgs e)
    {
        if (e.OriginalSource is TextBox) return;
        bool ctrl = InputKeyboardSource.GetKeyStateForCurrentThread(VirtualKey.Control).HasFlag(CoreVirtualKeyStates.Down);
        bool shift = InputKeyboardSource.GetKeyStateForCurrentThread(VirtualKey.Shift).HasFlag(CoreVirtualKeyStates.Down);
        bool alt = InputKeyboardSource.GetKeyStateForCurrentThread(VirtualKey.Menu).HasFlag(CoreVirtualKeyStates.Down);

        if (e.Key == VirtualKey.F2 || (alt && e.Key == VirtualKey.H))
        {
            _chromeHidden = !_chromeHidden;
            ApplyModeAndChrome();
            e.Handled = true;
        }
        else if (ctrl && e.Key == VirtualKey.B) { ToggleSidebar_Click(this, new RoutedEventArgs()); e.Handled = true; }
        else if (ctrl && e.Key == VirtualKey.Z) { if (shift) Redo(); else Undo(); e.Handled = true; }
        else if (ctrl && e.Key == VirtualKey.Y) { Redo(); e.Handled = true; }
        else if (ctrl && e.Key == VirtualKey.O) { OpenPdfPage_Click(this, new RoutedEventArgs()); e.Handled = true; }
        else if (ctrl && e.Key == VirtualKey.N) { NewBlankPage_Click(this, new RoutedEventArgs()); e.Handled = true; }
        else if (ctrl && e.Key == VirtualKey.S) { _ = SaveCurrentPageAsync(force: true); ShowStatus("Đã lưu trang."); e.Handled = true; }
        else if (ctrl && e.Key == VirtualKey.C && _lasso.HasSelection) { _lasso.CopySelected(); ShowStatus("Đã sao chép nét chọn."); e.Handled = true; }
        else if (ctrl && e.Key == VirtualKey.V)
        {
            _ = HandlePasteAsync();
            e.Handled = true;
        }
        else if (ctrl && e.Key == VirtualKey.P) { OpenChemWidget("periodic"); e.Handled = true; }
        else if (alt && e.Key == VirtualKey.F) { OpenChemWidget("formula"); e.Handled = true; }
        else if (alt && e.Key == VirtualKey.O) { OpenChemWidget("organic"); e.Handled = true; }
        else if (alt && e.Key == VirtualKey.L) { OpenChemWidget("labware"); e.Handled = true; }
        else if (alt && e.Key == VirtualKey.M) { OpenCalculatorWindow(); e.Handled = true; }
        else if ((e.Key == VirtualKey.Delete || e.Key == VirtualKey.Back) && (_objects.HasSelection || _lasso.HasSelection))
        {
            if (!_objects.DeleteSelected()) _lasso.DeleteSelected();
            e.Handled = true;
        }
        else if (e.Key == VirtualKey.Escape)
        {
            if (ChemWidgetOverlay.Visibility == Visibility.Visible) { CloseChemWidget(); e.Handled = true; }
            else if (_objects.HasSelection || _lasso.HasSelection) { _objects.ClearSelection(); _lasso.ClearSelection(); e.Handled = true; }
        }
        else if (!ctrl && !alt && e.Key == VirtualKey.E) { SetTool(_tool == ToolMode.Eraser ? ToolMode.Pen : ToolMode.Eraser); e.Handled = true; }
        else if (!ctrl && !alt && e.Key == VirtualKey.L) { SetTool(_tool == ToolMode.Lasso ? ToolMode.Pen : ToolMode.Lasso); e.Handled = true; }
        else if (!ctrl && !alt && e.Key == VirtualKey.K) { SetTool(_tool == ToolMode.Laser ? ToolMode.Pen : ToolMode.Laser); e.Handled = true; }
        else if (!ctrl && !alt && e.Key >= VirtualKey.Number1 && e.Key <= VirtualKey.Number9)
        {
            int idx = e.Key - VirtualKey.Number1;
            if (idx < _pens.Count) { SelectPen(idx); e.Handled = true; }
        }
        else if (e.Key == VirtualKey.PageDown || e.Key == VirtualKey.PageUp)
        {
            double step = Scroller.ViewportHeight * 0.85 * (e.Key == VirtualKey.PageDown ? 1 : -1);
            Scroller.ChangeView(null, Scroller.VerticalOffset + step, null);
            e.Handled = true;
        }
    }

    // ═════════════════════════ Persistence (ISF + SQLite) ═════════════════════════

    private void MarkDirty()
    {
        _inkDirty = true;
        _saveTimer.Stop();
        _saveTimer.Start();
        UpdateStatus();
    }

    private async Task SaveCurrentPageAsync(bool force = false)
    {
        if (_currentPage == null) return;
        if (_inkDirty || force)
        {
            try
            {
                var path = NotebookDatabase.InkPathFor(_currentPage.Id);
                var container = Ink.InkPresenter.StrokeContainer;
                if (container.GetStrokes().Count == 0) { if (File.Exists(path)) File.Delete(path); }
                else
                {
                    var tmp = path + ".tmp";
                    using (var fs = File.Create(tmp))
                    using (var os = fs.AsOutputStream())
                    {
                        await container.SaveAsync(os);
                        await os.FlushAsync();
                    }
                    File.Move(tmp, path, overwrite: true);
                }
                _inkDirty = false;
            }
            catch (Exception ex) { ShowStatus($"Không lưu được nét viết: {ex.Message}"); }
        }

        _currentPage.ScrollX = Scroller.HorizontalOffset;
        _currentPage.ScrollY = Scroller.VerticalOffset;
        _currentPage.Zoom = Scroller.ZoomFactor;
        _db.UpdatePage(_currentPage);
        UpdateStatus();
    }

    private async Task LoadInkFileAsync(string pageId)
    {
        var container = Ink.InkPresenter.StrokeContainer;
        container.Clear();
        _history.Reset();
        _inkDirty = false;
        var path = NotebookDatabase.InkPathFor(pageId);
        if (!File.Exists(path)) return;
        try
        {
            // Read .isf bytes off the UI thread so disk I/O never stalls page switching
            var bytes = await Task.Run(() => File.ReadAllBytes(path));
            using var ms = new MemoryStream(bytes);
            await container.LoadAsync(ms.AsInputStream());
        }
        catch (Exception ex) { ShowStatus($"Không đọc được nét viết đã lưu: {ex.Message}"); }
        UpdateStatus();
    }

    // ═════════════════════════ Lightweight Flyouts & Status ═════════════════════════

    private void ShowPromptFlyout(FrameworkElement target, string title, string initial, Func<string, Task> onSubmit)
    {
        var flyout = new Flyout();
        var box = new TextBox { Text = initial, Width = 230 };
        var okBtn = new Button
        {
            Content = "Lưu",
            Background = (Brush)Application.Current.Resources["IcAccent"],
            Foreground = (Brush)Application.Current.Resources["IcChalk"],
            CornerRadius = new CornerRadius(6),
            Padding = new Thickness(14, 5, 14, 5),
        };
        var cancelBtn = new Button { Content = "Hủy", CornerRadius = new CornerRadius(6), Padding = new Thickness(12, 5, 12, 5) };

        async Task SubmitAsync()
        {
            var text = box.Text.Trim();
            flyout.Hide();
            if (!string.IsNullOrEmpty(text)) await onSubmit(text);
        }

        okBtn.Click += async (_, _) => await SubmitAsync();
        cancelBtn.Click += (_, _) => flyout.Hide();
        box.KeyDown += async (_, e) =>
        {
            if (e.Key == VirtualKey.Enter) { e.Handled = true; await SubmitAsync(); }
            else if (e.Key == VirtualKey.Escape) { e.Handled = true; flyout.Hide(); }
        };

        var panel = new StackPanel
        {
            Spacing = 8,
            Children =
            {
                new TextBlock { Text = title, FontWeight = Microsoft.UI.Text.FontWeights.SemiBold, FontSize = 13 },
                box,
                new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8, HorizontalAlignment = HorizontalAlignment.Right, Children = { cancelBtn, okBtn } },
            },
        };
        flyout.Content = panel;
        flyout.Opened += (_, _) => { box.Focus(FocusState.Programmatic); box.SelectAll(); };
        ShowFlyoutGuarded(flyout, target);
    }

    private void ShowConfirmFlyout(FrameworkElement target, string message, string confirmLabel, Func<Task> onConfirm)
    {
        var flyout = new Flyout();
        var okBtn = new Button
        {
            Content = confirmLabel,
            Background = (Brush)Application.Current.Resources["IcAccent"],
            Foreground = (Brush)Application.Current.Resources["IcChalk"],
            CornerRadius = new CornerRadius(6),
            Padding = new Thickness(14, 5, 14, 5),
        };
        var cancelBtn = new Button { Content = "Hủy", CornerRadius = new CornerRadius(6), Padding = new Thickness(12, 5, 12, 5) };
        okBtn.Click += async (_, _) => { flyout.Hide(); await onConfirm(); };
        cancelBtn.Click += (_, _) => flyout.Hide();

        flyout.Content = new StackPanel
        {
            Spacing = 10, MaxWidth = 270,
            Children =
            {
                new TextBlock { Text = message, TextWrapping = TextWrapping.Wrap, FontSize = 13 },
                new StackPanel { Orientation = Orientation.Horizontal, Spacing = 8, HorizontalAlignment = HorizontalAlignment.Right, Children = { cancelBtn, okBtn } },
            },
        };
        ShowFlyoutGuarded(flyout, target);
    }

    private void ShowStatus(string msg)
    {
        _transient = msg;
        UpdateStatus();
        var t = DispatcherQueue.CreateTimer();
        t.Interval = TimeSpan.FromSeconds(5);
        t.IsRepeating = false;
        t.Tick += (_, _) => { _transient = null; UpdateStatus(); };
        t.Start();
    }

    private void UpdateStatus()
    {
        if (StatusText == null || _currentPage == null) return;
        int n = Ink.InkPresenter.StrokeContainer.GetStrokes().Count;
        string doc = _pdf != null ? $"{_pdf.PageCount} trang PDF" : "Bảng trống";
        string tool = _tool switch
        {
            ToolMode.Eraser => "Tẩy (E)",
            ToolMode.Lasso => _lasso.UseRectangle ? "Chọn hình chữ nhật (L)" : "Khoanh chọn (L)",
            ToolMode.Laser => "Laser (K)",
            _ => $"{_pens[_penIndex].Name} {_pens[_penIndex].Width:0.##}px",
        };
        StatusText.Text = _transient ??
            $"{_currentPage.Title} ({doc}) · {n} nét · Zoom {Scroller.ZoomFactor:P0} · {tool} · {_lastDevice}" +
            (_inkDirty ? " · đang lưu…" : " · đã lưu");
    }
}
