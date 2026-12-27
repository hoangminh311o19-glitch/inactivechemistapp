using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace InactiveChemist.Ink;

/// <summary>Last-session state, restored on next launch.</summary>
internal sealed class SessionState
{
    public string? PdfPath { get; set; }
    public string Background { get; set; } = "white";
    public string Grid { get; set; } = "none";
    public double ExtraHeight { get; set; }
    public double VerticalOffset { get; set; }
    public double HorizontalOffset { get; set; }
    public float Zoom { get; set; } = 1f;
    public int PenIndex { get; set; }
    public double PenWidth { get; set; } = 1.25;
    public bool MouseInk { get; set; } = true;
}

/// <summary>Stores session JSON and one ISF ink file per document under %LOCALAPPDATA%.</summary>
internal static class SessionStore
{
    public static readonly string Folder =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "InactiveChemistInk");

    private static string SessionFile => Path.Combine(Folder, "session.json");

    public static SessionState Load()
    {
        try
        {
            if (File.Exists(SessionFile))
                return JsonSerializer.Deserialize<SessionState>(File.ReadAllText(SessionFile)) ?? new();
        }
        catch { /* corrupt session → start fresh */ }
        return new();
    }

    public static void Save(SessionState s)
    {
        Directory.CreateDirectory(Folder);
        File.WriteAllText(SessionFile, JsonSerializer.Serialize(s));
    }

    /// <summary>Ink file path for a document ("blank" board or a PDF path).</summary>
    public static string InkFileFor(string? pdfPath)
    {
        Directory.CreateDirectory(Folder);
        if (string.IsNullOrEmpty(pdfPath)) return Path.Combine(Folder, "blank.isf");
        var hash = Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(pdfPath.ToLowerInvariant())))[..16];
        return Path.Combine(Folder, $"pdf-{hash}.isf");
    }
}
