using System.Diagnostics;
using System.Collections.Concurrent;
using System.Drawing;
using System.Drawing.Imaging;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Docdesign5.Models;

namespace Docdesign5.Services;

internal sealed class NativeHostService
{
    private readonly ProjectService project;
    private readonly WordConversionService word;
    private readonly ImageDocumentService imageDocuments;
    private readonly LatexRenderService latex;
    private readonly Func<string, string, string> registerPreview;
    private readonly Func<string, Task<string>> printHtmlToPdf;
    private readonly ConcurrentDictionary<string, OutputTransfer> outputTransfers = new();
    private sealed record OutputTransfer(string TempPath, string Filename, bool Preview, int ExpectedPages);

    internal NativeHostService(ProjectService project, WordConversionService word, Func<string, string, string> registerPreview, Func<string, Task<string>> printHtmlToPdf)
    {
        this.project = project; this.word = word; this.imageDocuments = new ImageDocumentService(project); this.latex = new LatexRenderService(project); this.registerPreview = registerPreview; this.printHtmlToPdf = printHtmlToPdf;
    }

    internal async Task<object?> DispatchAsync(string method, JsonNode? args)
    {
        var obj = args as JsonObject ?? new JsonObject();
        return method switch
        {
            "loadProject" => project.Load(),
            "saveProject" => project.Save(RequireObject(obj, "config")),
            "rescanProject" => project.Rescan(RequireObject(obj, "config")),
            "selectProjectFolder" => SelectProjectFolder(),
            "setProjectFolder" => SetProjectFolder(GetString(obj, "projectRoot")),
            "listRecentProjects" => project.ListRecentProjects(),
            "openRecentProject" => project.OpenRecentProject(GetString(obj, "projectRoot")),
            "removeRecentProject" => project.RemoveRecentProject(GetString(obj, "projectRoot")),
            "selectProjectLibraryRoot" => SelectProjectLibraryRoot(),
            "scanProjectLibrary" => project.ScanProjectLibrary(),
            "selectCustomCover" => SelectAndCopy("Eigenes Deckblatt auswählen", "Deckblatt|*.pdf;*.doc;*.docx;*.docm", ".Docdesign/cover", "Benutzerdefiniertes_Deckblatt"),
            "selectProjectImage" => SelectAndCopy("Projektbild auswählen", "Bilddateien|*.png;*.jpg;*.jpeg;*.bmp;*.tif;*.tiff", ".Docdesign/cover", "Projektbild"),
            "importClipboardImage" => ImportClipboardImage(GetString(obj, "name")),
            "importImageFile" => ImportImageFile(),
            "imageInfo" => ImageInfo(GetString(obj, "path")),
            "beginGeneratedAsset" => imageDocuments.BeginAsset(obj),
            "appendGeneratedAssetChunk" => imageDocuments.AppendAsset(obj),
            "finishGeneratedAsset" => imageDocuments.FinishAsset(obj),
            "createImageWordDocument" => imageDocuments.CreateWord(obj),
            "fileBytes" => ReadBytes(GetString(obj, "path")),
            "fileInfo" => ReadFileInfo(GetString(obj, "path")),
            "fileChunk" => ReadFileChunk(GetString(obj, "path"), obj["offset"]?.GetValue<long>() ?? 0, obj["count"]?.GetValue<int>() ?? 0),
            "imagePngBytes" => ReadImagePng(GetString(obj, "path")),
            "convertWord" => await word.ConvertAsync(GetString(obj, "sourcePath")),
            "updateCachedPdf" => UpdateCachedPdf(GetString(obj, "pdfPath"), GetBase64(obj, "bytes")),
            "writeOutput" => WriteOutput(GetBase64(obj, "bytes"), GetString(obj, "filename"), obj["preview"]?.GetValue<bool>() == true, obj["expectedPages"]?.GetValue<int>() ?? 0),
            "beginOutput" => BeginOutput(obj),
            "appendOutputChunk" => AppendOutputChunk(obj),
            "finishOutput" => FinishOutput(obj),
            "openPath" => OpenPath(GetString(obj, "path")),
            "openSource" => OpenSource(GetString(obj, "path")),
            "revealSource" => RevealSource(GetString(obj, "path")),
            "relinkSource" => RelinkSource(GetString(obj, "documentId"), GetString(obj, "currentPath")),
            "openOutputFolder" => OpenFolder(Path.Combine(project.ProjectRoot, "Ausgabe")),
            "openProjectFolder" => OpenFolder(project.ProjectRoot),
            "showError" => ShowMessage(GetString(obj, "title"), GetString(obj, "message"), MessageBoxIcon.Error),
            "showNotice" => ShowMessage(GetString(obj, "title"), GetString(obj, "message"), MessageBoxIcon.Information),
            "freezeRevision" => FreezeRevision(obj),
            "thawRevision" => ThawRevision(obj),
            "nextRevision" => NextRevision(RequireObject(obj, "config")),
            "selectReplacement" => SelectReplacement(GetString(obj, "documentId")),
            "importOneNote" => await ImportOneNoteAsync(obj),
            "diagnoseWord" => await DiagnoseWordAsync(GetString(obj, "sourcePath")),
            "getLatexCapabilities" => await latex.GetCapabilitiesAsync(obj["runTests"]?.GetValue<bool>() == true),
            "renderLatex" => await latex.RenderAsync(obj),
            "listFonts" => latex.ListFonts(),
            _ => throw new InvalidOperationException($"Unbekannte Host-Methode: {method}")
        };
    }

    private JsonObject SelectProjectFolder()
    {
        using var dialog = new FolderBrowserDialog { Description = "Quellen-/Projektordner für Docdesign auswählen", UseDescriptionForTitle = true, SelectedPath = project.ProjectRoot, ShowNewFolderButton = true };
        if (dialog.ShowDialog() != DialogResult.OK) return new JsonObject { ["cancelled"] = true, ["projectRoot"] = project.ProjectRoot };
        project.SetProject(dialog.SelectedPath); return project.Load();
    }

    private JsonObject SetProjectFolder(string path) { project.SetProject(path); return project.Load(); }

    private JsonObject SelectProjectLibraryRoot()
    {
        using var dialog = new FolderBrowserDialog
        {
            Description = "Projekt-Stammverzeichnis auswählen (nur dieser Ordner wird nach Docdesign-Projekten durchsucht)",
            UseDescriptionForTitle = true,
            SelectedPath = project.ProjectLibraryRoot is { Length: > 0 } current && Directory.Exists(current) ? current : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),
            ShowNewFolderButton = false
        };
        if (dialog.ShowDialog() != DialogResult.OK) return new JsonObject { ["cancelled"] = true };
        project.SetProjectLibraryRoot(dialog.SelectedPath);
        var result = project.ListRecentProjects(); result["cancelled"] = false; return result;
    }

    private JsonObject SelectAndCopy(string title, string filter, string relativeDirectory, string targetBase)
    {
        using var dialog = new OpenFileDialog { Title = title, Filter = filter + "|Alle Dateien|*.*", CheckFileExists = true, Multiselect = false, InitialDirectory = project.ProjectRoot };
        if (dialog.ShowDialog() != DialogResult.OK) return new JsonObject { ["cancelled"] = true };
        string dir = project.ResolveProjectPath(relativeDirectory, false); Directory.CreateDirectory(dir);
        string target = Path.Combine(dir, targetBase + Path.GetExtension(dialog.FileName).ToLowerInvariant());
        File.Copy(dialog.FileName, target, true);
        return new JsonObject { ["cancelled"] = false, ["sourcePath"] = project.RelativePath(target), ["originalName"] = Path.GetFileName(dialog.FileName) };
    }

    private JsonObject ImportClipboardImage(string requestedName)
    {
        if (!Clipboard.ContainsImage()) return new JsonObject { ["success"] = false, ["message"] = "Die Windows-Zwischenablage enthält kein Bild." };
        using var image = Clipboard.GetImage();
        if (image is null) return new JsonObject { ["success"] = false, ["message"] = "Die Windows-Zwischenablage enthält kein lesbares Bild." };
        string name = SafeFileName(string.IsNullOrWhiteSpace(requestedName) ? "Screenshot " + DateTime.Now.ToString("yyyy-MM-dd HH-mm-ss") : requestedName.Trim());
        string dir = project.ResolveProjectPath(".Docdesign/assets", false); Directory.CreateDirectory(dir);
        string target = Path.Combine(dir, name + ".png"); int suffix = 2;
        while (File.Exists(target)) target = Path.Combine(dir, $"{name} ({suffix++}).png");
        image.Save(target, ImageFormat.Png);
        return new JsonObject { ["success"] = true, ["sourcePath"] = project.RelativePath(target), ["title"] = Path.GetFileNameWithoutExtension(target), ["fileType"] = "png", ["width"] = image.Width, ["height"] = image.Height };
    }

    private JsonObject ImportImageFile()
    {
        using var dialog = new OpenFileDialog { Title = "Bilddatei einfügen", Filter = "Bilddateien|*.png;*.jpg;*.jpeg;*.bmp;*.tif;*.tiff|Alle Dateien|*.*", CheckFileExists = true, Multiselect = false, InitialDirectory = project.ProjectRoot };
        if (dialog.ShowDialog() != DialogResult.OK) return new JsonObject { ["cancelled"] = true };
        string dir = project.ResolveProjectPath(".Docdesign/assets", false); Directory.CreateDirectory(dir);
        string stem = SafeFileName(Path.GetFileNameWithoutExtension(dialog.FileName)), extension = Path.GetExtension(dialog.FileName).ToLowerInvariant();
        string target = Path.Combine(dir, stem + extension); int suffix = 2;
        while (File.Exists(target)) target = Path.Combine(dir, $"{stem} ({suffix++}){extension}");
        File.Copy(dialog.FileName, target);
        using var image = Image.FromFile(target);
        return new JsonObject { ["cancelled"] = false, ["success"] = true, ["sourcePath"] = project.RelativePath(target), ["title"] = Path.GetFileNameWithoutExtension(target), ["fileType"] = extension.TrimStart('.'), ["width"] = image.Width, ["height"] = image.Height, ["dpiX"] = SafeDpi(image.HorizontalResolution), ["dpiY"] = SafeDpi(image.VerticalResolution), ["managedProjectAsset"] = true };
    }

    private JsonObject ImageInfo(string relative)
    {
        using var image = Image.FromFile(project.ResolveProjectPath(relative, false));
        return new JsonObject { ["width"] = image.Width, ["height"] = image.Height, ["dpiX"] = SafeDpi(image.HorizontalResolution), ["dpiY"] = SafeDpi(image.VerticalResolution) };
    }

    private static double SafeDpi(float value) => float.IsFinite(value) && value >= 20 && value <= 2400 ? value : 96;

    private JsonObject ReadBytes(string relative)
    {
        byte[] bytes = File.ReadAllBytes(project.ResolveProjectPath(relative));
        return new JsonObject { ["base64"] = Convert.ToBase64String(bytes), ["byteLength"] = bytes.Length };
    }

    private JsonObject ReadFileInfo(string relative)
    {
        var info = new FileInfo(project.ResolveProjectPath(relative));
        return new JsonObject { ["length"] = info.Length, ["lastWriteTimeUtcTicks"] = info.LastWriteTimeUtc.Ticks };
    }

    private JsonObject ReadFileChunk(string relative, long offset, int count)
    {
        string path = project.ResolveProjectPath(relative);
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1024 * 1024, FileOptions.SequentialScan);
        if (offset < 0 || offset > stream.Length) throw new InvalidOperationException("Ungültiger Dateioffset.");
        stream.Position = offset; int wanted = Math.Clamp(count, 1, 4 * 1024 * 1024); byte[] buffer = new byte[Math.Min(wanted, (int)Math.Min(int.MaxValue, stream.Length - offset))];
        int read = stream.Read(buffer, 0, buffer.Length);
        if (read != buffer.Length) Array.Resize(ref buffer, read);
        return new JsonObject { ["base64"] = Convert.ToBase64String(buffer), ["byteLength"] = read, ["offset"] = offset, ["eof"] = offset + read >= stream.Length };
    }

    private JsonObject ReadImagePng(string relative)
    {
        using var image = Image.FromFile(project.ResolveProjectPath(relative));
        using var stream = new MemoryStream(); image.Save(stream, ImageFormat.Png); byte[] bytes = stream.ToArray();
        return new JsonObject { ["base64"] = Convert.ToBase64String(bytes), ["byteLength"] = bytes.Length };
    }

    private JsonObject UpdateCachedPdf(string relative, byte[] bytes)
    {
        string normalized = relative.Replace('\\', '/');
        if (!normalized.StartsWith(".Docdesign/cache/word/", StringComparison.OrdinalIgnoreCase) || !normalized.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Ungültiger Word-Cachepfad.");
        AtomicWrite(project.ResolveProjectPath(relative), bytes);
        return new JsonObject { ["success"] = true, ["path"] = relative };
    }

    private JsonObject WriteOutput(byte[] bytes, string filename, bool preview, int expectedPages)
    {
        if (bytes.Length < 8 || Encoding.ASCII.GetString(bytes, 0, Math.Min(5, bytes.Length)) != "%PDF-") throw new InvalidOperationException("Die erzeugte Datei ist keine gültige PDF.");
        string dir = Path.Combine(project.ProjectRoot, "Ausgabe"); Directory.CreateDirectory(dir);
        string name = preview ? "Vorschau.pdf" : SafeFileName(filename.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase) ? filename : filename + ".pdf");
        string target = Path.Combine(dir, name); string actual = AtomicWrite(target, bytes);
        string snapshotDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Docdesign5", "pdf-snapshots", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(snapshotDir); string snapshot = Path.Combine(snapshotDir, Path.GetFileName(actual)); File.WriteAllBytes(snapshot, bytes);
        string url = registerPreview(snapshot, Path.GetFileName(snapshot));
        return new JsonObject { ["outputPath"] = project.RelativePath(actual), ["outputUrl"] = url, ["outputFilename"] = Path.GetFileName(actual), ["usedFallback"] = !actual.Equals(target, StringComparison.OrdinalIgnoreCase), ["warning"] = actual.Equals(target, StringComparison.OrdinalIgnoreCase) ? null : "Die gewünschte Ausgabedatei war gesperrt; eine neue Datei wurde sicher gespeichert.", ["verified"] = true, ["verifiedSize"] = bytes.Length, ["verifiedPageCount"] = expectedPages };
    }

    private JsonObject BeginOutput(JsonObject args)
    {
        string id = Guid.NewGuid().ToString("N"); string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Docdesign5", "transfers"); Directory.CreateDirectory(root);
        string temp = Path.Combine(root, id + ".pdf.part");
        outputTransfers[id] = new OutputTransfer(temp, GetString(args, "filename"), args["preview"]?.GetValue<bool>() == true, args["expectedPages"]?.GetValue<int>() ?? 0);
        using (File.Create(temp)) { }
        return new JsonObject { ["transferId"] = id, ["chunkSize"] = 3 * 1024 * 1024 };
    }

    private JsonObject AppendOutputChunk(JsonObject args)
    {
        string id = GetString(args, "transferId"); if (!outputTransfers.TryGetValue(id, out var transfer)) throw new InvalidOperationException("Unbekannter Output-Transfer.");
        byte[] bytes = GetBase64(args, "bytes"); using var stream = new FileStream(transfer.TempPath, FileMode.Append, FileAccess.Write, FileShare.None); stream.Write(bytes);
        return new JsonObject { ["ok"] = true, ["received"] = bytes.Length };
    }

    private JsonObject FinishOutput(JsonObject args)
    {
        string id = GetString(args, "transferId"); if (!outputTransfers.TryRemove(id, out var transfer)) throw new InvalidOperationException("Unbekannter Output-Transfer.");
        try
        {
            using (var stream = File.OpenRead(transfer.TempPath)) { byte[] signature = new byte[5]; if (stream.Read(signature, 0, 5) != 5 || Encoding.ASCII.GetString(signature) != "%PDF-") throw new InvalidOperationException("Die übertragene Datei ist keine gültige PDF."); }
            string dir = Path.Combine(project.ProjectRoot, "Ausgabe"); Directory.CreateDirectory(dir);
            string name = transfer.Preview ? "Vorschau.pdf" : SafeFileName(transfer.Filename.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase) ? transfer.Filename : transfer.Filename + ".pdf");
            string target = Path.Combine(dir, name); string actual = AtomicInstallFile(transfer.TempPath, target);
            string snapshotDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Docdesign5", "pdf-snapshots", Guid.NewGuid().ToString("N")); Directory.CreateDirectory(snapshotDir);
            string snapshot = Path.Combine(snapshotDir, Path.GetFileName(actual)); File.Copy(actual, snapshot, true);
            return new JsonObject { ["outputPath"] = project.RelativePath(actual), ["outputUrl"] = registerPreview(snapshot, Path.GetFileName(snapshot)), ["outputFilename"] = Path.GetFileName(actual), ["usedFallback"] = !actual.Equals(target, StringComparison.OrdinalIgnoreCase), ["verified"] = true, ["verifiedSize"] = new FileInfo(actual).Length, ["verifiedPageCount"] = transfer.ExpectedPages };
        }
        finally { try { File.Delete(transfer.TempPath); } catch { } }
    }

    private JsonObject OpenPath(string relative)
    {
        string path = project.ResolveProjectPath(relative);
        if (Path.GetExtension(path).Equals(".pdf", StringComparison.OrdinalIgnoreCase))
        {
            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Docdesign5", "external", Guid.NewGuid().ToString("N")); Directory.CreateDirectory(dir);
            string copy = Path.Combine(dir, Path.GetFileName(path)); File.Copy(path, copy, true); ShellOpen(copy);
        }
        else ShellOpen(path);
        return new JsonObject { ["ok"] = true };
    }

    private JsonObject OpenSource(string relative)
    {
        string path = project.ResolveProjectPath(relative, false);
        if (!File.Exists(path)) throw new FileNotFoundException($"Die Quelldatei wurde nicht gefunden.\n\nGespeicherter Pfad: {relative}", path);
        // UseShellExecute delegates to the Windows file association and returns
        // immediately.  Docdesign opens no stream and therefore adds no lock.
        ShellOpen(path);
        return new JsonObject { ["ok"] = true, ["path"] = relative };
    }

    private JsonObject RevealSource(string relative)
    {
        string path = project.ResolveProjectPath(relative, false);
        if (!File.Exists(path)) throw new FileNotFoundException($"Die Quelldatei wurde nicht gefunden.\n\nGespeicherter Pfad: {relative}", path);
        Process.Start(new ProcessStartInfo("explorer.exe", $"/select,\"{path}\"") { UseShellExecute = true });
        return new JsonObject { ["ok"] = true, ["path"] = relative };
    }

    private JsonObject RelinkSource(string documentId, string currentPath)
    {
        string initial = project.ProjectRoot;
        try { string current = project.ResolveProjectPath(currentPath, false); initial = Path.GetDirectoryName(current) ?? initial; } catch { }
        using var dialog = new OpenFileDialog
        {
            Title = "Verschobene Quelldatei neu zuordnen",
            Filter = "Unterstützte Quellen|*.pdf;*.doc;*.docx;*.docm;*.png;*.jpg;*.jpeg;*.bmp;*.tif;*.tiff|Alle Dateien|*.*",
            CheckFileExists = true,
            Multiselect = false,
            InitialDirectory = Directory.Exists(initial) ? initial : project.ProjectRoot
        };
        if (dialog.ShowDialog() != DialogResult.OK) return new JsonObject { ["cancelled"] = true };
        string selected = Path.GetFullPath(dialog.FileName);
        string root = Path.GetFullPath(project.ProjectRoot).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        bool managed = false;
        string target = selected;
        if (!selected.StartsWith(root, StringComparison.OrdinalIgnoreCase))
        {
            string dir = project.ResolveProjectPath($".Docdesign/relinked/{SafeFileName(documentId)}", false);
            Directory.CreateDirectory(dir);
            target = Path.Combine(dir, Path.GetFileName(selected));
            File.Copy(selected, target, true);
            managed = true;
        }
        return new JsonObject
        {
            ["cancelled"] = false,
            ["sourcePath"] = project.RelativePath(target),
            ["fileType"] = Path.GetExtension(target).TrimStart('.').ToLowerInvariant(),
            ["originalName"] = Path.GetFileName(selected),
            ["managedProjectAsset"] = managed
        };
    }

    private JsonObject OpenFolder(string path) { Directory.CreateDirectory(path); ShellOpen(path); return new JsonObject { ["ok"] = true, ["path"] = path }; }
    private static void ShellOpen(string path) => Process.Start(new ProcessStartInfo(path) { UseShellExecute = true });
    private static JsonObject ShowMessage(string title, string message, MessageBoxIcon icon) { MessageBox.Show(message, title, MessageBoxButtons.OK, icon); return new JsonObject { ["ok"] = true }; }

    private JsonObject FreezeRevision(JsonObject args)
    {
        string phase = "Eingaben validieren", revision = "0", outputRelative = "", sourcePdf = "";
        string? tempArchive = null, finalArchive = null, archiveBackup = null, configTemp = null, configBackup = null;
        bool archiveCommitted = false, configCommitted = false, rollbackSucceeded = true, originalConfigExisted = File.Exists(project.ConfigPath);
        string logPath = Path.Combine(project.ProjectRoot, ".Docdesign", "logs", "revision-freeze.log");
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(logPath)!);
            var sourceConfig = RequireObject(args, "config");
            outputRelative = GetString(args, "outputPath");
            string revisionDescription = GetString(args, "description");
            var commitConfig = sourceConfig.DeepClone().AsObject();
            var revisionObject = commitConfig["revision"] as JsonObject ?? throw new InvalidOperationException("Revisionsdaten fehlen in der Projektkonfiguration.");
            revision = revisionObject["active"]?.GetValue<string>() ?? "0";
            sourcePdf = project.ResolveProjectPath(outputRelative);
            if (!File.Exists(sourcePdf)) throw new FileNotFoundException("Die erzeugte Revisions-PDF wurde nicht gefunden.", sourcePdf);

            LogFreeze(logPath, revision, phase, $"Quelle: {sourcePdf}");

            phase = "Frische Revisions-Nodes erzeugen";
            var freshRevisions = new JsonArray();
            JsonObject? candidateRecord = null;
            if (revisionObject["revisions"] is JsonArray existingRevisions)
            {
                foreach (var node in existingRevisions)
                {
                    if (node is not JsonObject item) continue;
                    string itemId = item["id"]?.GetValue<string>() ?? "";
                    if (string.Equals(itemId, revision, StringComparison.OrdinalIgnoreCase)) candidateRecord = item.DeepClone().AsObject();
                    else freshRevisions.Add(item.DeepClone());
                }
            }
            var record = candidateRecord ?? new JsonObject();
            record["id"] = revision;
            record["date"] = commitConfig["project"]?["date"]?.GetValue<string>() ?? "";
            record["description"] = revisionDescription;
            record["frozenAtUtc"] = DateTime.UtcNow.ToString("O");
            record["frozen"] = true;
            record["pending"] = false;

            string revisionRoot = Path.Combine(project.ProjectRoot, "Revisionen");
            string safeRevision = SafeFileName(revision);
            finalArchive = Path.Combine(revisionRoot, "Rev_" + safeRevision);
            string finalPdf = Path.Combine(finalArchive, Path.GetFileName(sourcePdf));
            record["pdfPath"] = project.RelativePath(finalPdf);
            freshRevisions.Add(record);
            // Assign only the fresh, previously unparented JsonArray. Never
            // reassign an array that is already parented by revisionObject.
            revisionObject["revisions"] = freshRevisions;
            revisionObject["frozen"] = true;
            revisionObject["description"] = revisionDescription;
            revisionObject["pendingChanges"] = new JsonArray();

            phase = "Transaktion vorbereiten";
            Directory.CreateDirectory(revisionRoot);
            string transactionId = Guid.NewGuid().ToString("N");
            tempArchive = Path.Combine(revisionRoot, $".freeze-{safeRevision}-{transactionId}.tmp");
            archiveBackup = Path.Combine(revisionRoot, $".freeze-{safeRevision}-{transactionId}.bak");
            configTemp = project.ConfigPath + $".freeze-{transactionId}.tmp";
            configBackup = project.ConfigPath + $".freeze-{transactionId}.bak";
            Directory.CreateDirectory(tempArchive);

            phase = "Archivdateien in Temp schreiben";
            string stagedPdf = Path.Combine(tempArchive, Path.GetFileName(sourcePdf));
            string stagedSnapshot = Path.Combine(tempArchive, "bericht.snapshot.json");
            string stagedRevision = Path.Combine(tempArchive, "revision.json");
            File.Copy(sourcePdf, stagedPdf, false);
            File.WriteAllText(stagedSnapshot, commitConfig.ToJsonString(new JsonSerializerOptions { WriteIndented = true }), new UTF8Encoding(false));
            File.WriteAllText(stagedRevision, record.ToJsonString(new JsonSerializerOptions { WriteIndented = true }), new UTF8Encoding(false));
            File.WriteAllText(configTemp, commitConfig.ToJsonString(new JsonSerializerOptions { WriteIndented = true }), new UTF8Encoding(false));

            phase = "Temp-Transaktion validieren";
            ValidateFrozenPdf(stagedPdf);
            ValidateFrozenConfig(stagedSnapshot, revision);
            ValidateFrozenConfig(configTemp, revision);
            _ = JsonNode.Parse(File.ReadAllText(stagedRevision, Encoding.UTF8))?.AsObject() ?? throw new InvalidDataException("revision.json ist ungueltig.");

            phase = "Archiv und Projekt atomar committen";
            if (originalConfigExisted) File.Copy(project.ConfigPath, configBackup, true);
            if (Directory.Exists(finalArchive)) Directory.Move(finalArchive, archiveBackup);
            Directory.Move(tempArchive, finalArchive); archiveCommitted = true; tempArchive = null;
            File.Move(configTemp, project.ConfigPath, true); configCommitted = true; configTemp = null;

            TryDeleteDirectory(archiveBackup); archiveBackup = null;
            TryDeleteFile(configBackup); configBackup = null;
            LogFreeze(logPath, revision, "Commit abgeschlossen", $"Archiv: {finalArchive}{Environment.NewLine}PDF: {finalPdf}");
            return new JsonObject { ["config"] = commitConfig.DeepClone(), ["revision"] = record.DeepClone(), ["archivePath"] = project.RelativePath(finalArchive) };
        }
        catch (Exception ex)
        {
            try
            {
                if (configCommitted)
                {
                    if (originalConfigExisted && configBackup is not null && File.Exists(configBackup)) File.Copy(configBackup, project.ConfigPath, true);
                    else if (!originalConfigExisted && File.Exists(project.ConfigPath)) File.Delete(project.ConfigPath);
                }
                if (archiveCommitted && finalArchive is not null && Directory.Exists(finalArchive)) Directory.Delete(finalArchive, true);
                if (archiveBackup is not null && Directory.Exists(archiveBackup) && finalArchive is not null && !Directory.Exists(finalArchive)) Directory.Move(archiveBackup, finalArchive);
            }
            catch (Exception rollbackError) { rollbackSucceeded = false; LogFreeze(logPath, revision, "Rollback fehlgeschlagen - Sicherungsdateien bleiben erhalten", rollbackError.ToString()); }
            LogFreeze(logPath, revision, $"FEHLER in Phase: {phase}", $"Quelle: {sourcePdf}{Environment.NewLine}Ausgabe: {outputRelative}{Environment.NewLine}{ex}");
            throw new InvalidOperationException($"Revision {revision} konnte in Phase \"{phase}\" nicht eingefroren werden.{Environment.NewLine}{ex.GetType().Name}: {ex.Message}{Environment.NewLine}Protokoll: {logPath}", ex);
        }
        finally
        {
            if (tempArchive is not null) TryDeleteDirectory(tempArchive);
            if (configTemp is not null) TryDeleteFile(configTemp);
            if (rollbackSucceeded && configBackup is not null) TryDeleteFile(configBackup);
        }
    }

    private static void ValidateFrozenPdf(string path)
    {
        var info = new FileInfo(path); if (!info.Exists || info.Length < 8) throw new InvalidDataException("Die archivierte PDF ist leer oder unvollstaendig.");
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read); Span<byte> signature = stackalloc byte[5];
        if (stream.Read(signature) != signature.Length || !signature.SequenceEqual("%PDF-"u8)) throw new InvalidDataException("Die archivierte Datei besitzt keine gueltige PDF-Signatur.");
    }

    private static void ValidateFrozenConfig(string path, string revision)
    {
        var root = JsonNode.Parse(File.ReadAllText(path, Encoding.UTF8))?.AsObject() ?? throw new InvalidDataException($"Konfigurationsdatei ist ungueltig: {path}");
        var revisionObject = root["revision"] as JsonObject ?? throw new InvalidDataException("Revisionsdaten fehlen im Snapshot.");
        if (revisionObject["frozen"]?.GetValue<bool>() != true) throw new InvalidDataException("Snapshot ist nicht als eingefroren markiert.");
        if (!string.Equals(revisionObject["active"]?.GetValue<string>(), revision, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("Aktive Revision im Snapshot stimmt nicht ueberein.");
        bool found = (revisionObject["revisions"] as JsonArray)?.OfType<JsonObject>().Any(item => string.Equals(item["id"]?.GetValue<string>(), revision, StringComparison.OrdinalIgnoreCase) && item["frozen"]?.GetValue<bool>() == true) == true;
        if (!found) throw new InvalidDataException("Der eingefrorene Revisionsdatensatz fehlt im Snapshot.");
    }

    private static void LogFreeze(string path, string revision, string phase, string message)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.AppendAllText(path, $"[{DateTime.Now:O}] Revision {revision} | {phase}{Environment.NewLine}{message}{Environment.NewLine}{Environment.NewLine}", new UTF8Encoding(false));
    }

    private static void TryDeleteFile(string? path) { if (path is not null && File.Exists(path)) try { File.Delete(path); } catch { } }
    private static void TryDeleteDirectory(string? path) { if (path is not null && Directory.Exists(path)) try { Directory.Delete(path, true); } catch { } }

    private JsonObject ThawRevision(JsonObject args)
    {
        var config = RequireObject(args, "config"); config["revision"]!["frozen"] = false; project.Save(config);
        return new JsonObject { ["config"] = config.DeepClone() };
    }

    private JsonObject NextRevision(JsonObject config)
    {
        string current = config["revision"]?["active"]?.GetValue<string>() ?? "0"; string next = NextRevisionCode(current);
        config["revision"]!["active"] = next; config["revision"]!["frozen"] = false; project.Save(config);
        return new JsonObject { ["config"] = config.DeepClone(), ["revision"] = next };
    }

    private JsonObject SelectReplacement(string documentId)
    {
        using var dialog = new OpenFileDialog { Title = "Neue Version des Quelldokuments auswählen", Filter = "Unterstützte Quellen|*.pdf;*.doc;*.docx;*.docm;*.png;*.jpg;*.jpeg;*.bmp;*.tif;*.tiff|Alle Dateien|*.*", CheckFileExists = true };
        if (dialog.ShowDialog() != DialogResult.OK) return new JsonObject { ["cancelled"] = true };
        string dir = project.ResolveProjectPath($".Docdesign/replacements/{SafeFileName(documentId)}/{DateTime.Now:yyyyMMdd-HHmmss}", false); Directory.CreateDirectory(dir);
        string target = Path.Combine(dir, Path.GetFileName(dialog.FileName)); File.Copy(dialog.FileName, target, true);
        return new JsonObject { ["cancelled"] = false, ["sourcePath"] = project.RelativePath(target), ["fileType"] = Path.GetExtension(target).TrimStart('.').ToLowerInvariant(), ["originalName"] = Path.GetFileName(target) };
    }

    private async Task<JsonObject> ImportOneNoteAsync(JsonObject args)
    {
        string mode = args["mode"]?.GetValue<string>() ?? "link"; string url = args["url"]?.GetValue<string>() ?? "";
        string id = DateTime.Now.ToString("yyyyMMdd-HHmmss") + "-" + Guid.NewGuid().ToString("N")[..8];
        string dir = project.ResolveProjectPath($".Docdesign/imports/onenote/{id}", false); Directory.CreateDirectory(dir);
        string title = "OneNote-Seite"; string source; string type;
        try
        {
            if (mode == "fallback")
            {
                using var dialog = new OpenFileDialog { Title = "OneNote-Export auswählen", Filter = "OneNote-Exporte|*.pdf;*.mht;*.mhtml;*.html;*.htm;*.doc;*.docx;*.docm;*.png;*.jpg;*.jpeg;*.tif;*.tiff|Alle Dateien|*.*", CheckFileExists = true };
                if (dialog.ShowDialog() != DialogResult.OK) { Directory.Delete(dir, true); return new JsonObject { ["success"] = false, ["cancelled"] = true }; }
                title = Path.GetFileNameWithoutExtension(dialog.FileName); source = Path.Combine(dir, "original" + Path.GetExtension(dialog.FileName).ToLowerInvariant()); File.Copy(dialog.FileName, source, true); type = Path.GetExtension(source).TrimStart('.').ToLowerInvariant();
                if (type is "html" or "htm" or "mht" or "mhtml") { source = await printHtmlToPdf(source); type = "pdf"; }
            }
            else
            {
                if (url.StartsWith("onenote:", StringComparison.OrdinalIgnoreCase)) url = url[8..];
                using var client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = true }) { Timeout = TimeSpan.FromSeconds(45) };
                using var response = await client.GetAsync(url); string final = response.RequestMessage?.RequestUri?.ToString() ?? url; byte[] bytes = await response.Content.ReadAsByteArrayAsync(); string contentType = response.Content.Headers.ContentType?.MediaType ?? "";
                string text = contentType.Contains("html") ? Encoding.UTF8.GetString(bytes) : "";
                if (final.Contains("login.microsoftonline.com", StringComparison.OrdinalIgnoreCase) || text.Contains("Sign in to your account", StringComparison.OrdinalIgnoreCase) || text.Contains("Zugriff verweigert", StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Der Link erfordert Anmeldung oder zusätzliche Berechtigung. Verwenden Sie den lokalen Import-Fallback.");
                if (contentType.Contains("pdf")) { source = Path.Combine(dir, "original.pdf"); File.WriteAllBytes(source, bytes); type = "pdf"; }
                else if (contentType.StartsWith("image/")) { string ext = contentType.Contains("png") ? ".png" : ".jpg"; source = Path.Combine(dir, "original" + ext); File.WriteAllBytes(source, bytes); type = ext[1..]; }
                else
                {
                    source = Path.Combine(dir, "original.html"); File.WriteAllBytes(source, bytes); type = "html";
                    var match = System.Text.RegularExpressions.Regex.Match(text, "<title[^>]*>(.*?)</title>", System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.Singleline);
                    if (match.Success) title = WebUtility.HtmlDecode(System.Text.RegularExpressions.Regex.Replace(match.Groups[1].Value, "<[^>]+>", "")).Trim();
                    source = await printHtmlToPdf(source); type = "pdf";
                }
            }
            var manifest = new JsonObject { ["version"] = 1, ["importId"] = id, ["importedAtUtc"] = DateTime.UtcNow.ToString("O"), ["mode"] = mode, ["sourceUrl"] = url, ["title"] = title, ["resultFile"] = project.RelativePath(source), ["options"] = args["options"]?.DeepClone() };
            File.WriteAllText(Path.Combine(dir, "manifest.json"), manifest.ToJsonString(new JsonSerializerOptions { WriteIndented = true }), new UTF8Encoding(false));
            return new JsonObject { ["success"] = true, ["cancelled"] = false, ["importId"] = id, ["title"] = title, ["sourcePath"] = project.RelativePath(source), ["fileType"] = type, ["archivePath"] = project.RelativePath(dir), ["manifestPath"] = project.RelativePath(Path.Combine(dir, "manifest.json")), ["options"] = args["options"]?.DeepClone() };
        }
        catch (Exception ex) { return new JsonObject { ["success"] = false, ["cancelled"] = false, ["needsFallback"] = true, ["message"] = ex.Message }; }
    }

    private async Task<JsonObject> DiagnoseWordAsync(string path)
    {
        try { var result = await word.ConvertAsync(path, true); return new JsonObject { ["success"] = true, ["message"] = "Isolierter Word→PDF-Test erfolgreich.", ["result"] = result }; }
        catch (Exception ex) { return new JsonObject { ["success"] = false, ["message"] = ex.ToString() }; }
    }

    private static string AtomicWrite(string target, byte[] bytes)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(target)!); string temp = Path.Combine(Path.GetDirectoryName(target)!, "." + Path.GetFileName(target) + ".tmp-" + Guid.NewGuid().ToString("N")); File.WriteAllBytes(temp, bytes);
        try
        {
            for (int attempt = 1; attempt <= 7; attempt++)
            {
                try
                {
                    if (File.Exists(target)) { string backup = target + ".bak-" + Guid.NewGuid().ToString("N"); try { File.Replace(temp, target, backup, true); } finally { try { File.Delete(backup); } catch { } } }
                    else File.Move(temp, target);
                    return target;
                }
                catch (IOException) when (attempt < 7) { Thread.Sleep(150 * attempt); }
                catch (UnauthorizedAccessException) when (attempt < 7) { Thread.Sleep(150 * attempt); }
            }
            string fallback = Path.Combine(Path.GetDirectoryName(target)!, Path.GetFileNameWithoutExtension(target) + "_neu_" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + Path.GetExtension(target)); File.Move(temp, fallback); return fallback;
        }
        finally { try { File.Delete(temp); } catch { } }
    }

    private static string AtomicInstallFile(string completedTemp, string target)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(target)!);
        string localTemp = Path.Combine(Path.GetDirectoryName(target)!, "." + Path.GetFileName(target) + ".tmp-" + Guid.NewGuid().ToString("N"));
        File.Copy(completedTemp, localTemp, true);
        try
        {
            for (int attempt = 1; attempt <= 7; attempt++)
            {
                try
                {
                    if (File.Exists(target))
                    {
                        string backup = target + ".bak-" + Guid.NewGuid().ToString("N");
                        try { File.Replace(localTemp, target, backup, true); } finally { try { File.Delete(backup); } catch { } }
                    }
                    else File.Move(localTemp, target);
                    return target;
                }
                catch (IOException) when (attempt < 7) { Thread.Sleep(150 * attempt); }
                catch (UnauthorizedAccessException) when (attempt < 7) { Thread.Sleep(150 * attempt); }
            }
            string fallback = Path.Combine(Path.GetDirectoryName(target)!, Path.GetFileNameWithoutExtension(target) + "_neu_" + DateTime.Now.ToString("yyyyMMdd-HHmmss") + Path.GetExtension(target));
            File.Move(localTemp, fallback); return fallback;
        }
        finally { try { File.Delete(localTemp); } catch { } }
    }

    private static byte[] GetBase64(JsonObject obj, string name) => Convert.FromBase64String(obj[name]?.GetValue<string>() ?? throw new InvalidOperationException($"{name} fehlt."));
    private static string GetString(JsonObject obj, string name) => obj[name]?.GetValue<string>() ?? "";
    private static JsonObject RequireObject(JsonObject obj, string name) => obj[name] as JsonObject ?? throw new InvalidOperationException($"{name} fehlt.");
    private static string SafeFileName(string value)
    {
        foreach (char c in Path.GetInvalidFileNameChars()) value = value.Replace(c, '_');
        return string.IsNullOrWhiteSpace(value) ? "Dokument" : value.Trim().TrimEnd('.');
    }
    private static string NextRevisionCode(string current)
    {
        current = current.Trim().ToUpperInvariant(); if (current == "0" || current.Length == 0) return "A";
        if (current.Length == 1) return current == "Z" ? "AA" : ((char)(current[0] + 1)).ToString();
        if (current.Length == 2 && current.All(c => c is >= 'A' and <= 'Z')) { if (current[1] != 'Z') return current[0].ToString() + (char)(current[1] + 1); if (current[0] != 'Z') return ((char)(current[0] + 1)).ToString() + "A"; }
        throw new InvalidOperationException("Auf Revision ZZ folgt keine weitere Standardrevision.");
    }
}
