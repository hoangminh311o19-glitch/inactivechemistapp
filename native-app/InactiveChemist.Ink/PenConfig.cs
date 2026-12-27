using Windows.UI;

namespace InactiveChemist.Ink;

/// <summary>OneNote-style pen or highlighter preset persisted in SQLite settings.</summary>
public sealed class PenPreset
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string Name { get; set; } = "Bút mới";
    public string ColorHex { get; set; } = "#000000";
    public double Width { get; set; } = 1.25;
    public bool IsHighlighter { get; set; }
    /// <summary>If true, switches between black on white board and chalk white on dark board.</summary>
    public bool AutoContrast { get; set; }
    public bool IsBuiltIn { get; set; }

    public Color ResolveColor(bool darkBoard)
    {
        if (AutoContrast)
            return darkBoard ? Color.FromArgb(255, 0xF5, 0xF3, 0xEE) : Color.FromArgb(255, 0x11, 0x11, 0x11);
        return ParseHex(ColorHex);
    }

    public static Color ParseHex(string hex)
    {
        var s = hex.TrimStart('#');
        if (s.Length == 6 &&
            byte.TryParse(s[0..2], System.Globalization.NumberStyles.HexNumber, null, out byte r) &&
            byte.TryParse(s[2..4], System.Globalization.NumberStyles.HexNumber, null, out byte g) &&
            byte.TryParse(s[4..6], System.Globalization.NumberStyles.HexNumber, null, out byte b))
        {
            return Color.FromArgb(255, r, g, b);
        }
        return Color.FromArgb(255, 0x11, 0x11, 0x11);
    }

    public static string ToHex(Color c) => $"#{c.R:X2}{c.G:X2}{c.B:X2}";

    public static List<PenPreset> CreateDefaults() =>
    [
        new() { Id = "main",   Name = "Mực chính",      ColorHex = "#111111", Width = 1.0,  IsHighlighter = false, AutoContrast = true,  IsBuiltIn = true },
        new() { Id = "red",    Name = "Đỏ nơ",          ColorHex = "#B83227", Width = 1.0,  IsHighlighter = false, AutoContrast = false, IsBuiltIn = true },
        new() { Id = "blue",   Name = "Xanh dương",     ColorHex = "#1D4ED8", Width = 1.0,  IsHighlighter = false, AutoContrast = false, IsBuiltIn = true },
        new() { Id = "green",  Name = "Xanh lá",        ColorHex = "#15803D", Width = 1.0,  IsHighlighter = false, AutoContrast = false, IsBuiltIn = true },
        new() { Id = "hl-yel", Name = "Dạ quang vàng",  ColorHex = "#FFE600", Width = 3.0,  IsHighlighter = true,  AutoContrast = false, IsBuiltIn = true },
        new() { Id = "hl-pnk", Name = "Dạ quang hồng",  ColorHex = "#FF5CC8", Width = 3.0,  IsHighlighter = true,  AutoContrast = false, IsBuiltIn = true },
    ];

    /// <summary>Full color palette for Pen & Highlighter customization.</summary>
    public static readonly string[] SwatchPalette =
    [
        "#111111", "#FFFFFF", "#64748B", "#B83227", "#EF4444", "#F97316",
        "#F59E0B", "#FFE600", "#84CC16", "#15803D", "#06B6D4", "#0284C7",
        "#1D4ED8", "#4F46E5", "#9333EA", "#EC4899", "#FF5CC8", "#8B5A2B",
    ];
}
