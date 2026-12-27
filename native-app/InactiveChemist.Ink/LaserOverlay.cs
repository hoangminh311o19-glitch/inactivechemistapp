using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Shapes;
using Windows.Foundation;
using Windows.UI;

namespace InactiveChemist.Ink;

/// <summary>
/// Ephemeral glowing red laser pointer + fading comet trail for Teach Mode (key K).
/// Renders on a transparent Canvas above InkCanvas without touching InkStrokeContainer.
/// </summary>
internal sealed class LaserOverlay
{
    private readonly record struct Sample(Point Pt, long TickMs);

    private readonly Canvas _canvas;
    private readonly List<Sample> _samples = new();
    private readonly List<Line> _pool = new();
    private readonly Ellipse _outerDot;
    private readonly Ellipse _coreDot;
    private bool _active;
    private bool _subscribed;

    private const long TrailLifetimeMs = 550;

    public LaserOverlay(Canvas canvas)
    {
        _canvas = canvas;
        _outerDot = new Ellipse
        {
            Width = 18, Height = 18,
            Fill = new SolidColorBrush(Color.FromArgb(110, 0xFF, 0x26, 0x26)),
            Visibility = Visibility.Collapsed,
            IsHitTestVisible = false,
        };
        _coreDot = new Ellipse
        {
            Width = 8, Height = 8,
            Fill = new SolidColorBrush(Color.FromArgb(255, 0xFF, 0xF0, 0xF0)),
            Stroke = new SolidColorBrush(Color.FromArgb(255, 0xFF, 0x1E, 0x1E)),
            StrokeThickness = 2,
            Visibility = Visibility.Collapsed,
            IsHitTestVisible = false,
        };
        _canvas.Children.Add(_outerDot);
        _canvas.Children.Add(_coreDot);
    }

    public void Begin(Point pt)
    {
        _active = true;
        _samples.Clear();
        Push(pt);
        EnsureLoop();
    }

    public void Move(Point pt)
    {
        if (!_active) return;
        Push(pt);
        EnsureLoop();
    }

    public void End()
    {
        _active = false;
        _outerDot.Visibility = Visibility.Collapsed;
        _coreDot.Visibility = Visibility.Collapsed;
    }

    public void Clear()
    {
        _active = false;
        _samples.Clear();
        _outerDot.Visibility = Visibility.Collapsed;
        _coreDot.Visibility = Visibility.Collapsed;
        foreach (var l in _pool) l.Visibility = Visibility.Collapsed;
        StopLoop();
    }

    private void Push(Point pt)
    {
        long now = Environment.TickCount64;
        if (_samples.Count > 0)
        {
            var last = _samples[^1].Pt;
            if (Math.Abs(pt.X - last.X) < 1.5 && Math.Abs(pt.Y - last.Y) < 1.5) return;
        }
        _samples.Add(new Sample(pt, now));

        Canvas.SetLeft(_outerDot, pt.X - 9);
        Canvas.SetTop(_outerDot, pt.Y - 9);
        Canvas.SetLeft(_coreDot, pt.X - 4);
        Canvas.SetTop(_coreDot, pt.Y - 4);
        _outerDot.Visibility = Visibility.Visible;
        _coreDot.Visibility = Visibility.Visible;
    }

    private void EnsureLoop()
    {
        if (_subscribed) return;
        _subscribed = true;
        CompositionTarget.Rendering += OnRender;
    }

    private void StopLoop()
    {
        if (!_subscribed) return;
        _subscribed = false;
        CompositionTarget.Rendering -= OnRender;
    }

    private void OnRender(object? sender, object e)
    {
        long now = Environment.TickCount64;
        while (_samples.Count > 0 && now - _samples[0].TickMs > TrailLifetimeMs)
            _samples.RemoveAt(0);

        int segCount = Math.Max(0, _samples.Count - 1);
        while (_pool.Count < segCount)
        {
            var line = new Line
            {
                StrokeStartLineCap = PenLineCap.Round,
                StrokeEndLineCap = PenLineCap.Round,
                IsHitTestVisible = false,
            };
            _pool.Add(line);
            _canvas.Children.Insert(0, line);
        }

        for (int i = 0; i < segCount; i++)
        {
            var a = _samples[i];
            var b = _samples[i + 1];
            double age = Math.Clamp((double)(now - b.TickMs) / TrailLifetimeMs, 0, 1);
            double alpha = 1.0 - age;
            var line = _pool[i];
            line.X1 = a.Pt.X; line.Y1 = a.Pt.Y;
            line.X2 = b.Pt.X; line.Y2 = b.Pt.Y;
            line.StrokeThickness = Math.Max(1.2, 6.0 * alpha);
            line.Stroke = new SolidColorBrush(Color.FromArgb((byte)(alpha * 220), 0xFF, 0x26, 0x26));
            line.Visibility = Visibility.Visible;
        }
        for (int i = segCount; i < _pool.Count; i++)
            _pool[i].Visibility = Visibility.Collapsed;

        if (!_active && _samples.Count == 0)
            StopLoop();
    }
}
