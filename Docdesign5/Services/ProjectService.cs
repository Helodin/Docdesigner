using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Docdesign5.Models;

namespace Docdesign5.Services;

internal sealed class ProjectService
{
    private static readonly HashSet<string> Supported = new(StringComparer.OrdinalIgnoreCase)
        { ".pdf", ".doc", ".docx", ".docm", ".png", ".jpg", ".jpeg", ".bmp", ".tif", ".tiff" };
    private static readonly HashSet<string> Excluded = new(StringComparer.OrdinalIgnoreCase)
        { "Ausgabe", ".Docdesign", "Revisionen", "ui", "resources", "locales", "node_modules", "dist", "temp", ".temp" };

    private readonly string settingsRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Docdesign5");
    private string SettingsPath => Path.Combine(settingsRoot, "settings.json");
    private string RecentProjectsPath => Path.Combine(settingsRoot, "recent-projects.json");
    internal string ProjectRoot { get; private set; }
    internal string ConfigPath => Path.Combine(ProjectRoot, "bericht.yaml");
    internal string? ProjectLibraryRoot => ReadSettings()["projectLibraryRoot"]?.GetValue<string>();

    internal ProjectService()
    {
        Directory.CreateDirectory(settingsRoot);
        ProjectRoot = LoadLastProject() ?? Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
        if (!Directory.Exists(ProjectRoot)) ProjectRoot = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
    }

    internal void SetProject(string path)
    {
        var full = Path.GetFullPath(path.Trim());
        if (!Directory.Exists(full)) Directory.CreateDirectory(full);
        ProjectRoot = full;
        var settings = ReadSettings(); settings["projectRoot"] = full; WriteSettings(settings);
        TouchProject(opened: true, edited: false);
    }

    internal JsonObject OpenRecentProject(string path)
    {
        var full = Path.GetFullPath(path.Trim());
        if (!Directory.Exists(full)) throw new DirectoryNotFoundException($"Der Projektpfad wurde nicht gefunden: {full}");
        ProjectRoot = full;
        var settings = ReadSettings(); settings["projectRoot"] = full; WriteSettings(settings);
        TouchProject(opened: true, edited: false);
        return Load();
    }

    internal JsonObject Load()
    {
        bool created = !File.Exists(ConfigPath);
        JsonObject config;
        try { config = created ? CreateDefault() : (JsonNode.Parse(File.ReadAllText(ConfigPath, Encoding.UTF8))?.AsObject() ?? CreateDefault()); }
        catch
        {
            if (!created) File.Copy(ConfigPath, ConfigPath + ".fehlerhaft-" + DateTime.Now.ToString("yyyyMMdd-HHmmss"), true);
            config = CreateDefault(); created = true;
        }
        EnsureShape(config);
        config["entries"] = MergeEntries(config["entries"] as JsonArray ?? new JsonArray());
        SaveInternal(config, touchEdited: false);
        TouchProject(opened: true, edited: created);
        return new JsonObject { ["config"] = config.DeepClone(), ["created"] = created, ["warnings"] = new JsonArray(), ["projectRoot"] = ProjectRoot };
    }

    internal JsonObject Save(JsonObject config)
        => SaveInternal(config, touchEdited: true);

    private JsonObject SaveInternal(JsonObject config, bool touchEdited)
    {
        EnsureShape(config);
        var temp = ConfigPath + ".tmp-" + Guid.NewGuid().ToString("N");
        File.WriteAllText(temp, config.ToJsonString(new JsonSerializerOptions { WriteIndented = true }), new UTF8Encoding(false));
        File.Move(temp, ConfigPath, true);
        if (touchEdited) TouchProject(opened: false, edited: true, config);
        return new JsonObject { ["config"] = config.DeepClone() };
    }

    internal JsonObject Rescan(JsonObject config)
    {
        config["entries"] = MergeEntries(config["entries"] as JsonArray ?? new JsonArray());
        SaveInternal(config, touchEdited: true);
        return new JsonObject { ["config"] = config.DeepClone(), ["warnings"] = new JsonArray() };
    }

    internal JsonObject ListRecentProjects()
    {
        var projects = LoadRecentProjects();
        foreach (var node in projects.OfType<JsonObject>()) RefreshRecentProject(node);
        SortAndTrimRecent(projects);
        SaveRecentProjects(projects);
        return RecentProjectsResult(projects);
    }

    internal JsonObject RemoveRecentProject(string path)
    {
        string normalized = NormalizePath(path);
        var projects = LoadRecentProjects();
        for (int i = projects.Count - 1; i >= 0; i--)
            if (projects[i] is JsonObject item && PathsEqual(item["path"]?.GetValue<string>(), normalized)) projects.RemoveAt(i);
        SaveRecentProjects(projects);
        return RecentProjectsResult(projects);
    }

    internal void SetProjectLibraryRoot(string path)
    {
        string full = Path.GetFullPath(path.Trim());
        if (!Directory.Exists(full)) throw new DirectoryNotFoundException($"Das Projekt-Stammverzeichnis wurde nicht gefunden: {full}");
        if (string.Equals(full.TrimEnd(Path.DirectorySeparatorChar), Path.GetPathRoot(full)?.TrimEnd(Path.DirectorySeparatorChar), StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Aus Sicherheitsgründen kann kein komplettes Laufwerk durchsucht werden. Bitte einen Projekt-Stammordner unterhalb des Laufwerks wählen.");
        var settings = ReadSettings(); settings["projectLibraryRoot"] = full; WriteSettings(settings);
    }

    internal JsonObject ScanProjectLibrary()
    {
        string root = ProjectLibraryRoot ?? "";
        if (string.IsNullOrWhiteSpace(root) || !Directory.Exists(root)) throw new DirectoryNotFoundException("Bitte zuerst ein vorhandenes Projekt-Stammverzeichnis auswählen.");
        var projects = LoadRecentProjects();
        var byPath = new Dictionary<string, JsonObject>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in projects.OfType<JsonObject>())
        {
            string? itemPath = item["path"]?.GetValue<string>();
            if (string.IsNullOrWhiteSpace(itemPath)) continue;
            try { byPath[NormalizePath(itemPath)] = item; } catch { }
        }
        int found = 0;
        var pending = new Stack<(string Path, int Depth)>(); pending.Push((root, 0));
        var visited = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        while (pending.Count > 0 && found < 500)
        {
            var (directory, depth) = pending.Pop();
            string normalized;
            try { normalized = NormalizePath(directory); } catch { continue; }
            if (!visited.Add(normalized)) continue;
            string configPath = Path.Combine(directory, "bericht.yaml");
            if (File.Exists(configPath))
            {
                found++;
                if (!byPath.TryGetValue(normalized, out var item))
                {
                    item = new JsonObject { ["path"] = normalized, ["discoveredUtc"] = DateTime.UtcNow.ToString("O") };
                    projects.Add(item); byPath[normalized] = item;
                }
                item["name"] = ProjectName(directory);
                item["lastEditedUtc"] ??= File.GetLastWriteTimeUtc(configPath).ToString("O");
            }
            if (depth >= 8) continue;
            try
            {
                foreach (var child in new DirectoryInfo(directory).EnumerateDirectories())
                {
                    if (Excluded.Contains(child.Name) || child.Name is "$RECYCLE.BIN" or "System Volume Information" || child.Attributes.HasFlag(FileAttributes.ReparsePoint)) continue;
                    pending.Push((child.FullName, depth + 1));
                }
            }
            catch { }
        }
        foreach (var item in projects.OfType<JsonObject>()) RefreshRecentProject(item);
        SortAndTrimRecent(projects); SaveRecentProjects(projects);
        var result = RecentProjectsResult(projects); result["found"] = found; result["limitReached"] = found >= 500; return result;
    }

    internal string ResolveProjectPath(string relative, bool mustExist = true)
    {
        if (string.IsNullOrWhiteSpace(relative)) throw new InvalidOperationException("Leerer Projektpfad.");
        var root = Path.GetFullPath(ProjectRoot).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        var full = Path.GetFullPath(Path.Combine(ProjectRoot, relative.Replace('/', Path.DirectorySeparatorChar)));
        if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Pfad liegt außerhalb des Projektordners.");
        if (mustExist && !File.Exists(full) && !Directory.Exists(full)) throw new FileNotFoundException("Datei fehlt", relative);
        return full;
    }

    internal string RelativePath(string fullPath) => Path.GetRelativePath(ProjectRoot, fullPath).Replace('\\', '/');

    private string? LoadLastProject()
    {
        try { return ReadSettings()["projectRoot"]?.GetValue<string>(); }
        catch { return null; }
    }

    private JsonObject ReadSettings()
    {
        try { return JsonNode.Parse(File.ReadAllText(SettingsPath, Encoding.UTF8))?.AsObject() ?? new JsonObject(); }
        catch { return new JsonObject(); }
    }

    private void WriteSettings(JsonObject settings)
    {
        string temp = SettingsPath + ".tmp-" + Guid.NewGuid().ToString("N");
        File.WriteAllText(temp, settings.ToJsonString(new JsonSerializerOptions { WriteIndented = true }), new UTF8Encoding(false));
        File.Move(temp, SettingsPath, true);
    }

    private JsonArray LoadRecentProjects()
    {
        try { return JsonNode.Parse(File.ReadAllText(RecentProjectsPath, Encoding.UTF8))?.AsArray() ?? new JsonArray(); }
        catch { return new JsonArray(); }
    }

    private void SaveRecentProjects(JsonArray projects)
    {
        string temp = RecentProjectsPath + ".tmp-" + Guid.NewGuid().ToString("N");
        File.WriteAllText(temp, projects.ToJsonString(new JsonSerializerOptions { WriteIndented = true }), new UTF8Encoding(false));
        File.Move(temp, RecentProjectsPath, true);
    }

    private void TouchProject(bool opened, bool edited, JsonObject? config = null)
    {
        var projects = LoadRecentProjects();
        string path = NormalizePath(ProjectRoot);
        var item = projects.OfType<JsonObject>().FirstOrDefault(candidate => PathsEqual(candidate["path"]?.GetValue<string>(), path));
        if (item is null) { item = new JsonObject { ["path"] = path }; projects.Add(item); }
        string now = DateTime.UtcNow.ToString("O");
        item["name"] = ProjectName(ProjectRoot, config);
        if (opened) item["lastOpenedUtc"] = now;
        if (edited) item["lastEditedUtc"] = now;
        item["lastActivityUtc"] = now;
        item["missing"] = false;
        SortAndTrimRecent(projects); SaveRecentProjects(projects);
    }

    private JsonObject RecentProjectsResult(JsonArray projects) => new()
    {
        ["projectRoot"] = ProjectRoot,
        ["projectLibraryRoot"] = ProjectLibraryRoot,
        ["projects"] = projects.DeepClone()
    };

    private static void SortAndTrimRecent(JsonArray projects)
    {
        var ordered = projects.OfType<JsonObject>()
            .OrderByDescending(item => ParseDate(item["lastActivityUtc"]?.GetValue<string>()) ?? ParseDate(item["lastEditedUtc"]?.GetValue<string>()) ?? ParseDate(item["lastOpenedUtc"]?.GetValue<string>()) ?? ParseDate(item["discoveredUtc"]?.GetValue<string>()) ?? DateTime.MinValue)
            .Take(40).Select(item => item.DeepClone()).ToArray();
        projects.Clear(); foreach (var item in ordered) projects.Add(item);
    }

    private static DateTime? ParseDate(string? value) => DateTime.TryParse(value, null, System.Globalization.DateTimeStyles.RoundtripKind, out var parsed) ? parsed : null;

    private static void RefreshRecentProject(JsonObject item)
    {
        string path = item["path"]?.GetValue<string>() ?? "";
        bool exists = Directory.Exists(path);
        item["missing"] = !exists;
        if (exists)
        {
            item["name"] = ProjectName(path);
            string config = Path.Combine(path, "bericht.yaml");
            if (File.Exists(config) && item["lastEditedUtc"] is null) item["lastEditedUtc"] = File.GetLastWriteTimeUtc(config).ToString("O");
        }
    }

    private static string ProjectName(string path, JsonObject? config = null)
    {
        try
        {
            config ??= JsonNode.Parse(File.ReadAllText(Path.Combine(path, "bericht.yaml"), Encoding.UTF8))?.AsObject();
            string? projectName = config?["project"]?["projectName"]?.GetValue<string>();
            if (!string.IsNullOrWhiteSpace(projectName)) return projectName.Trim();
            string? title = config?["project"]?["title"]?.GetValue<string>();
            if (!string.IsNullOrWhiteSpace(title)) return title.Trim();
        }
        catch { }
        return Path.GetFileName(path.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)) is { Length: > 0 } folder ? folder : path;
    }

    private static string NormalizePath(string path) => Path.GetFullPath(path.Trim()).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
    private static bool PathsEqual(string? left, string? right)
    {
        if (string.IsNullOrWhiteSpace(left) || string.IsNullOrWhiteSpace(right)) return false;
        try { return string.Equals(NormalizePath(left), NormalizePath(right), StringComparison.OrdinalIgnoreCase); }
        catch { return false; }
    }

    private JsonArray MergeEntries(JsonArray existing)
    {
        var scanned = Scan();
        var byKey = scanned.OfType<JsonObject>().ToDictionary(EntryKey, x => x, StringComparer.OrdinalIgnoreCase);
        var result = new JsonArray(); var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var oldNode in existing)
        {
            if (oldNode is not JsonObject old) continue;
            string type = old["type"]?.GetValue<string>() ?? "file";
            bool custom = type is "comment" || (type == "heading" && old["autoGenerated"]?.GetValue<bool>() != true);
            if (custom) { result.Add(old.DeepClone()); continue; }
            string key = EntryKey(old);
            if (byKey.TryGetValue(key, out var fresh))
            {
                var merged = fresh.DeepClone().AsObject();
                foreach (var property in old) merged[property.Key] = property.Value?.DeepClone();
                if (type == "file") merged["missing"] = false;
                result.Add(merged); used.Add(key);
            }
            else if (type == "file")
            {
                var keep = old.DeepClone().AsObject();
                string source = keep["sourcePath"]?.GetValue<string>() ?? "";
                bool managed = keep["clipboardAsset"]?.GetValue<bool>() == true || keep["managedProjectAsset"]?.GetValue<bool>() == true || source.StartsWith(".Docdesign/", StringComparison.OrdinalIgnoreCase);
                keep["missing"] = !(managed && File.Exists(Path.Combine(ProjectRoot, source.Replace('/', Path.DirectorySeparatorChar))));
                result.Add(keep);
            }
        }
        foreach (var fresh in scanned.OfType<JsonObject>()) if (!used.Contains(EntryKey(fresh))) result.Add(fresh.DeepClone());
        return result;
    }

    private JsonArray Scan()
    {
        var items = new JsonArray();
        void Walk(string directory, string relative, int level)
        {
            JsonObject? heading = null; int start = items.Count;
            if (!string.IsNullOrEmpty(relative))
            {
                heading = new JsonObject { ["id"] = StableId("heading", relative), ["type"] = "heading", ["sourcePath"] = relative.Replace('\\', '/'), ["title"] = CleanTitle(Path.GetFileName(directory)), ["level"] = Math.Clamp(level, 1, 10), ["include"] = true, ["toc"] = true, ["autoGenerated"] = true };
                items.Add(heading);
            }
            IEnumerable<FileSystemInfo> children;
            try { children = new DirectoryInfo(directory).EnumerateFileSystemInfos().OrderBy(x => x.Name).ToArray(); }
            catch { children = Array.Empty<FileSystemInfo>(); }
            foreach (var file in children.OfType<FileInfo>().Where(f => Supported.Contains(f.Extension)))
            {
                var rel = RelativePath(file.FullName);
                items.Add(new JsonObject
                {
                    ["id"] = StableId("file", rel.ToLowerInvariant()), ["type"] = "file", ["documentId"] = StableId("document", rel.ToLowerInvariant()),
                    ["sourcePath"] = rel, ["title"] = Path.GetFileNameWithoutExtension(file.Name), ["titleManual"] = false,
                    ["include"] = true, ["showTitle"] = true, ["toc"] = true, ["newPage"] = true, ["level"] = Math.Clamp(level + 1, 1, 10),
                    ["fileType"] = file.Extension.TrimStart('.').ToLowerInvariant(), ["missing"] = false, ["autoGenerated"] = true
                });
            }
            foreach (var dir in children.OfType<DirectoryInfo>().Where(d => !Excluded.Contains(d.Name))) Walk(dir.FullName, string.IsNullOrEmpty(relative) ? dir.Name : Path.Combine(relative, dir.Name), level + 1);
            if (heading is not null && items.Count == start + 1) items.RemoveAt(items.Count - 1);
        }
        Walk(ProjectRoot, "", 0); return items;
    }

    private static string EntryKey(JsonObject entry) => (entry["type"]?.GetValue<string>() ?? "file") + ":" + (entry["sourcePath"]?.GetValue<string>() ?? "").ToLowerInvariant();
    private static string CleanTitle(string name) => System.Text.RegularExpressions.Regex.Replace(Path.GetFileNameWithoutExtension(name), "[_-]+", " ").Trim();
    internal static string StableId(string type, string value)
    {
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(value));
        return $"{type}-{Convert.ToHexString(hash).ToLowerInvariant()[..12]}";
    }

    private JsonObject CreateDefault()
    {
        var projectName = Path.GetFileName(ProjectRoot.TrimEnd(Path.DirectorySeparatorChar));
        var config = JsonNode.Parse("""
        {"version":1,"project":{"title":"Statische Berechnung","projectName":"","projectNumber":"","constructionObject":"","owner":"","client":"","architect":"","structuralEngineer":"","author":"","reviewer":"","location":"","documentNumber":"","phase":"","date":"","additionalInfo":""},"projectFieldSettings":{"order":["title","projectName","projectNumber","constructionObject","owner","client","architect","structuralEngineer","author","reviewer","location","documentNumber","phase","date","additionalInfo"],"enabled":{}},"documentNaming":{"enabled":true,"applyToReport":true,"applyToRevision":true,"applyToSources":false,"syncRevision":true,"order":["projectNumber","phase","discipline","documentType","documentNumber","revision","description"],"components":{"projectNumber":{"enabled":true,"value":"XX00000","options":[],"useProjectValue":true},"phase":{"enabled":true,"value":"LP1","options":["LP1","LP2","LP3","LP4","LP5","LP6","LP7","LP8"]},"discipline":{"enabled":true,"value":"ADM","options":["GEN","ADM","ARC","STR","MEP"]},"documentType":{"enabled":true,"value":"COD","options":["COD","CAL","REP","PLN","LST","GEN"]},"documentNumber":{"enabled":true,"value":"001","options":["001","002","003"]},"revision":{"enabled":true,"value":"0","options":["0","A","B","C","D"]},"description":{"enabled":false,"value":"","options":[],"useCentralValue":true}}},"revision":{"active":"0","frozen":false,"description":"Erstausgabe","revisions":[],"events":[],"logicalCounter":0},"cover":{"mode":"automatic","sourcePath":"","originalName":"","projectImagePath":"","projectImageName":"","watermark":true,"imageOpacity":0.15,"imageScale":"fill","imagePosition":"center","imageGrayscale":false},"headerFooter":{"enabled":true,"position":"footer","showDocumentName":true,"showProject":true,"showDate":true},"layoutDefaults":{"paperSize":"A4","customWidthMm":210,"customHeightMm":297,"orientation":"portrait","itemsPerPage":1,"arrangement":"vertical","marginMm":12,"gapMm":6,"newPagePerObject":true,"frameEnabled":false,"frameThicknessMm":0.5,"frameColor":"#B10508"},"output":{"filename":"Statischer_Bericht.pdf","tableOfContents":true,"maxTocDepth":5,"bookmarks":true,"pageNumbers":true,"numberCoverPage":false,"openAfterBuild":true},"entries":[]}
        """)!.AsObject();
        var project = config["project"]!.AsObject();
        project["projectName"] = projectName;
        project["date"] = DateTime.Now.ToString("dd.MM.yyyy");
        return config;
    }

    private static void EnsureShape(JsonObject config)
    {
        config["entries"] ??= new JsonArray(); config["project"] ??= new JsonObject(); config["cover"] ??= new JsonObject { ["mode"] = "automatic" };
        config["layoutDefaults"] ??= new JsonObject { ["paperSize"] = "A4", ["orientation"] = "portrait", ["itemsPerPage"] = 1, ["marginMm"] = 12, ["gapMm"] = 6 };
        config["output"] ??= new JsonObject { ["filename"] = "Statischer_Bericht.pdf", ["tableOfContents"] = true, ["bookmarks"] = true, ["pageNumbers"] = true };
        config["revision"] ??= new JsonObject { ["active"] = "0", ["frozen"] = false, ["revisions"] = new JsonArray(), ["events"] = new JsonArray(), ["logicalCounter"] = 0 };
    }
}
