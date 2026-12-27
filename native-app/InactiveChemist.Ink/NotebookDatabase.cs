using Microsoft.Data.Sqlite;
using System.Text.Json;

namespace InactiveChemist.Ink;

public sealed class NotebookRecord
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public int SortOrder { get; set; }
    public long UpdatedAt { get; set; }
}

public sealed class PageRecord
{
    public string Id { get; set; } = "";
    public string NotebookId { get; set; } = "";
    public string Title { get; set; } = "";
    public string? PdfPath { get; set; }
    public string? PdfStripsJson { get; set; }
    public string Background { get; set; } = "white";
    public string Grid { get; set; } = "none";
    public double ExtraHeight { get; set; }
    public double ScrollX { get; set; }
    public double ScrollY { get; set; }
    public float Zoom { get; set; } = 1f;
    public int SortOrder { get; set; }
    public long UpdatedAt { get; set; }
}

public sealed class BoardObjectRecord
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..12];
    public string PageId { get; set; } = "";
    public string Kind { get; set; } = "image"; // "image" | "labware" | "text"
    public double X { get; set; }
    public double Y { get; set; }
    public double Width { get; set; }
    public double Height { get; set; }
    public string Payload { get; set; } = ""; // PNG base64 or plain text
    public string? MetaJson { get; set; }
    public int ZIndex { get; set; }
}

/// <summary>
/// Local-first SQLite database for Notebooks, Pages, Pen Gallery, and UI state.
/// Strokes are stored as compact binary ISF files under %LOCALAPPDATA%\InactiveChemistInk\ink\{pageId}.isf.
/// </summary>
internal sealed class NotebookDatabase
{
    public static readonly string DataDir =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "InactiveChemistInk");

    public static readonly string InkDir = Path.Combine(DataDir, "ink");
    private readonly string _connStr;

    public NotebookDatabase()
    {
        Directory.CreateDirectory(DataDir);
        Directory.CreateDirectory(InkDir);
        var dbPath = Path.Combine(DataDir, "notebooks.db");
        _connStr = $"Data Source={dbPath};Cache=Shared";
        InitSchema();
    }

    public static string InkPathFor(string pageId) => Path.Combine(InkDir, $"{pageId}.isf");

    private SqliteConnection Open()
    {
        var conn = new SqliteConnection(_connStr);
        conn.Open();
        return conn;
    }

    private void InitSchema()
    {
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS notebooks (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0,
                updated_at INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS pages (
                id TEXT PRIMARY KEY,
                notebook_id TEXT NOT NULL,
                title TEXT NOT NULL,
                pdf_path TEXT,
                background TEXT NOT NULL DEFAULT 'white',
                grid TEXT NOT NULL DEFAULT 'none',
                extra_height REAL NOT NULL DEFAULT 0,
                scroll_x REAL NOT NULL DEFAULT 0,
                scroll_y REAL NOT NULL DEFAULT 0,
                zoom REAL NOT NULL DEFAULT 1.0,
                sort_order INTEGER NOT NULL DEFAULT 0,
                updated_at INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY (notebook_id) REFERENCES notebooks(id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS page_objects (
                id TEXT PRIMARY KEY,
                page_id TEXT NOT NULL,
                kind TEXT NOT NULL DEFAULT 'image',
                x REAL NOT NULL DEFAULT 0,
                y REAL NOT NULL DEFAULT 0,
                width REAL NOT NULL DEFAULT 200,
                height REAL NOT NULL DEFAULT 100,
                payload TEXT NOT NULL,
                meta_json TEXT,
                z_index INTEGER NOT NULL DEFAULT 0
            );
            """;
        cmd.ExecuteNonQuery();
        try
        {
            using var alter = conn.CreateCommand();
            alter.CommandText = "ALTER TABLE pages ADD COLUMN pdf_strips_json TEXT";
            alter.ExecuteNonQuery();
        }
        catch { /* column already exists */ }
    }

    // ── Settings ──────────────────────────────────────────────────

    public string? GetSetting(string key)
    {
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT value FROM settings WHERE key = $k";
        cmd.Parameters.AddWithValue("$k", key);
        return cmd.ExecuteScalar() as string;
    }

    public void SetSetting(string key, string value)
    {
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            INSERT INTO settings (key, value) VALUES ($k, $v)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
            """;
        cmd.Parameters.AddWithValue("$k", key);
        cmd.Parameters.AddWithValue("$v", value);
        cmd.ExecuteNonQuery();
    }

    public List<PenPreset> LoadPens()
    {
        var json = GetSetting("pens");
        if (!string.IsNullOrWhiteSpace(json))
        {
            try
            {
                var list = JsonSerializer.Deserialize<List<PenPreset>>(json);
                if (list is { Count: > 0 }) return list;
            }
            catch { }
        }
        return PenPreset.CreateDefaults();
    }

    public void SavePens(List<PenPreset> pens) =>
        SetSetting("pens", JsonSerializer.Serialize(pens));

    // ── Notebooks ─────────────────────────────────────────────────

    public List<NotebookRecord> ListNotebooks()
    {
        var list = new List<NotebookRecord>();
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT id, name, sort_order, updated_at FROM notebooks ORDER BY sort_order ASC, updated_at ASC";
        using var r = cmd.ExecuteReader();
        while (r.Read())
        {
            list.Add(new NotebookRecord
            {
                Id = r.GetString(0),
                Name = r.GetString(1),
                SortOrder = r.GetInt32(2),
                UpdatedAt = r.GetInt64(3),
            });
        }
        return list;
    }

    public NotebookRecord CreateNotebook(string name)
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var nb = new NotebookRecord
        {
            Id = Guid.NewGuid().ToString("N")[..12],
            Name = name,
            SortOrder = ListNotebooks().Count,
            UpdatedAt = now,
        };
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "INSERT INTO notebooks (id, name, sort_order, updated_at) VALUES ($id, $n, $s, $u)";
        cmd.Parameters.AddWithValue("$id", nb.Id);
        cmd.Parameters.AddWithValue("$n", nb.Name);
        cmd.Parameters.AddWithValue("$s", nb.SortOrder);
        cmd.Parameters.AddWithValue("$u", nb.UpdatedAt);
        cmd.ExecuteNonQuery();
        return nb;
    }

    public void RenameNotebook(string id, string newName)
    {
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "UPDATE notebooks SET name = $n, updated_at = $u WHERE id = $id";
        cmd.Parameters.AddWithValue("$n", newName);
        cmd.Parameters.AddWithValue("$u", DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        cmd.Parameters.AddWithValue("$id", id);
        cmd.ExecuteNonQuery();
    }

    public void DeleteNotebook(string id)
    {
        foreach (var p in ListPages(id))
        {
            var f = InkPathFor(p.Id);
            if (File.Exists(f)) try { File.Delete(f); } catch { }
        }
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "DELETE FROM pages WHERE notebook_id = $id; DELETE FROM notebooks WHERE id = $id;";
        cmd.Parameters.AddWithValue("$id", id);
        cmd.ExecuteNonQuery();
    }

    // ── Pages ─────────────────────────────────────────────────────

    public List<PageRecord> ListPages(string notebookId)
    {
        var list = new List<PageRecord>();
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT id, notebook_id, title, pdf_path, background, grid, extra_height,
                   scroll_x, scroll_y, zoom, sort_order, updated_at, pdf_strips_json
            FROM pages WHERE notebook_id = $nb ORDER BY sort_order ASC, updated_at ASC
            """;
        cmd.Parameters.AddWithValue("$nb", notebookId);
        using var r = cmd.ExecuteReader();
        while (r.Read())
        {
            list.Add(new PageRecord
            {
                Id = r.GetString(0),
                NotebookId = r.GetString(1),
                Title = r.GetString(2),
                PdfPath = r.IsDBNull(3) ? null : r.GetString(3),
                Background = r.GetString(4),
                Grid = r.GetString(5),
                ExtraHeight = r.GetDouble(6),
                ScrollX = r.GetDouble(7),
                ScrollY = r.GetDouble(8),
                Zoom = (float)r.GetDouble(9),
                SortOrder = r.GetInt32(10),
                UpdatedAt = r.GetInt64(11),
                PdfStripsJson = r.IsDBNull(12) ? null : r.GetString(12),
            });
        }
        return list;
    }

    public PageRecord CreatePage(string notebookId, string title, string? pdfPath = null, string background = "white", string grid = "none")
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var page = new PageRecord
        {
            Id = Guid.NewGuid().ToString("N")[..12],
            NotebookId = notebookId,
            Title = title,
            PdfPath = pdfPath,
            Background = background,
            Grid = grid,
            Zoom = 1f,
            SortOrder = ListPages(notebookId).Count,
            UpdatedAt = now,
        };
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            INSERT INTO pages (id, notebook_id, title, pdf_path, background, grid, extra_height, scroll_x, scroll_y, zoom, sort_order, updated_at)
            VALUES ($id, $nb, $t, $pdf, $bg, $g, $eh, $sx, $sy, $z, $so, $u)
            """;
        cmd.Parameters.AddWithValue("$id", page.Id);
        cmd.Parameters.AddWithValue("$nb", page.NotebookId);
        cmd.Parameters.AddWithValue("$t", page.Title);
        cmd.Parameters.AddWithValue("$pdf", (object?)page.PdfPath ?? DBNull.Value);
        cmd.Parameters.AddWithValue("$bg", page.Background);
        cmd.Parameters.AddWithValue("$g", page.Grid);
        cmd.Parameters.AddWithValue("$eh", page.ExtraHeight);
        cmd.Parameters.AddWithValue("$sx", page.ScrollX);
        cmd.Parameters.AddWithValue("$sy", page.ScrollY);
        cmd.Parameters.AddWithValue("$z", page.Zoom);
        cmd.Parameters.AddWithValue("$so", page.SortOrder);
        cmd.Parameters.AddWithValue("$u", page.UpdatedAt);
        cmd.ExecuteNonQuery();
        return page;
    }

    public void UpdatePage(PageRecord p)
    {
        p.UpdatedAt = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            UPDATE pages SET title = $t, pdf_path = $pdf, pdf_strips_json = $ps, background = $bg, grid = $g,
                             extra_height = $eh, scroll_x = $sx, scroll_y = $sy, zoom = $z, updated_at = $u
            WHERE id = $id
            """;
        cmd.Parameters.AddWithValue("$t", p.Title);
        cmd.Parameters.AddWithValue("$pdf", (object?)p.PdfPath ?? DBNull.Value);
        cmd.Parameters.AddWithValue("$ps", (object?)p.PdfStripsJson ?? DBNull.Value);
        cmd.Parameters.AddWithValue("$bg", p.Background);
        cmd.Parameters.AddWithValue("$g", p.Grid);
        cmd.Parameters.AddWithValue("$eh", p.ExtraHeight);
        cmd.Parameters.AddWithValue("$sx", p.ScrollX);
        cmd.Parameters.AddWithValue("$sy", p.ScrollY);
        cmd.Parameters.AddWithValue("$z", p.Zoom);
        cmd.Parameters.AddWithValue("$u", p.UpdatedAt);
        cmd.Parameters.AddWithValue("$id", p.Id);
        cmd.ExecuteNonQuery();
    }

    public void DeletePage(string id)
    {
        var f = InkPathFor(id);
        if (File.Exists(f)) try { File.Delete(f); } catch { }
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "DELETE FROM page_objects WHERE page_id = $id; DELETE FROM pages WHERE id = $id;";
        cmd.Parameters.AddWithValue("$id", id);
        cmd.ExecuteNonQuery();
    }

    // ── Board Objects (Formulas, Organic Structures, Labware, Text) ──

    public List<BoardObjectRecord> ListObjects(string pageId)
    {
        var list = new List<BoardObjectRecord>();
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT id, page_id, kind, x, y, width, height, payload, meta_json, z_index
            FROM page_objects WHERE page_id = $pid ORDER BY z_index ASC
            """;
        cmd.Parameters.AddWithValue("$pid", pageId);
        using var r = cmd.ExecuteReader();
        while (r.Read())
        {
            list.Add(new BoardObjectRecord
            {
                Id = r.GetString(0),
                PageId = r.GetString(1),
                Kind = r.GetString(2),
                X = r.GetDouble(3),
                Y = r.GetDouble(4),
                Width = r.GetDouble(5),
                Height = r.GetDouble(6),
                Payload = r.GetString(7),
                MetaJson = r.IsDBNull(8) ? null : r.GetString(8),
                ZIndex = r.GetInt32(9),
            });
        }
        return list;
    }

    public void UpsertObject(BoardObjectRecord o)
    {
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            INSERT INTO page_objects (id, page_id, kind, x, y, width, height, payload, meta_json, z_index)
            VALUES ($id, $pid, $k, $x, $y, $w, $h, $p, $m, $z)
            ON CONFLICT(id) DO UPDATE SET x = excluded.x, y = excluded.y, width = excluded.width,
                height = excluded.height, payload = excluded.payload, meta_json = excluded.meta_json, z_index = excluded.z_index
            """;
        cmd.Parameters.AddWithValue("$id", o.Id);
        cmd.Parameters.AddWithValue("$pid", o.PageId);
        cmd.Parameters.AddWithValue("$k", o.Kind);
        cmd.Parameters.AddWithValue("$x", o.X);
        cmd.Parameters.AddWithValue("$y", o.Y);
        cmd.Parameters.AddWithValue("$w", o.Width);
        cmd.Parameters.AddWithValue("$h", o.Height);
        cmd.Parameters.AddWithValue("$p", o.Payload);
        cmd.Parameters.AddWithValue("$m", (object?)o.MetaJson ?? DBNull.Value);
        cmd.Parameters.AddWithValue("$z", o.ZIndex);
        cmd.ExecuteNonQuery();
    }

    public void DeleteObject(string id)
    {
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = "DELETE FROM page_objects WHERE id = $id";
        cmd.Parameters.AddWithValue("$id", id);
        cmd.ExecuteNonQuery();
    }

    /// <summary>Ensures at least one notebook and one page exist (migrates Phase 1 session if present).</summary>
    public (NotebookRecord Notebook, PageRecord Page) EnsureInitialData()
    {
        var notebooks = ListNotebooks();
        NotebookRecord nb;
        if (notebooks.Count == 0)
        {
            nb = CreateNotebook("Sổ tay Hóa học");
            // Migrate Phase 1 session if it exists
            var legacy = SessionStore.Load();
            var title = legacy.PdfPath != null ? Path.GetFileNameWithoutExtension(legacy.PdfPath) : "Trang 1";
            var pg = CreatePage(nb.Id, title, legacy.PdfPath, legacy.Background, legacy.Grid);
            pg.ExtraHeight = legacy.ExtraHeight;
            pg.ScrollX = legacy.HorizontalOffset;
            pg.ScrollY = legacy.VerticalOffset;
            pg.Zoom = legacy.Zoom > 0 ? legacy.Zoom : 1f;
            UpdatePage(pg);

            var legacyInk = SessionStore.InkFileFor(legacy.PdfPath);
            if (File.Exists(legacyInk))
            {
                try { File.Copy(legacyInk, InkPathFor(pg.Id), overwrite: true); } catch { }
            }
            SetSetting("active_notebook_id", nb.Id);
            SetSetting("active_page_id", pg.Id);
            return (nb, pg);
        }

        var activeNbId = GetSetting("active_notebook_id");
        nb = notebooks.FirstOrDefault(x => x.Id == activeNbId) ?? notebooks[0];
        var pages = ListPages(nb.Id);
        if (pages.Count == 0)
        {
            var pg = CreatePage(nb.Id, "Trang 1");
            return (nb, pg);
        }
        var activePageId = GetSetting("active_page_id");
        var page = pages.FirstOrDefault(x => x.Id == activePageId) ?? pages[0];
        return (nb, page);
    }
}
