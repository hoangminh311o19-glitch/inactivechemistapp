using Microsoft.UI.Xaml;

namespace InactiveChemist.Ink;

public partial class App : Application
{
    private Window? _window;

    public App()
    {
        InitializeComponent();
        UnhandledException += (_, e) =>
        {
            try
            {
                var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "InactiveChemist");
                Directory.CreateDirectory(dir);
                File.AppendAllText(
                    Path.Combine(dir, "native-crash.log"),
                    $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] {e.Message}\n{e.Exception}\n\n");
            }
            catch { }
        };
    }

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        // Clean up any leftover _old_* folders moved aside during an in-place upgrade
        _ = Task.Run(() =>
        {
            try
            {
                var baseDir = AppContext.BaseDirectory;
                foreach (var dir in Directory.GetDirectories(baseDir, "_old_*"))
                {
                    try { Directory.Delete(dir, recursive: true); } catch { }
                }
            }
            catch { }
        });

        _window = new MainWindow();
        _window.Activate();
    }
}
