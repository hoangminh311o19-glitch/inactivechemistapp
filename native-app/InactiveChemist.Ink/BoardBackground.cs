using Microsoft.Graphics.Canvas;
using Windows.Foundation;
using Windows.UI;
using Colors = Microsoft.UI.Colors;

namespace InactiveChemist.Ink;

public enum GridKind { None, Ruled, Squares, Hex }

/// <summary>
/// Draws the board background (solid colour + ruled / squared / hexagon lattice)
/// for one invalidated region of the Win2D CanvasVirtualControl.
/// Only the visible tiles are ever drawn, so very tall boards stay cheap.
/// </summary>
internal static class BoardBackground
{
    public const float RuleSpacing = 32f;   // kẻ ngang
    public const float SquareSpacing = 24f; // ô li
    public const float HexSide = 28f;       // lục giác (cạnh)

    public static void Draw(CanvasDrawingSession ds, Rect region, bool dark, GridKind grid)
    {
        ds.Clear(dark ? Color.FromArgb(255, 0x23, 0x2B, 0x27) : Colors.White);
        if (grid == GridKind.None) return;

        var line = dark ? Color.FromArgb(70, 0xF5, 0xF3, 0xEE) : Color.FromArgb(255, 0xD3, 0xDA, 0xE3);
        var strong = dark ? Color.FromArgb(110, 0xF5, 0xF3, 0xEE) : Color.FromArgb(255, 0xB4, 0xC0, 0xCE);
        float x0 = (float)region.Left, x1 = (float)region.Right, y0 = (float)region.Top, y1 = (float)region.Bottom;

        switch (grid)
        {
            case GridKind.Ruled:
                for (float y = MathF.Ceiling(y0 / RuleSpacing) * RuleSpacing; y <= y1; y += RuleSpacing)
                    ds.DrawLine(x0, y, x1, y, line, 1f);
                break;

            case GridKind.Squares:
                {
                    int i0 = (int)MathF.Floor(x0 / SquareSpacing), i1 = (int)MathF.Ceiling(x1 / SquareSpacing);
                    int j0 = (int)MathF.Floor(y0 / SquareSpacing), j1 = (int)MathF.Ceiling(y1 / SquareSpacing);
                    for (int i = i0; i <= i1; i++)
                        ds.DrawLine(i * SquareSpacing, y0, i * SquareSpacing, y1, i % 4 == 0 ? strong : line, i % 4 == 0 ? 1.2f : 0.7f);
                    for (int j = j0; j <= j1; j++)
                        ds.DrawLine(x0, j * SquareSpacing, x1, j * SquareSpacing, j % 4 == 0 ? strong : line, j % 4 == 0 ? 1.2f : 0.7f);
                    break;
                }

            case GridKind.Hex:
                DrawHex(ds, x0, y0, x1, y1, line);
                break;
        }
    }

    /// <summary>Pointy-top hexagon lattice — horizontal zig-zag chains for skeletal formulas.</summary>
    private static void DrawHex(CanvasDrawingSession ds, float x0, float y0, float x1, float y1, Color c)
    {
        float s = HexSide, w = MathF.Sqrt(3f) * s, rowH = 1.5f * s;
        int r0 = (int)MathF.Floor((y0 - s) / rowH) - 1, r1 = (int)MathF.Ceiling((y1 + s) / rowH) + 1;
        int c0 = (int)MathF.Floor((x0 - w) / w) - 1, c1 = (int)MathF.Ceiling((x1 + w) / w) + 1;
        Span<System.Numerics.Vector2> p = stackalloc System.Numerics.Vector2[6];
        for (int r = r0; r <= r1; r++)
        {
            float cy = r * rowH, off = (r & 1) == 0 ? 0f : w / 2f;
            for (int col = c0; col <= c1; col++)
            {
                float cx = col * w + off;
                for (int k = 0; k < 6; k++)
                {
                    double a = Math.PI / 180.0 * (60 * k - 90);
                    p[k] = new((float)(cx + s * Math.Cos(a)), (float)(cy + s * Math.Sin(a)));
                }
                // Draw only 3 edges per hexagon — neighbours draw the rest, halving the line count.
                ds.DrawLine(p[0], p[1], c, 0.8f);
                ds.DrawLine(p[1], p[2], c, 0.8f);
                ds.DrawLine(p[2], p[3], c, 0.8f);
            }
        }
    }
}
