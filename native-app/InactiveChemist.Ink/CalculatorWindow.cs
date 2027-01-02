using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.Web.WebView2.Core;
using System.Text.Json;
using Windows.Graphics;
using Windows.UI;

namespace InactiveChemist.Ink;

/// <summary>
/// Floating always-on-top tool window hosting the React CASIO calculator via WebView2.
/// Built in pure C# (no XAML/XBF resource lookup) so unpackaged WinUI 3 publish never fails
/// to locate ms-appx:///CalculatorWindow.xaml.
/// </summary>
public sealed class CalculatorWindow : Window
{
    private readonly MainWindow _owner;
    private readonly Grid _root;
    private readonly WebView2 _webView;
    private bool _webViewInitialized;
    private bool _webViewReady;
    private bool _allowClose;
    private bool _pendingDark;

    public CalculatorWindow(MainWindow owner, bool dark)
    {
        _owner = owner;
        _pendingDark = dark;
        Title = "Máy tính CASIO (Alt+M)";

        _webView = new WebView2();
        _root = new Grid
        {
            Background = new SolidColorBrush(Color.FromArgb(255, 0x2D, 0x37, 0x32)),
        };
        _root.Children.Add(_webView);
        _root.Loaded += (_, _) => _ = InitWebViewAsync();
        Content = _root;

        SetupChrome();
    }

    private void SetupChrome()
    {
        var icon = System.IO.Path.Combine(AppContext.BaseDirectory, "icon.ico");
        if (File.Exists(icon)) AppWindow.SetIcon(icon);

        var tb = AppWindow.TitleBar;
        tb.BackgroundColor = Color.FromArgb(255, 0x23, 0x2B, 0x27);
        tb.ForegroundColor = Color.FromArgb(255, 0xF5, 0xF3, 0xEE);
        tb.InactiveBackgroundColor = tb.BackgroundColor;
        tb.ButtonBackgroundColor = tb.BackgroundColor;
        tb.ButtonForegroundColor = tb.ForegroundColor;
        tb.ButtonHoverBackgroundColor = Color.FromArgb(255, 0x3E, 0x4A, 0x44);
        tb.ButtonInactiveBackgroundColor = tb.BackgroundColor;

        AppWindow.Resize(new SizeInt32(496, 700));
        if (AppWindow.Presenter is OverlappedPresenter p)
        {
            p.IsAlwaysOnTop = true;
            p.IsMaximizable = false;
            p.IsMinimizable = true;
            p.IsResizable = true;
        }

        // Hide instead of destroying on user close so re-opening is instant and memory/history are preserved
        AppWindow.Closing += (_, e) =>
        {
            if (_allowClose) return;
            e.Cancel = true;
            AppWindow.Hide();
        };
    }

    public void ShowAndFocus(bool dark)
    {
        _pendingDark = dark;
        if (AppWindow.Presenter is OverlappedPresenter { State: OverlappedPresenterState.Minimized } p)
            p.Restore();
        AppWindow.Show();
        Activate();
        if (_webViewReady && _webView.CoreWebView2 != null)
        {
            _webView.CoreWebView2.PostWebMessageAsJson(
                JsonSerializer.Serialize(new { type = "open", widget = "calculator", dark }));
            DispatcherQueue.TryEnqueue(Microsoft.UI.Dispatching.DispatcherQueuePriority.Low, () =>
            {
                if (AppWindow.IsVisible)
                    _webView.Focus(FocusState.Programmatic);
            });
        }
    }

    public void ForceClose()
    {
        _allowClose = true;
        Close();
    }

    private async Task InitWebViewAsync()
    {
        if (_webViewInitialized) return;
        _webViewInitialized = true;
        try
        {
            var distDir = PythonBridge.FindDistDir();
            if (distDir == null)
            {
                _webViewInitialized = false;
                return;
            }

            await _webView.EnsureCoreWebView2Async();
            var core = _webView.CoreWebView2;
            core.SetVirtualHostNameToFolderMapping(
                "widgets.inactivechemist.local",
                distDir,
                CoreWebView2HostResourceAccessKind.Allow);
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.WebMessageReceived += CalcWebView_MessageReceived;
            _webView.Source = new Uri("https://widgets.inactivechemist.local/widgets.html?widget=calculator&standalone=1");
        }
        catch (Exception ex)
        {
            _webViewInitialized = false;
            _owner.DispatcherQueue.TryEnqueue(() =>
                _owner.ReportWidgetError($"WebView2 máy tính chưa sẵn sàng: {ex.Message}"));
        }
    }

    private void CalcWebView_MessageReceived(CoreWebView2 sender, CoreWebView2WebMessageReceivedEventArgs args)
    {
        try
        {
            using var doc = JsonDocument.Parse(args.WebMessageAsJson);
            var root = doc.RootElement.Clone();
            var type = root.TryGetProperty("type", out var t) ? t.GetString() : null;

            if (type == "ready")
            {
                _webViewReady = true;
                sender.PostWebMessageAsJson(
                    JsonSerializer.Serialize(new { type = "open", widget = "calculator", dark = _pendingDark }));
                if (AppWindow.IsVisible)
                {
                    DispatcherQueue.TryEnqueue(Microsoft.UI.Dispatching.DispatcherQueuePriority.Low, () =>
                    {
                        if (AppWindow.IsVisible)
                            _webView.Focus(FocusState.Programmatic);
                    });
                }
            }
            else if (type == "closed")
            {
                if (_webViewReady)
                    AppWindow.Hide();
            }
            else if (type == "insert-image" || type == "insert-text")
            {
                _owner.DispatcherQueue.TryEnqueue(async () =>
                {
                    await _owner.HandleExternalWidgetMessageAsync(type, root, closeOverlay: false);
                });
            }
        }
        catch (Exception ex)
        {
            _owner.DispatcherQueue.TryEnqueue(() =>
                _owner.ReportWidgetError($"Lỗi cầu nối máy tính: {ex.Message}"));
        }
    }
}
