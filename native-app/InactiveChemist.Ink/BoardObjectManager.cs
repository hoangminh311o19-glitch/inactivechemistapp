using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Media.Imaging;
using Windows.Foundation;
using Windows.Storage.Streams;
using Windows.UI;

namespace InactiveChemist.Ink;

/// <summary>
/// Manages inserted chemistry objects (KaTeX formulas, organic structures, ReShiki labware, text)
/// on a dedicated Canvas layer beneath InkCanvas, with selection, drag-move, corner-resize, and delete.
/// </summary>
internal sealed class BoardObjectManager
{
    private sealed class Entry
    {
        public required BoardObjectRecord Record;
        public required Grid Root;
        public required Border Frame;
        public required Border ResizeGrip;
    }

    private readonly Canvas _layer;
    private readonly NotebookDatabase _db;
    private readonly List<Entry> _entries = new();

    private Entry? _selected;
    private bool _dragging;
    private bool _resizing;
    private Point _lastPt;

    public bool HasSelection => _selected != null;
    public IReadOnlyList<BoardObjectRecord> Objects => _entries.Select(e => e.Record).ToList();

    public BoardObjectManager(Canvas layer, NotebookDatabase db)
    {
        _layer = layer;
        _db = db;
    }

    public void ClearView()
    {
        _selected = null;
        _dragging = false;
        _resizing = false;
        _entries.Clear();
        _layer.Children.Clear();
    }

    public async Task LoadPageAsync(string pageId)
    {
        ClearView();
        foreach (var rec in _db.ListObjects(pageId))
        {
            await AddVisualAsync(rec);
        }
    }

    public async Task<BoardObjectRecord> InsertImageAsync(string pageId, string pngBase64, double x, double y, double width, double height, string kind, string? metaJson = null)
    {
        var rec = new BoardObjectRecord
        {
            PageId = pageId,
            Kind = kind,
            X = Math.Max(0, x),
            Y = Math.Max(0, y),
            Width = Math.Clamp(width, 24, 960),
            Height = Math.Clamp(height, 24, 960),
            Payload = pngBase64,
            MetaJson = metaJson,
            ZIndex = _entries.Count,
        };
        _db.UpsertObject(rec);
        var entry = await AddVisualAsync(rec);
        Select(entry);
        return rec;
    }

    public async Task<BoardObjectRecord> InsertTextAsync(string pageId, string text, double x, double y, bool darkBoard)
    {
        double w = Math.Clamp(text.Length * 16 + 32, 100, 640);
        var rec = new BoardObjectRecord
        {
            PageId = pageId,
            Kind = "text",
            X = Math.Max(0, x),
            Y = Math.Max(0, y),
            Width = w,
            Height = 46,
            Payload = text,
            MetaJson = darkBoard ? "dark" : "light",
            ZIndex = _entries.Count,
        };
        _db.UpsertObject(rec);
        var entry = await AddVisualAsync(rec);
        Select(entry);
        return rec;
    }

    private async Task<Entry> AddVisualAsync(BoardObjectRecord rec)
    {
        var root = new Grid { Width = rec.Width, Height = rec.Height };
        var frame = new Border
        {
            BorderThickness = new Thickness(0),
            BorderBrush = new SolidColorBrush(Color.FromArgb(255, 0xC8, 0x92, 0x5A)),
            CornerRadius = new CornerRadius(4),
        };

        if (rec.Kind == "text")
        {
            bool dark = rec.MetaJson == "dark";
            frame.Child = new TextBlock
            {
                Text = rec.Payload,
                FontSize = 24,
                TextWrapping = TextWrapping.Wrap,
                Foreground = new SolidColorBrush(dark ? Color.FromArgb(255, 0xF5, 0xF3, 0xEE) : Color.FromArgb(255, 0x11, 0x11, 0x11)),
                VerticalAlignment = VerticalAlignment.Center,
                Padding = new Thickness(6, 2, 6, 2),
            };
        }
        else
        {
            var img = new Image { Stretch = Stretch.Uniform };
            try
            {
                var bytes = Convert.FromBase64String(rec.Payload);
                using var ms = new InMemoryRandomAccessStream();
                using (var writer = new DataWriter(ms.GetOutputStreamAt(0)))
                {
                    writer.WriteBytes(bytes);
                    await writer.StoreAsync();
                    await writer.FlushAsync();
                    writer.DetachStream();
                }
                ms.Seek(0);
                var bmp = new BitmapImage();
                await bmp.SetSourceAsync(ms);
                img.Source = bmp;
            }
            catch { /* invalid image payload */ }
            frame.Child = img;
        }

        var grip = new Border
        {
            Width = 14, Height = 14,
            CornerRadius = new CornerRadius(7),
            Background = new SolidColorBrush(Color.FromArgb(255, 0xB8, 0x32, 0x27)),
            BorderBrush = new SolidColorBrush(Color.FromArgb(255, 0xF5, 0xF3, 0xEE)),
            BorderThickness = new Thickness(1.5),
            HorizontalAlignment = HorizontalAlignment.Right,
            VerticalAlignment = VerticalAlignment.Bottom,
            Margin = new Thickness(0, 0, -6, -6),
            Visibility = Visibility.Collapsed,
        };

        root.Children.Add(frame);
        root.Children.Add(grip);
        Canvas.SetLeft(root, rec.X);
        Canvas.SetTop(root, rec.Y);
        _layer.Children.Add(root);

        var entry = new Entry { Record = rec, Root = root, Frame = frame, ResizeGrip = grip };
        _entries.Add(entry);
        return entry;
    }

    public void ClearSelection() => Select(null);

    private void Select(Entry? entry)
    {
        if (_selected != null)
        {
            _selected.Frame.BorderThickness = new Thickness(0);
            _selected.ResizeGrip.Visibility = Visibility.Collapsed;
        }
        _selected = entry;
        if (_selected != null)
        {
            _selected.Frame.BorderThickness = new Thickness(1.6);
            _selected.ResizeGrip.Visibility = Visibility.Visible;
        }
    }

    /// <summary>
    /// Attempts to hit-test an object (or its resize grip) when Lasso/Select pointer is pressed.
    /// Returns true if an object was hit and captured.
    /// </summary>
    public bool TryPointerPressed(Point pt)
    {
        if (_selected != null)
        {
            var r = _selected.Record;
            var gripRect = new Rect(r.X + r.Width - 16, r.Y + r.Height - 16, 28, 28);
            if (gripRect.Contains(pt))
            {
                _resizing = true;
                _lastPt = pt;
                return true;
            }
        }

        for (int i = _entries.Count - 1; i >= 0; i--)
        {
            var e = _entries[i];
            var rect = new Rect(e.Record.X, e.Record.Y, e.Record.Width, e.Record.Height);
            if (rect.Contains(pt))
            {
                Select(e);
                _dragging = true;
                _lastPt = pt;
                return true;
            }
        }

        ClearSelection();
        return false;
    }

    public bool TryPointerMoved(Point pt)
    {
        if (_selected == null || (!_dragging && !_resizing)) return false;
        double dx = pt.X - _lastPt.X;
        double dy = pt.Y - _lastPt.Y;
        _lastPt = pt;

        var rec = _selected.Record;
        if (_dragging)
        {
            rec.X = Math.Max(0, rec.X + dx);
            rec.Y = Math.Max(0, rec.Y + dy);
            Canvas.SetLeft(_selected.Root, rec.X);
            Canvas.SetTop(_selected.Root, rec.Y);
        }
        else if (_resizing)
        {
            double aspect = rec.Height / Math.Max(1, rec.Width);
            double newW = Math.Clamp(rec.Width + dx, 40, 1040);
            double newH = rec.Kind == "text" ? Math.Clamp(rec.Height + dy, 32, 400) : Math.Clamp(newW * aspect, 30, 1040);
            rec.Width = newW;
            rec.Height = newH;
            _selected.Root.Width = newW;
            _selected.Root.Height = newH;
        }
        return true;
    }

    public bool TrySelectInRect(Rect selectionRect)
    {
        if (selectionRect.IsEmpty || selectionRect.Width < 2 || selectionRect.Height < 2) return false;
        for (int i = _entries.Count - 1; i >= 0; i--)
        {
            var e = _entries[i];
            var r = new Rect(e.Record.X, e.Record.Y, e.Record.Width, e.Record.Height);
            bool intersects = !(r.X > selectionRect.Right || r.Right < selectionRect.X ||
                                r.Y > selectionRect.Bottom || r.Bottom < selectionRect.Y);
            if (intersects)
            {
                Select(e);
                return true;
            }
        }
        return false;
    }

    public bool TryPointerReleased()
    {
        if (!_dragging && !_resizing) return false;
        _dragging = false;
        _resizing = false;
        if (_selected != null) _db.UpsertObject(_selected.Record);
        return true;
    }

    public bool DeleteSelected()
    {
        if (_selected == null) return false;
        var entry = _selected;
        Select(null);
        _entries.Remove(entry);
        _layer.Children.Remove(entry.Root);
        _db.DeleteObject(entry.Record.Id);
        return true;
    }
}
