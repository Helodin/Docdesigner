using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Nodes;
using Docdesign5.Models;
using Docdesign5.Services;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Docdesign5;

internal sealed class MainForm : Form
{
    private readonly WebView2 webView = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.White };
    private readonly ProjectService project = new();
    private readonly ConcurrentDictionary<string, string> previewFiles = new(StringComparer.OrdinalIgnoreCase);
    private NativeHostService? host;
    private string uiRoot = "";

    internal MainForm()
    {
        Text = "Docdesign 5";
        Icon = File.Exists(Path.Combine(AppContext.BaseDirectory, "Docdesign.ico")) ? new Icon(Path.Combine(AppContext.BaseDirectory, "Docdesign.ico")) : null;
        Width = 1500; Height = 950; MinimumSize = new Size(1050, 700); StartPosition = FormStartPosition.CenterScreen;
        Controls.Add(webView);
        Shown += async (_, _) => await InitializeAsync();
    }

    private async Task InitializeAsync()
    {
        try
        {
            uiRoot = Path.Combine(AppContext.BaseDirectory, "ui");
            if (!File.Exists(Path.Combine(uiRoot, "index.html"))) throw new FileNotFoundException("Der UI-Ordner ist unvollständig.", Path.Combine(uiRoot, "index.html"));
            string userData = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Docdesign5", "WebView2");
            Directory.CreateDirectory(userData);
            var environment = await CoreWebView2Environment.CreateAsync(null, userData);
            await webView.EnsureCoreWebView2Async(environment);
            webView.CoreWebView2.Settings.AreDevToolsEnabled = true;
            webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = true;
            webView.CoreWebView2.Settings.IsStatusBarEnabled = false;
            webView.CoreWebView2.Settings.IsWebMessageEnabled = true;
            webView.CoreWebView2.SetVirtualHostNameToFolderMapping("app.docdesign.local", uiRoot, CoreWebView2HostResourceAccessKind.Allow);
            webView.CoreWebView2.AddWebResourceRequestedFilter("https://preview.docdesign.local/*", CoreWebView2WebResourceContext.All);
            webView.CoreWebView2.WebResourceRequested += PreviewResourceRequested;
            webView.CoreWebView2.WebMessageReceived += WebMessageReceived;
            webView.CoreWebView2.NewWindowRequested += (_, e) => { e.Handled = true; if (Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri)) Process.Start(new ProcessStartInfo(uri.ToString()) { UseShellExecute = true }); };
            webView.CoreWebView2.ProcessFailed += (_, e) => MessageBox.Show($"WebView2-Prozessfehler: {e.ProcessFailedKind}", "Docdesign 5", MessageBoxButtons.OK, MessageBoxIcon.Error);
            var word = new WordConversionService(project);
            host = new NativeHostService(project, word, RegisterPreview, PrintHtmlToPdfAsync);
            webView.Source = new Uri("https://app.docdesign.local/index.html");
        }
        catch (Exception ex)
        {
            MessageBox.Show("Docdesign 5 konnte WebView2 nicht initialisieren. Windows 10/11 mit installiertem Microsoft Edge WebView2 Runtime ist erforderlich.\n\n" + ex, "Docdesign 5", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }

    private async void WebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        HostRequest? request = null;
        try
        {
            request = JsonSerializer.Deserialize<HostRequest>(e.WebMessageAsJson, JsonDefaults.Options) ?? throw new InvalidOperationException("Leere Host-Anfrage.");
            if (host is null) throw new InvalidOperationException("Native Host ist noch nicht bereit.");
            object? result = await host.DispatchAsync(request.Method, request.Args);
            PostResponse(new HostResponse { Id = request.Id, Ok = true, Result = result });
        }
        catch (Exception ex)
        {
            PostResponse(new HostResponse { Id = request?.Id ?? "", Ok = false, Error = ex.GetBaseException().Message });
        }
    }

    private void PostResponse(HostResponse response)
    {
        string json = JsonSerializer.Serialize(response, JsonDefaults.Options);
        webView.CoreWebView2?.PostWebMessageAsJson(json);
    }

    private string RegisterPreview(string path, string fileName)
    {
        string id = Guid.NewGuid().ToString("N"); previewFiles[id] = path;
        CleanupSnapshots();
        return $"https://preview.docdesign.local/{id}/{Uri.EscapeDataString(fileName)}";
    }

    private void PreviewResourceRequested(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        const string cors = "Access-Control-Allow-Origin: https://app.docdesign.local\r\nAccess-Control-Allow-Methods: GET, HEAD, OPTIONS\r\nAccess-Control-Allow-Headers: Range\r\nAccess-Control-Expose-Headers: Accept-Ranges, Content-Length, Content-Range\r\n";
        try
        {
            var uri = new Uri(e.Request.Uri); string id = uri.AbsolutePath.Trim('/').Split('/')[0];
            if (!previewFiles.TryGetValue(id, out var path) || !File.Exists(path))
            {
                e.Response = webView.CoreWebView2.Environment.CreateWebResourceResponse(new MemoryStream("Nicht gefunden"u8.ToArray()), 404, "Not Found", cors + "Content-Type: text/plain; charset=utf-8\r\nCache-Control: no-store"); return;
            }
            string method = e.Request.Method.ToUpperInvariant();
            if (method == "OPTIONS")
            {
                e.Response = webView.CoreWebView2.Environment.CreateWebResourceResponse(new MemoryStream(), 204, "No Content", cors + "Cache-Control: no-store\r\n");
                return;
            }
            if (method is not ("GET" or "HEAD"))
            {
                e.Response = webView.CoreWebView2.Environment.CreateWebResourceResponse(new MemoryStream(), 405, "Method Not Allowed", cors + "Allow: GET, HEAD, OPTIONS\r\n");
                return;
            }

            long fileLength = new FileInfo(path).Length;
            string rangeHeader = "";
            try { rangeHeader = e.Request.Headers.GetHeader("Range") ?? ""; } catch { }
            if (!string.IsNullOrWhiteSpace(rangeHeader))
            {
                if (!TryParseByteRange(rangeHeader, fileLength, out long start, out long end))
                {
                    e.Response = webView.CoreWebView2.Environment.CreateWebResourceResponse(new MemoryStream(), 416, "Range Not Satisfiable", cors + $"Content-Range: bytes */{fileLength}\r\nCache-Control: no-store\r\n");
                    return;
                }
                long count = end - start + 1;
                Stream content = method == "HEAD" ? new MemoryStream() : new FileRangeStream(path, start, count);
                string headers = cors + $"Content-Type: application/pdf\r\nContent-Length: {count}\r\nContent-Range: bytes {start}-{end}/{fileLength}\r\nAccept-Ranges: bytes\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n";
                e.Response = webView.CoreWebView2.Environment.CreateWebResourceResponse(content, 206, "Partial Content", headers);
                return;
            }

            Stream fullContent = method == "HEAD" ? new MemoryStream() : new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1024 * 256, FileOptions.SequentialScan);
            e.Response = webView.CoreWebView2.Environment.CreateWebResourceResponse(fullContent, 200, "OK", cors + $"Content-Type: application/pdf\r\nContent-Length: {fileLength}\r\nCache-Control: no-store\r\nAccept-Ranges: bytes\r\nX-Content-Type-Options: nosniff\r\n");
        }
        catch (Exception ex)
        {
            e.Response = webView.CoreWebView2.Environment.CreateWebResourceResponse(new MemoryStream(System.Text.Encoding.UTF8.GetBytes(ex.Message)), 500, "Error", cors + "Content-Type: text/plain; charset=utf-8\r\nCache-Control: no-store");
        }
    }

    private static bool TryParseByteRange(string value, long length, out long start, out long end)
    {
        start = end = 0;
        if (length <= 0 || !value.StartsWith("bytes=", StringComparison.OrdinalIgnoreCase)) return false;
        string spec = value[6..].Trim();
        if (spec.Length == 0 || spec.Contains(',')) return false;
        int dash = spec.IndexOf('-');
        if (dash < 0) return false;
        string left = spec[..dash].Trim(), right = spec[(dash + 1)..].Trim();
        if (left.Length == 0)
        {
            if (!long.TryParse(right, out long suffixLength) || suffixLength <= 0) return false;
            suffixLength = Math.Min(suffixLength, length);
            start = length - suffixLength; end = length - 1; return true;
        }
        if (!long.TryParse(left, out start) || start < 0 || start >= length) return false;
        if (right.Length == 0) end = length - 1;
        else if (!long.TryParse(right, out end) || end < start) return false;
        end = Math.Min(end, length - 1);
        return true;
    }

    private sealed class FileRangeStream : Stream
    {
        private readonly FileStream file;
        private readonly long start;
        private readonly long length;
        private long position;

        internal FileRangeStream(string path, long start, long length)
        {
            file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1024 * 256, FileOptions.RandomAccess);
            this.start = start; file.Position = start; this.length = length;
        }

        public override bool CanRead => true;
        public override bool CanSeek => true;
        public override bool CanWrite => false;
        public override long Length => length;
        public override long Position { get => position; set => Seek(value, SeekOrigin.Begin); }
        public override void Flush() { }
        public override int Read(byte[] buffer, int offset, int count)
        {
            int wanted = (int)Math.Min(count, length - position);
            if (wanted <= 0) return 0;
            int read = file.Read(buffer, offset, wanted); position += read; return read;
        }
        public override int Read(Span<byte> buffer)
        {
            int wanted = (int)Math.Min(buffer.Length, length - position);
            if (wanted <= 0) return 0;
            int read = file.Read(buffer[..wanted]); position += read; return read;
        }
        public override long Seek(long offset, SeekOrigin origin)
        {
            long target = origin switch { SeekOrigin.Begin => offset, SeekOrigin.Current => position + offset, SeekOrigin.End => length + offset, _ => throw new ArgumentOutOfRangeException(nameof(origin)) };
            if (target < 0 || target > length) throw new IOException("Ungültige Position im PDF-Bytebereich.");
            file.Position = start + target; position = target; return position;
        }
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
        protected override void Dispose(bool disposing) { if (disposing) file.Dispose(); base.Dispose(disposing); }
    }

    private async Task<string> PrintHtmlToPdfAsync(string htmlPath)
    {
        string output = Path.Combine(Path.GetDirectoryName(htmlPath)!, "imported.pdf");
        var hidden = new WebView2 { Visible = false, Size = new Size(1024, 768) };
        Controls.Add(hidden);
        try
        {
            await hidden.EnsureCoreWebView2Async(webView.CoreWebView2.Environment);
            var tcs = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            void Complete(object? _, CoreWebView2NavigationCompletedEventArgs args) { if (args.IsSuccess) tcs.TrySetResult(true); else tcs.TrySetException(new InvalidOperationException($"HTML-Navigation fehlgeschlagen: {args.WebErrorStatus}")); }
            hidden.CoreWebView2.NavigationCompleted += Complete;
            hidden.Source = new Uri(Path.GetFullPath(htmlPath));
            await tcs.Task;
            hidden.CoreWebView2.NavigationCompleted -= Complete;
            bool ok = await hidden.CoreWebView2.PrintToPdfAsync(output);
            if (!ok || !File.Exists(output)) throw new InvalidOperationException("OneNote-HTML konnte nicht als PDF gedruckt werden.");
            return output;
        }
        finally { Controls.Remove(hidden); hidden.Dispose(); }
    }

    private static void CleanupSnapshots()
    {
        string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Docdesign5", "pdf-snapshots");
        if (!Directory.Exists(root)) return;
        foreach (var dir in new DirectoryInfo(root).EnumerateDirectories()) if (dir.LastWriteTimeUtc < DateTime.UtcNow.AddDays(-1)) try { dir.Delete(true); } catch { }
    }
}
