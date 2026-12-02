using System.Collections.Concurrent;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO.Compression;
using System.Security;
using System.Text;
using System.Text.Json.Nodes;

namespace Docdesign5.Services;

/// <summary>Isolated image-to-document support. Existing image files are never modified or deleted.</summary>
internal sealed class ImageDocumentService
{
    private readonly ProjectService project;
    private readonly ConcurrentDictionary<string, AssetTransfer> transfers = new();
    private sealed record AssetTransfer(string TempPath, string Filename, string Kind);

    internal ImageDocumentService(ProjectService project) => this.project = project;

    internal JsonObject BeginAsset(JsonObject args)
    {
        string kind = Text(args, "kind").ToLowerInvariant();
        if (kind != "pdf") throw new InvalidOperationException("Nur erzeugte PDF-Dateien werden als Byte-Transfer angenommen.");
        string id = Guid.NewGuid().ToString("N");
        string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Docdesign5", "asset-transfers");
        Directory.CreateDirectory(root);
        string temp = Path.Combine(root, id + ".part");
        using (File.Create(temp)) { }
        transfers[id] = new AssetTransfer(temp, Text(args, "filename"), kind);
        return new JsonObject { ["transferId"] = id, ["chunkSize"] = 3 * 1024 * 1024 };
    }

    internal JsonObject AppendAsset(JsonObject args)
    {
        string id = Text(args, "transferId");
        if (!transfers.TryGetValue(id, out var transfer)) throw new InvalidOperationException("Unbekannter Dokument-Transfer.");
        byte[] bytes = Convert.FromBase64String(Text(args, "bytes"));
        using var stream = new FileStream(transfer.TempPath, FileMode.Append, FileAccess.Write, FileShare.None);
        stream.Write(bytes);
        return new JsonObject { ["ok"] = true, ["received"] = bytes.Length };
    }

    internal JsonObject FinishAsset(JsonObject args)
    {
        string id = Text(args, "transferId");
        if (!transfers.TryRemove(id, out var transfer)) throw new InvalidOperationException("Unbekannter Dokument-Transfer.");
        try
        {
            using (var stream = File.OpenRead(transfer.TempPath))
            {
                Span<byte> signature = stackalloc byte[5];
                if (stream.Read(signature) != 5 || Encoding.ASCII.GetString(signature) != "%PDF-") throw new InvalidOperationException("Die erzeugte Datei ist keine gültige PDF.");
            }
            string dir = project.ResolveProjectPath(".Docdesign/generated/pdf", false); Directory.CreateDirectory(dir);
            string filename = SafeFileName(Path.GetFileNameWithoutExtension(transfer.Filename)) + ".pdf";
            string target = UniquePath(Path.Combine(dir, filename));
            File.Move(transfer.TempPath, target);
            return Result(target, "pdf");
        }
        finally { try { File.Delete(transfer.TempPath); } catch { } }
    }

    internal JsonObject CreateWord(JsonObject args)
    {
        string source = project.ResolveProjectPath(Text(args, "sourcePath"), false);
        if (!File.Exists(source)) throw new FileNotFoundException("Das Originalbild wurde nicht gefunden.", source);
        double pageWidthMm = Clamp(args["pageWidthMm"]?.GetValue<double>() ?? 210, 25, 2000);
        double pageHeightMm = Clamp(args["pageHeightMm"]?.GetValue<double>() ?? 297, 25, 2000);
        double marginMm = Clamp(args["marginMm"]?.GetValue<double>() ?? 10, 0, Math.Min(pageWidthMm, pageHeightMm) / 3);
        string filename = SafeFileName(Text(args, "filename"));
        if (string.IsNullOrWhiteSpace(filename)) filename = "Bilddokument";
        string dir = project.ResolveProjectPath(".Docdesign/generated/word", false); Directory.CreateDirectory(dir);
        string target = UniquePath(Path.Combine(dir, Path.GetFileNameWithoutExtension(filename) + ".docx"));

        byte[] png;
        int pixelWidth, pixelHeight;
        using (var image = Image.FromFile(source))
        using (var memory = new MemoryStream())
        {
            pixelWidth = image.Width; pixelHeight = image.Height;
            image.Save(memory, ImageFormat.Png); png = memory.ToArray();
        }
        double availableWidthMm = Math.Max(1, pageWidthMm - 2 * marginMm), availableHeightMm = Math.Max(1, pageHeightMm - 2 * marginMm);
        double scale = Math.Min(availableWidthMm / pixelWidth, availableHeightMm / pixelHeight);
        long widthEmu = (long)Math.Round(pixelWidth * scale * 36000), heightEmu = (long)Math.Round(pixelHeight * scale * 36000);
        int pageWidthTwips = (int)Math.Round(pageWidthMm / 25.4 * 1440), pageHeightTwips = (int)Math.Round(pageHeightMm / 25.4 * 1440), marginTwips = (int)Math.Round(marginMm / 25.4 * 1440);
        string title = SecurityElement.Escape(Path.GetFileNameWithoutExtension(filename)) ?? "Bilddokument";

        using (var file = new FileStream(target, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None))
        using (var zip = new ZipArchive(file, ZipArchiveMode.Create))
        {
            AddText(zip, "[Content_Types].xml", """<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>""");
            AddText(zip, "_rels/.rels", """<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>""");
            AddText(zip, "word/_rels/document.xml.rels", """<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdImage1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>""");
            string document = $"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="{widthEmu}" cy="{heightEmu}"/><wp:docPr id="1" name="{title}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="image1.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImage1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{widthEmu}" cy="{heightEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:sectPr><w:pgSz w:w="{pageWidthTwips}" w:h="{pageHeightTwips}"/><w:pgMar w:top="{marginTwips}" w:right="{marginTwips}" w:bottom="{marginTwips}" w:left="{marginTwips}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>""";
            AddText(zip, "word/document.xml", document);
            AddText(zip, "docProps/core.xml", $"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>{title}</dc:title><dc:creator>Docdesign</dc:creator></cp:coreProperties>""");
            var imageEntry = zip.CreateEntry("word/media/image1.png", CompressionLevel.NoCompression);
            using var imageStream = imageEntry.Open(); imageStream.Write(png);
        }
        return Result(target, "docx");
    }

    private JsonObject Result(string target, string type) => new() { ["success"] = true, ["sourcePath"] = project.RelativePath(target), ["title"] = Path.GetFileNameWithoutExtension(target), ["fileType"] = type, ["managedProjectAsset"] = true };
    private static void AddText(ZipArchive zip, string name, string text) { var entry = zip.CreateEntry(name, CompressionLevel.Optimal); using var writer = new StreamWriter(entry.Open(), new UTF8Encoding(false)); writer.Write(text); }
    private static string Text(JsonObject args, string name) => args[name]?.GetValue<string>() ?? "";
    private static double Clamp(double value, double min, double max) => Math.Max(min, Math.Min(max, value));
    private static string SafeFileName(string value) { foreach (char c in Path.GetInvalidFileNameChars()) value = value.Replace(c, '_'); return string.IsNullOrWhiteSpace(value) ? "Dokument" : value.Trim().TrimEnd('.'); }
    private static string UniquePath(string target) { if (!File.Exists(target)) return target; string dir = Path.GetDirectoryName(target)!, stem = Path.GetFileNameWithoutExtension(target), ext = Path.GetExtension(target); int index = 2; while (File.Exists(target = Path.Combine(dir, $"{stem} ({index++}){ext}"))) { } return target; }
}
