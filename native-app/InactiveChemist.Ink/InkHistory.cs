using Microsoft.UI.Xaml.Controls;
using Windows.Foundation;
using WInk = Windows.UI.Input.Inking;

namespace InactiveChemist.Ink;

/// <summary>
/// Unlimited undo/redo for DirectInk strokes: pen strokes, eraser strokes,
/// clear all, lasso delete, paste, and lasso move.
/// </summary>
internal sealed class InkHistory
{
    private enum OpKind { Added, Removed, Moved }
    private sealed record Op(OpKind Kind, List<WInk.InkStroke> Strokes, double Dx = 0, double Dy = 0);

    private readonly Stack<Op> _undo = new();
    private readonly Stack<Op> _redo = new();

    public bool CanUndo => _undo.Count > 0;
    public bool CanRedo => _redo.Count > 0;

    public void Reset() { _undo.Clear(); _redo.Clear(); }

    public void RecordAdded(IEnumerable<WInk.InkStroke> strokes) => Push(new Op(OpKind.Added, strokes.ToList()));
    public void RecordRemoved(IEnumerable<WInk.InkStroke> strokes) => Push(new Op(OpKind.Removed, strokes.ToList()));
    public void RecordMoved(IEnumerable<WInk.InkStroke> strokes, double dx, double dy)
    {
        if (Math.Abs(dx) < 0.1 && Math.Abs(dy) < 0.1) return;
        Push(new Op(OpKind.Moved, strokes.ToList(), dx, dy));
    }

    private void Push(Op op)
    {
        if (op.Strokes.Count == 0) return;
        _undo.Push(op);
        _redo.Clear();
    }

    public bool Undo(InkStrokeContainer c)
    {
        if (!_undo.TryPop(out var op)) return false;
        switch (op.Kind)
        {
            case OpKind.Added:
                _redo.Push(op with { Strokes = Remove(c, op.Strokes) });
                break;
            case OpKind.Removed:
                _redo.Push(op with { Strokes = Add(c, op.Strokes) });
                break;
            case OpKind.Moved:
                Move(c, op.Strokes, -op.Dx, -op.Dy);
                _redo.Push(op);
                break;
        }
        return true;
    }

    public bool Redo(InkStrokeContainer c)
    {
        if (!_redo.TryPop(out var op)) return false;
        switch (op.Kind)
        {
            case OpKind.Added:
                _undo.Push(op with { Strokes = Add(c, op.Strokes) });
                break;
            case OpKind.Removed:
                _undo.Push(op with { Strokes = Remove(c, op.Strokes) });
                break;
            case OpKind.Moved:
                Move(c, op.Strokes, op.Dx, op.Dy);
                _undo.Push(op);
                break;
        }
        return true;
    }

    private static List<WInk.InkStroke> Add(InkStrokeContainer c, List<WInk.InkStroke> detached)
    {
        var live = detached.Select(s => s.Clone()).ToList();
        c.AddStrokes(live);
        return live;
    }

    private static List<WInk.InkStroke> Remove(InkStrokeContainer c, List<WInk.InkStroke> live)
    {
        foreach (var s in c.GetStrokes()) s.Selected = false;
        foreach (var s in live) s.Selected = true;
        c.DeleteSelected();
        return live;
    }

    private static void Move(InkStrokeContainer c, List<WInk.InkStroke> live, double dx, double dy)
    {
        foreach (var s in c.GetStrokes()) s.Selected = false;
        foreach (var s in live) s.Selected = true;
        c.MoveSelected(new Point(dx, dy));
        foreach (var s in live) s.Selected = false;
    }
}
