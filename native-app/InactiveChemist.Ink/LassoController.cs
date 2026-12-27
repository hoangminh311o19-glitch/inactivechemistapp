using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;
using Windows.Foundation;
using Windows.UI;
using WInk = Windows.UI.Input.Inking;

namespace InactiveChemist.Ink;

/// <summary>
/// Lasso selection & live drag-move for DirectInk strokes (key L).
/// Draws dashed selection polygon + bounding box on the overlay Canvas.
/// </summary>
internal sealed class LassoController
{
    private readonly Canvas _overlay;
    private readonly InkStrokeContainer _container;
    private readonly InkHistory _history;
    private readonly Action _onChanged;

    private readonly Polyline _lassoLine;
    private readonly Rectangle _rectMarquee;
    private readonly Rectangle _selectionBox;
    private readonly List<Point> _lassoPoints = new();

    private Rect _selectionRect = Rect.Empty;
    private Rect _lastDragBounds = Rect.Empty;
    private Point _rectStart;
    private Point _rectCurrent;
    private bool _drawingLasso;
    private bool _draggingSelection;
    private Point _lastDragPt;
    private double _totalDx, _totalDy;

    public bool UseRectangle { get; set; }
    public bool HasSelection => !_selectionRect.IsEmpty && _selectionRect.Width > 0 && _selectionRect.Height > 0;
    public Rect LastDragBounds => _lastDragBounds;

    public LassoController(Canvas overlay, InkStrokeContainer container, InkHistory history, Action onChanged)
    {
        _overlay = overlay;
        _container = container;
        _history = history;
        _onChanged = onChanged;

        _lassoLine = new Polyline
        {
            Stroke = new SolidColorBrush(Color.FromArgb(255, 0xC8, 0x92, 0x5A)),
            StrokeThickness = 1.6,
            StrokeDashArray = [4, 3],
            Fill = new SolidColorBrush(Color.FromArgb(28, 0xC8, 0x92, 0x5A)),
            Visibility = Visibility.Collapsed,
            IsHitTestVisible = false,
        };
        _rectMarquee = new Rectangle
        {
            Stroke = new SolidColorBrush(Color.FromArgb(255, 0xC8, 0x92, 0x5A)),
            StrokeThickness = 1.6,
            StrokeDashArray = [4, 3],
            Fill = new SolidColorBrush(Color.FromArgb(28, 0xC8, 0x92, 0x5A)),
            RadiusX = 3, RadiusY = 3,
            Visibility = Visibility.Collapsed,
            IsHitTestVisible = false,
        };
        _selectionBox = new Rectangle
        {
            Stroke = new SolidColorBrush(Color.FromArgb(255, 0xB8, 0x32, 0x27)),
            StrokeThickness = 1.6,
            StrokeDashArray = [5, 3],
            Fill = new SolidColorBrush(Color.FromArgb(22, 0xB8, 0x32, 0x27)),
            RadiusX = 6, RadiusY = 6,
            Visibility = Visibility.Collapsed,
            IsHitTestVisible = false,
        };
        _overlay.Children.Add(_lassoLine);
        _overlay.Children.Add(_rectMarquee);
        _overlay.Children.Add(_selectionBox);
    }

    public void ClearSelection()
    {
        foreach (var s in _container.GetStrokes()) s.Selected = false;
        _selectionRect = Rect.Empty;
        _lastDragBounds = Rect.Empty;
        _drawingLasso = false;
        _draggingSelection = false;
        _lassoLine.Visibility = Visibility.Collapsed;
        _rectMarquee.Visibility = Visibility.Collapsed;
        _selectionBox.Visibility = Visibility.Collapsed;
    }

    public void PointerPressed(Point pt)
    {
        if (HasSelection && Inflated(_selectionRect, 12).Contains(pt))
        {
            _draggingSelection = true;
            _lastDragPt = pt;
            _totalDx = 0;
            _totalDy = 0;
            return;
        }

        ClearSelection();
        _drawingLasso = true;
        if (UseRectangle)
        {
            _rectStart = pt;
            _rectCurrent = pt;
            Canvas.SetLeft(_rectMarquee, pt.X);
            Canvas.SetTop(_rectMarquee, pt.Y);
            _rectMarquee.Width = 0;
            _rectMarquee.Height = 0;
            _rectMarquee.Visibility = Visibility.Visible;
        }
        else
        {
            _lassoPoints.Clear();
            _lassoPoints.Add(pt);
            _lassoLine.Points = new PointCollection { pt };
            _lassoLine.Visibility = Visibility.Visible;
        }
    }

    public void PointerMoved(Point pt)
    {
        if (_draggingSelection)
        {
            double dx = pt.X - _lastDragPt.X;
            double dy = pt.Y - _lastDragPt.Y;
            if (Math.Abs(dx) < 0.2 && Math.Abs(dy) < 0.2) return;
            _lastDragPt = pt;
            _totalDx += dx;
            _totalDy += dy;
            _selectionRect = _container.MoveSelected(new Point(dx, dy));
            UpdateSelectionBox();
            return;
        }

        if (_drawingLasso)
        {
            if (UseRectangle)
            {
                _rectCurrent = pt;
                double x = Math.Min(_rectStart.X, _rectCurrent.X);
                double y = Math.Min(_rectStart.Y, _rectCurrent.Y);
                double w = Math.Abs(_rectCurrent.X - _rectStart.X);
                double h = Math.Abs(_rectCurrent.Y - _rectStart.Y);
                Canvas.SetLeft(_rectMarquee, x);
                Canvas.SetTop(_rectMarquee, y);
                _rectMarquee.Width = w;
                _rectMarquee.Height = h;
            }
            else
            {
                var prev = _lassoPoints[^1];
                if (Math.Abs(pt.X - prev.X) < 3 && Math.Abs(pt.Y - prev.Y) < 3) return;
                _lassoPoints.Add(pt);
                _lassoLine.Points.Add(pt);
            }
        }
    }

    public void PointerReleased()
    {
        if (_draggingSelection)
        {
            _draggingSelection = false;
            var selected = _container.GetStrokes().Where(s => s.Selected).ToList();
            if (selected.Count > 0 && (Math.Abs(_totalDx) >= 0.5 || Math.Abs(_totalDy) >= 0.5))
            {
                _history.RecordMoved(selected, _totalDx, _totalDy);
                _onChanged();
            }
            return;
        }

        if (_drawingLasso)
        {
            _drawingLasso = false;
            _lassoLine.Visibility = Visibility.Collapsed;
            _rectMarquee.Visibility = Visibility.Collapsed;

            if (UseRectangle)
            {
                double x = Math.Min(_rectStart.X, _rectCurrent.X);
                double y = Math.Min(_rectStart.Y, _rectCurrent.Y);
                double w = Math.Abs(_rectCurrent.X - _rectStart.X);
                double h = Math.Abs(_rectCurrent.Y - _rectStart.Y);
                if (w >= 4 || h >= 4)
                {
                    var dragRect = new Rect(x, y, Math.Max(1, w), Math.Max(1, h));
                    _lastDragBounds = dragRect;
                    _selectionRect = SelectStrokesInRect(dragRect);
                    UpdateSelectionBox();
                }
            }
            else
            {
                if (_lassoPoints.Count >= 3)
                {
                    double minX = _lassoPoints.Min(p => p.X);
                    double minY = _lassoPoints.Min(p => p.Y);
                    double maxX = _lassoPoints.Max(p => p.X);
                    double maxY = _lassoPoints.Max(p => p.Y);
                    _lastDragBounds = new Rect(minX, minY, Math.Max(1, maxX - minX), Math.Max(1, maxY - minY));
                    _selectionRect = _container.SelectWithPolyLine(_lassoPoints);
                    UpdateSelectionBox();
                }
                _lassoPoints.Clear();
            }
        }
    }

    private Rect SelectStrokesInRect(Rect rect)
    {
        double minX = double.PositiveInfinity, minY = double.PositiveInfinity;
        double maxX = double.NegativeInfinity, maxY = double.NegativeInfinity;
        bool any = false;

        foreach (var s in _container.GetStrokes())
        {
            var br = s.BoundingRect;
            if (br.X > rect.Right || br.Right < rect.X || br.Y > rect.Bottom || br.Bottom < rect.Y)
            {
                s.Selected = false;
                continue;
            }

            bool hit = false;
            foreach (var pt in s.GetInkPoints())
            {
                if (rect.Contains(pt.Position))
                {
                    hit = true;
                    break;
                }
            }

            s.Selected = hit;
            if (hit)
            {
                any = true;
                minX = Math.Min(minX, br.X);
                minY = Math.Min(minY, br.Y);
                maxX = Math.Max(maxX, br.Right);
                maxY = Math.Max(maxY, br.Bottom);
            }
        }

        return any ? new Rect(minX, minY, Math.Max(1, maxX - minX), Math.Max(1, maxY - minY)) : Rect.Empty;
    }

    public bool DeleteSelected()
    {
        var selected = _container.GetStrokes().Where(s => s.Selected).ToList();
        if (selected.Count == 0) return false;
        _history.RecordRemoved(selected);
        _container.DeleteSelected();
        ClearSelection();
        _onChanged();
        return true;
    }

    public bool CopySelected()
    {
        if (!HasSelection) return false;
        _container.CopySelectedToClipboard();
        return true;
    }

    public bool PasteAt(Point pos)
    {
        if (!_container.CanPasteFromClipboard()) return false;
        var before = new HashSet<uint>(_container.GetStrokes().Select(s => s.Id));
        _selectionRect = _container.PasteFromClipboard(pos);
        var added = _container.GetStrokes().Where(s => !before.Contains(s.Id)).ToList();
        if (added.Count > 0)
        {
            foreach (var s in _container.GetStrokes()) s.Selected = false;
            foreach (var s in added) s.Selected = true;
            _history.RecordAdded(added);
            UpdateSelectionBox();
            _onChanged();
            return true;
        }
        return false;
    }

    private void UpdateSelectionBox()
    {
        if (!HasSelection)
        {
            _selectionBox.Visibility = Visibility.Collapsed;
            return;
        }
        const double pad = 6;
        Canvas.SetLeft(_selectionBox, _selectionRect.X - pad);
        Canvas.SetTop(_selectionBox, _selectionRect.Y - pad);
        _selectionBox.Width = _selectionRect.Width + pad * 2;
        _selectionBox.Height = _selectionRect.Height + pad * 2;
        _selectionBox.Visibility = Visibility.Visible;
    }

    private static Rect Inflated(Rect r, double pad) =>
        new(r.X - pad, r.Y - pad, r.Width + pad * 2, r.Height + pad * 2);
}
