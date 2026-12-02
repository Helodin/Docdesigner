using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using Docdesign5.Models;

namespace Docdesign5.Services;

internal sealed class WordConversionService
{
    private const int CacheFormatVersion = 2; // v2 exports Word heading bookmarks and hyperlink annotations.
    private readonly ProjectService project;
    private readonly SemaphoreSlim gate = new(1, 1);
    internal WordConversionService(ProjectService project) => this.project = project;

    internal async Task<JsonObject> ConvertAsync(string relativePath, bool force = false)
    {
        await gate.WaitAsync();
        try
        {
            var source = project.ResolveProjectPath(relativePath);
            var info = new FileInfo(source);
            string pathHash = Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(relativePath.ToLowerInvariant()))).ToLowerInvariant()[..16];
            string cacheDir = Path.Combine(project.ProjectRoot, ".Docdesign", "cache", "word", pathHash);
            Directory.CreateDirectory(cacheDir);
            string cachePdf = Path.Combine(cacheDir, Path.GetFileNameWithoutExtension(source) + ".pdf");
            string indexPath = Path.Combine(cacheDir, "index.json");
            JsonObject? index = null;
            try { if (File.Exists(indexPath)) index = JsonNode.Parse(File.ReadAllText(indexPath))?.AsObject(); } catch { }
            long ticks = info.LastWriteTimeUtc.Ticks;
            string? recordedSha = index?["sha256"]?.GetValue<string>();
            bool metadataHit = string.Equals(index?["relativePath"]?.GetValue<string>(), relativePath, StringComparison.OrdinalIgnoreCase)
                && index?["version"]?.GetValue<int>() == CacheFormatVersion
                && index?["length"]?.GetValue<long>() == info.Length
                && index?["lastWriteTimeUtcTicks"]?.GetValue<long>() == ticks
                && !string.IsNullOrWhiteSpace(recordedSha)
                && File.Exists(cachePdf) && new FileInfo(cachePdf).Length > 8;
            if (!force && metadataHit)
                return Result(cachePdf, true, "Cache verwendet", recordedSha!);

            string sha = await HashFileAsync(source);
            bool hashHit = !force && index?["version"]?.GetValue<int>() == CacheFormatVersion && index?["sha256"]?.GetValue<string>() == sha && File.Exists(cachePdf) && new FileInfo(cachePdf).Length > 8;
            if (hashHit)
            {
                SaveIndex(indexPath, relativePath, info, sha, cachePdf);
                return Result(cachePdf, true, "Cache verwendet", sha);
            }

            string workDir = Path.Combine(project.ProjectRoot, ".Docdesign", "temp", "word", Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(workDir);
            string staged = Path.Combine(workDir, Path.GetFileName(source));
            string output = Path.Combine(workDir, "converted.pdf");
            File.Copy(source, staged, true);
            try
            {
                await RunStaAsync(() => ConvertWithWord(staged, output));
                if (!File.Exists(output) || new FileInfo(output).Length <= 8) throw new InvalidOperationException("Microsoft Word hat keine gültige PDF erzeugt.");
                AtomicInstall(output, cachePdf);
                SaveIndex(indexPath, relativePath, info, sha, cachePdf);
                return Result(cachePdf, false, "Word-Konvertierung abgeschlossen", sha);
            }
            finally { try { Directory.Delete(workDir, true); } catch { } }
        }
        finally { gate.Release(); }
    }

    private JsonObject Result(string pdf, bool cached, string status, string sha) => new()
    {
        ["pdfPath"] = project.RelativePath(pdf), ["cached"] = cached, ["status"] = status, ["sourceSha256"] = sha
    };

    private static async Task<string> HashFileAsync(string path)
    {
        await using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, 1024 * 1024, FileOptions.Asynchronous | FileOptions.SequentialScan);
        var hash = await SHA256.HashDataAsync(stream);
        return Convert.ToHexString(hash).ToLowerInvariant();
    }

    private static void ConvertWithWord(string input, string output)
    {
        Type? type = Type.GetTypeFromProgID("Word.Application");
        if (type is null) throw new InvalidOperationException("Microsoft Word Desktop ist nicht installiert.");
        dynamic? word = null; dynamic? document = null;
        try
        {
            word = Activator.CreateInstance(type) ?? throw new InvalidOperationException("Microsoft Word konnte nicht gestartet werden.");
            word.Visible = false; word.DisplayAlerts = 0; word.ScreenUpdating = false;
            try { word.AutomationSecurity = 3; } catch { }
            try { word.Options.SaveNormalPrompt = false; word.Options.ConfirmConversions = false; } catch { }
            document = word.Documents.Open(Path.GetFullPath(input), false, true, false);
            // Do not use Word's two-argument default here: it exports without a PDF
            // outline. Heading bookmarks and Word's hyperlink annotations must be
            // present in the intermediate PDF so the report compiler can remap them.
            // WdExportCreateBookmarks.wdExportCreateHeadingBookmarks = 1.
            document.ExportAsFixedFormat(
                Path.GetFullPath(output), 17, false, 0, 0, 1, 1, 0,
                true, true, 1, true, true, false);
        }
        finally
        {
            if (document is not null) { try { document.Close(false); } catch { } try { Marshal.FinalReleaseComObject(document); } catch { } }
            if (word is not null) { try { word.Quit(false); } catch { } try { Marshal.FinalReleaseComObject(word); } catch { } }
            GC.Collect(); GC.WaitForPendingFinalizers();
        }
    }

    private static Task RunStaAsync(Action action)
    {
        var tcs = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var thread = new Thread(() => { try { action(); tcs.SetResult(true); } catch (Exception ex) { tcs.SetException(ex); } });
        thread.IsBackground = true; thread.SetApartmentState(ApartmentState.STA); thread.Start();
        return tcs.Task;
    }

    private static void AtomicInstall(string source, string target)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(target)!);
        string temp = target + ".tmp-" + Guid.NewGuid().ToString("N");
        File.Copy(source, temp, true);
        try
        {
            if (File.Exists(target))
            {
                string backup = target + ".bak-" + Guid.NewGuid().ToString("N");
                try { File.Replace(temp, target, backup, true); }
                finally { try { File.Delete(backup); } catch { } }
            }
            else File.Move(temp, target);
        }
        finally { try { File.Delete(temp); } catch { } }
    }

    private static void SaveIndex(string path, string relative, FileInfo info, string sha, string cache)
    {
        var data = new JsonObject { ["version"] = CacheFormatVersion, ["relativePath"] = relative, ["length"] = info.Length, ["lastWriteTimeUtcTicks"] = info.LastWriteTimeUtc.Ticks, ["sha256"] = sha, ["cacheFile"] = cache, ["convertedUtc"] = DateTime.UtcNow.ToString("O") };
        string temp = path + ".tmp-" + Guid.NewGuid().ToString("N");
        File.WriteAllText(temp, data.ToJsonString(new JsonSerializerOptions { WriteIndented = true }));
        File.Move(temp, path, true);
    }
}
