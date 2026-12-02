using System.Collections.Concurrent;
using System.Diagnostics;
using System.Drawing.Text;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Docdesign5.Services;

/// <summary>
/// Small, additive adapter around an already local TeX engine. Rendering never
/// downloads packages and never enables shell escape. The adapter deliberately
/// accepts body/fragments only; Docdesign remains a code input, not a TeX IDE.
/// </summary>
internal sealed partial class LatexRenderService
{
    internal const string ProfileVersion = "Docdesign-LaTeX-1.0 / 5.3.2";
    private readonly ProjectService project;
    private readonly ConcurrentDictionary<string, SemaphoreSlim> cacheLocks = new(StringComparer.OrdinalIgnoreCase);
    private readonly SemaphoreSlim capabilityLock = new(1, 1);
    private JsonObject? testedCapabilities;

    private sealed record EngineInfo(string Path, string Name, string Version);
    private sealed record ProcessResult(int ExitCode, string Output, bool TimedOut);
    private sealed record GeneratedLatexDocument(string Text, int UserStartLine, int UserEndLine, string[] UserLines);
    private sealed record LatexDiagnostic(int? GeneratedLine, string Message, string Excerpt);

    private static readonly (string Name, string TestBody)[] PackageTests =
    [
        ("amsmath", @"\begin{align} a&=b+c\\ x&=\frac{1}{2} \end{align}"),
        ("amssymb", @"\[\mathbb{R}\;\nexists\;\square\]"),
        ("mathtools", @"\[a\coloneqq b\qquad\mathclap{x+y}\]"),
        ("physics", @"\[\qty(\dv{x^2}{x})=2x\]"),
        ("siunitx", @"\[q=\SI{25}{\kilo\newton\per\metre}\]"),
        ("xcolor", @"\textcolor{blue}{Docdesign}"),
        ("graphicx", @"\resizebox{25mm}{!}{Docdesign}"),
        ("tikz", @"\begin{tikzpicture}[>=Stealth]\draw[very thick](0,0)--(6,0);\draw(0,0)--(-.3,-.5)--(.3,-.5)--cycle;\draw(6,0)--(5.7,-.5)--(6.3,-.5)--cycle;\foreach \x in {0,.5,...,6}\draw[blue,->](\x,1)--(\x,.1);\draw[red,->](0,-1)--(0,-.1)node[left]{$R_A$};\draw[red,->](6,-1)--(6,-.1)node[right]{$R_B$};\draw[purple,thick](0,-1.4)..controls(1.5,-2.1)and(4.5,-2.1)..(6,-1.4)node[midway,below]{Biegelinie};\node[above]at(3,1){$q$};\node[below]at(0,-.5){Festlager};\node[below]at(6,-.5){Loslager};\end{tikzpicture}"),
        ("pgfplots", @"\begin{tikzpicture}\begin{axis}[width=4cm,height=3cm]\addplot coordinates{(0,0)(1,1)};\end{axis}\end{tikzpicture}")
    ];

    internal LatexRenderService(ProjectService project) => this.project = project;

    internal JsonObject ListFonts()
    {
        var names = new SortedSet<string>(StringComparer.CurrentCultureIgnoreCase);
        try
        {
            using var collection = new InstalledFontCollection();
            foreach (var family in collection.Families) names.Add(family.Name);
        }
        catch { }
        var array = new JsonArray();
        foreach (string name in names) array.Add(name);
        var requested = new JsonObject();
        foreach (string name in new[] { "Computer Modern", "Latin Modern Roman", "Latin Modern Math", "New Computer Modern", "CMU Serif" })
            requested[name] = names.Contains(name);
        return new JsonObject { ["fonts"] = array, ["mathFamilies"] = requested, ["count"] = names.Count };
    }

    internal async Task<JsonObject> GetCapabilitiesAsync(bool runTests)
    {
        await capabilityLock.WaitAsync();
        try
        {
            if (runTests && testedCapabilities is not null) return (JsonObject)testedCapabilities.DeepClone();
            EngineInfo? engine = FindEngine();
            var packages = new JsonObject();
            foreach (var package in PackageTests) packages[package.Name] = new JsonObject
            {
                ["status"] = "not-tested",
                ["label"] = "Nicht getestet",
                ["detail"] = engine is null ? "Keine lokale TeX-Engine gefunden." : "Laufzeitprüfung noch nicht ausgeführt."
            };
            var result = new JsonObject
            {
                ["profileVersion"] = ProfileVersion,
                ["engineAvailable"] = engine is not null,
                ["engine"] = engine?.Name ?? "nicht gefunden",
                ["engineVersion"] = engine?.Version ?? "",
                ["enginePath"] = engine?.Path ?? "",
                ["offlineOnly"] = true,
                ["shellEscape"] = false,
                ["packages"] = packages,
                ["tested"] = false,
                ["testedAtUtc"] = null
            };
            if (!runTests || engine is null) return result;

            string root = CreateWorkDirectory("capabilities");
            try
            {
                foreach (var package in PackageTests)
                {
                    string work = Path.Combine(root, package.Name); Directory.CreateDirectory(work);
                    GeneratedLatexDocument tex = BuildDocument(package.TestBody, [package.Name]);
                    File.WriteAllText(Path.Combine(work, "input.tex"), tex.Text, new UTF8Encoding(false));
                    ProcessResult check = await RunEngineAsync(engine, work, 45);
                    bool ok = check.ExitCode == 0 && File.Exists(Path.Combine(work, "input.pdf"));
                    packages[package.Name] = new JsonObject
                    {
                        ["status"] = ok ? "fully" : "not-supported",
                        ["label"] = ok ? "Vollständig" : "Nicht unterstützt",
                        ["detail"] = ok ? "Mit der aktuell erkannten lokalen Engine kompiliert." : FirstDiagnostic(check.Output)
                    };
                }
                var enabled = PackageTests.Where(package => packages[package.Name]?["status"]?.GetValue<string>() == "fully").Select(package => package.Name).ToArray();
                string combinedWork = Path.Combine(root, "combined-profile"); Directory.CreateDirectory(combinedWork);
                string combinedBody = @"\[\frac{a_1+b^2}{\sqrt{c}}+\int_0^Lx^2\,dx=\sum_{i=1}^{n}i^2,\quad A=\begin{bmatrix}1&2\\3&4\end{bmatrix},\quad\alpha+\beta\leq\Omega\]";
                File.WriteAllText(Path.Combine(combinedWork, "input.tex"), BuildDocument(combinedBody, enabled).Text, new UTF8Encoding(false));
                ProcessResult combined = await RunEngineAsync(engine, combinedWork, 60);
                bool profileOk = combined.ExitCode == 0 && File.Exists(Path.Combine(combinedWork, "input.pdf"));
                result["profileStatus"] = profileOk ? "fully" : "not-supported";
                result["profileDiagnostic"] = profileOk ? "Kombiniertes Mathematikprofil erfolgreich kompiliert." : FirstDiagnostic(combined.Output);
            }
            finally { TryDeleteDirectory(root); }
            result["tested"] = true;
            result["testedAtUtc"] = DateTime.UtcNow.ToString("O");
            testedCapabilities = (JsonObject)result.DeepClone();
            return result;
        }
        finally { capabilityLock.Release(); }
    }

    internal async Task<JsonObject> RenderAsync(JsonObject args)
    {
        string code = args["code"]?.GetValue<string>() ?? "";
        if (string.IsNullOrWhiteSpace(code)) throw new InvalidOperationException("Der LaTeX-Code ist leer.");
        ValidateSource(code);
        JsonObject capabilities = await GetCapabilitiesAsync(true);
        if (capabilities["engineAvailable"]?.GetValue<bool>() != true)
            throw new InvalidOperationException("Keine lokale LaTeX-Engine gefunden. Installiere TeX Live oder MiKTeX mit pdflatex/lualatex und führe die Laufzeitprüfung erneut aus.");
        if (capabilities["profileStatus"]?.GetValue<string>() != "fully")
            throw new InvalidOperationException("Das kombinierte lokale LaTeX-Mathematikprofil ist nicht funktionsfähig. " + (capabilities["profileDiagnostic"]?.GetValue<string>() ?? "Prüfe die installierten Pakete."));
        EngineInfo engine = FindEngine() ?? throw new InvalidOperationException("Die zuvor erkannte LaTeX-Engine ist nicht mehr verfügbar.");
        var supported = new List<string>();
        if (capabilities["packages"] is JsonObject packages)
            foreach (var package in PackageTests)
                if (packages[package.Name]?["status"]?.GetValue<string>() == "fully") supported.Add(package.Name);

        GeneratedLatexDocument generated = BuildDocument(code, supported);
        string document = generated.Text;
        string options = args["options"]?.ToJsonString() ?? "{}";
        string cacheKey = Sha256Hex(ProfileVersion + "\n" + engine.Version + "\n" + string.Join(',', supported) + "\n" + options + "\n" + document);
        string cacheDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Docdesign5", "latex-cache");
        Directory.CreateDirectory(cacheDir);
        string cachePdf = Path.Combine(cacheDir, cacheKey + ".pdf");
        SemaphoreSlim gate = cacheLocks.GetOrAdd(cacheKey, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync();
        try
        {
            if (File.Exists(cachePdf)) return RenderResult(File.ReadAllBytes(cachePdf), engine, capabilities, true);
            string work = CreateWorkDirectory("render");
            try
            {
                CopyAllowedAssets(work);
                File.WriteAllText(Path.Combine(work, "input.tex"), document, new UTF8Encoding(false));
                ProcessResult result = await RunEngineAsync(engine, work, 60);
                string outputPdf = Path.Combine(work, "input.pdf");
                if (result.TimedOut) throw new InvalidOperationException("LaTeX-Kompilierung nach 60 Sekunden abgebrochen. Prüfe Schleifen und sehr komplexe TikZ-Grafiken.");
                if (result.ExitCode != 0 || !File.Exists(outputPdf)) throw new InvalidOperationException(FormatCompileFailure(result.Output, generated));
                byte[] bytes = File.ReadAllBytes(outputPdf);
                AtomicWrite(cachePdf, bytes);
                CleanupCache(cacheDir, 250);
                return RenderResult(bytes, engine, capabilities, false);
            }
            finally { TryDeleteDirectory(work); }
        }
        finally { gate.Release(); }
    }

    private static JsonObject RenderResult(byte[] bytes, EngineInfo engine, JsonObject capabilities, bool cacheHit) => new()
    {
        ["base64"] = Convert.ToBase64String(bytes), ["byteLength"] = bytes.Length, ["cacheHit"] = cacheHit,
        ["engine"] = engine.Name, ["engineVersion"] = engine.Version, ["profileVersion"] = ProfileVersion,
        ["capabilities"] = capabilities.DeepClone()
    };

    private static GeneratedLatexDocument BuildDocument(string body, IEnumerable<string> packages)
    {
        var builder = new StringBuilder();
        builder.AppendLine(@"\documentclass[10pt]{article}");
        foreach (string package in packages.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            if (package == "pgfplots") { builder.AppendLine(@"\usepackage{pgfplots}"); builder.AppendLine(@"\pgfplotsset{compat=1.18}"); }
            else { builder.AppendLine($@"\usepackage{{{package}}}"); if (package == "tikz") builder.AppendLine(@"\usetikzlibrary{arrows.meta,patterns,calc,decorations.pathreplacing}"); }
        }
        builder.AppendLine(@"\pagestyle{empty}");
        builder.AppendLine(@"\errorcontextlines=999");
        // All wrapper dimensions are fixed A4-safe values far below TeX's
        // maximum dimension. User code is appended byte-for-byte; Docdesign
        // does not multiply TikZ coordinates or px/mm/pt values.
        builder.AppendLine(@"\setlength{\parindent}{0pt}");
        builder.AppendLine(@"\setlength{\oddsidemargin}{-13mm}");
        builder.AppendLine(@"\setlength{\topmargin}{-20mm}");
        builder.AppendLine(@"\setlength{\textwidth}{186mm}");
        builder.AppendLine(@"\setlength{\textheight}{273mm}");
        builder.AppendLine(@"\begin{document}");
        builder.AppendLine(@"% DOCDESIGN_USER_CODE_BEGIN");
        int userStartLine = CountLines(builder.ToString()) + 1;
        string normalizedBody = body.Replace("\r\n", "\n").Replace('\r', '\n');
        string[] userLines = normalizedBody.Split('\n');
        builder.Append(normalizedBody);
        if (!normalizedBody.EndsWith('\n')) builder.AppendLine();
        int userEndLine = userStartLine + Math.Max(0, userLines.Length - 1);
        builder.AppendLine(@"% DOCDESIGN_USER_CODE_END");
        builder.AppendLine(@"\end{document}");
        return new GeneratedLatexDocument(builder.ToString(), userStartLine, userEndLine, userLines);
    }

    private void CopyAllowedAssets(string work)
    {
        foreach (string relative in new[] { "assets", ".Docdesign/assets" })
        {
            string source = Path.Combine(project.ProjectRoot, relative.Replace('/', Path.DirectorySeparatorChar));
            if (!Directory.Exists(source)) continue;
            string destination = Path.Combine(work, "assets"); Directory.CreateDirectory(destination);
            CopyDirectory(source, destination);
        }
    }

    private static void CopyDirectory(string source, string destination)
    {
        foreach (string file in Directory.EnumerateFiles(source))
        {
            string ext = Path.GetExtension(file).ToLowerInvariant();
            if (ext is not (".png" or ".jpg" or ".jpeg" or ".pdf")) continue;
            File.Copy(file, Path.Combine(destination, Path.GetFileName(file)), true);
        }
        foreach (string directory in Directory.EnumerateDirectories(source))
        {
            string name = Path.GetFileName(directory); if (name.StartsWith('.')) continue;
            string target = Path.Combine(destination, name); Directory.CreateDirectory(target); CopyDirectory(directory, target);
        }
    }

    private static void ValidateSource(string code)
    {
        (string Pattern, string Label)[] forbidden =
        [
            (@"\\documentclass\b", @"\documentclass"), (@"\\begin\s*\{document\}", @"\begin{document}"), (@"\\end\s*\{document\}", @"\end{document}"),
            (@"\\usepackage\b", @"\usepackage"), (@"\\input\b", @"\input"), (@"\\include(?!graphics)\b", @"\include"), (@"\\write18\b", @"\write18"),
            (@"\\immediate\b", @"\immediate"), (@"\\openin\b", @"\openin"), (@"\\openout\b", @"\openout"), (@"\\read\b", @"\read"), (@"\\write\b", @"\write"), (@"\\catcode\b", @"\catcode")
        ];
        foreach (var token in forbidden)
            if (Regex.IsMatch(code, token.Pattern, RegexOptions.IgnoreCase))
                throw new InvalidOperationException($"Nicht zulässiger LaTeX-Befehl: {token.Label}. Füge nur Dokumentinhalt ein; Präambel und Pakete verwaltet Docdesign.");
        foreach (Match match in IncludeGraphicsRegex().Matches(code))
        {
            string path = match.Groups[1].Value.Trim().Replace('\\', '/');
            if (path.StartsWith('/') || path.Contains(':') || path.Contains("..") || !path.StartsWith("assets/", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException($"Nicht zulässiger Bildpfad „{path}“. Erlaubt sind nur relative Pfade unter assets/.");
        }
    }

    [GeneratedRegex(@"\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}", RegexOptions.IgnoreCase)]
    private static partial Regex IncludeGraphicsRegex();

    private static EngineInfo? FindEngine()
    {
        var candidates = new List<string>();
        string? configured = Environment.GetEnvironmentVariable("DOCDESIGN_LATEX_ENGINE"); if (!string.IsNullOrWhiteSpace(configured)) candidates.Add(configured);
        string baseDir = AppContext.BaseDirectory;
        candidates.Add(Path.Combine(baseDir, "runtime", "latex", "bin", "windows", "pdflatex.exe"));
        candidates.Add(Path.Combine(baseDir, "runtime", "latex", "bin", "windows", "lualatex.exe"));
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        candidates.Add(Path.Combine(local, "Programs", "MiKTeX", "miktex", "bin", "x64", "pdflatex.exe"));
        for (int year = DateTime.UtcNow.Year + 1; year >= 2020; year--) candidates.Add($@"C:\texlive\{year}\bin\windows\pdflatex.exe");
        foreach (string directory in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries))
        {
            candidates.Add(Path.Combine(directory.Trim('"'), OperatingSystem.IsWindows() ? "pdflatex.exe" : "pdflatex"));
            candidates.Add(Path.Combine(directory.Trim('"'), OperatingSystem.IsWindows() ? "lualatex.exe" : "lualatex"));
        }
        foreach (string path in candidates.Distinct(StringComparer.OrdinalIgnoreCase))
        {
            try
            {
                if (!File.Exists(path)) continue;
                string name = Path.GetFileNameWithoutExtension(path).ToLowerInvariant();
                var psi = new ProcessStartInfo(path, "--version") { UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true, CreateNoWindow = true };
                using var process = Process.Start(psi); if (process is null) continue;
                string version = process.StandardOutput.ReadLine() ?? name; if (!process.WaitForExit(5000)) { process.Kill(true); continue; }
                return new EngineInfo(Path.GetFullPath(path), name, version.Trim());
            }
            catch { }
        }
        return null;
    }

    private static async Task<ProcessResult> RunEngineAsync(EngineInfo engine, string work, int timeoutSeconds)
    {
        string args = "-interaction=nonstopmode -halt-on-error -file-line-error -no-shell-escape -output-directory=. input.tex";
        var psi = new ProcessStartInfo(engine.Path, args)
        {
            WorkingDirectory = work, UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true,
            CreateNoWindow = true, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
        };
        psi.Environment["openin_any"] = "p"; psi.Environment["openout_any"] = "p"; psi.Environment["shell_escape"] = "f";
        psi.Environment["MIKTEX_ENABLE_INSTALLER"] = "0"; psi.Environment["MIKTEX_NO_INSTALL"] = "1";
        psi.Environment["TEXMFOUTPUT"] = work; psi.Environment["SOURCE_DATE_EPOCH"] = "1704067200";
        using var process = new Process { StartInfo = psi };
        process.Start();
        Task<string> stdout = process.StandardOutput.ReadToEndAsync(), stderr = process.StandardError.ReadToEndAsync();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(timeoutSeconds));
        bool timedOut = false;
        try { await process.WaitForExitAsync(cts.Token); }
        catch (OperationCanceledException) { timedOut = true; try { process.Kill(true); } catch { } }
        string output = (await stdout) + "\n" + (await stderr);
        string log = Path.Combine(work, "input.log"); if (File.Exists(log)) output += "\n" + File.ReadAllText(log);
        return new ProcessResult(timedOut ? -1 : process.ExitCode, output, timedOut);
    }

    private static int CountLines(string value) => value.Count(character => character == '\n');

    private static LatexDiagnostic ParseDiagnostic(string output)
    {
        string normalized = output.Replace("\r", "");
        Match location = Regex.Match(normalized, @"(?:^|\n)(?:\.\/)?input\.tex:(?<line>\d+):\s*(?<message>[^\n]+)", RegexOptions.IgnoreCase);
        if (location.Success)
        {
            int line = int.Parse(location.Groups["line"].Value);
            string message = location.Groups["message"].Value.Trim();
            string[] lines = normalized.Split('\n');
            int index = Array.FindIndex(lines, item => item.Contains($"input.tex:{line}:", StringComparison.OrdinalIgnoreCase));
            string excerpt = index >= 0 ? string.Join("\n", lines.Skip(index).Take(4).Where(item => !string.IsNullOrWhiteSpace(item))) : message;
            return new LatexDiagnostic(line, message, excerpt);
        }
        Match bang = Regex.Match(normalized, @"(?:^|\n)!\s*(?<message>[^\n]+)");
        if (bang.Success) return new LatexDiagnostic(null, bang.Groups["message"].Value.Trim(), bang.Value.Trim());
        string fallback = normalized.Split('\n', StringSplitOptions.RemoveEmptyEntries)
            .FirstOrDefault(value => value.Contains("Error", StringComparison.OrdinalIgnoreCase) || value.Contains("not found", StringComparison.OrdinalIgnoreCase))
            ?? "Keine PDF-Ausgabe. Details stehen im LaTeX-Compilerprotokoll.";
        return new LatexDiagnostic(null, fallback.Trim(), fallback.Trim());
    }

    private static string FormatCompileFailure(string output, GeneratedLatexDocument generated)
    {
        LatexDiagnostic diagnostic = ParseDiagnostic(output);
        var message = new StringBuilder("LaTeX-Kompilierung fehlgeschlagen.\n");
        if (diagnostic.GeneratedLine is int generatedLine && generatedLine >= generated.UserStartLine && generatedLine <= generated.UserEndLine)
        {
            int userLine = generatedLine - generated.UserStartLine + 1;
            string source = userLine >= 1 && userLine <= generated.UserLines.Length ? generated.UserLines[userLine - 1].TrimEnd() : "";
            message.AppendLine("Ursache: Fehler im Benutzer-LaTeX/TikZ-Code.");
            message.AppendLine($"Benutzerzeile {userLine} (generierte Wrapperzeile {generatedLine}): {diagnostic.Message}");
            if (!string.IsNullOrWhiteSpace(source)) message.AppendLine($"> {source}");
            if (diagnostic.Message.Contains("Dimension too large", StringComparison.OrdinalIgnoreCase))
            {
                message.AppendLine("Hinweis: TeX/PGF hat eine physische Abmessung oberhalb seines Grenzwerts berechnet. Prüfe besonders TikZ-Koordinaten in mm (z. B. 6000 ohne kleine x-/y-Einheit), Skalierungsfaktoren, Divisionen durch sehr kleine Werte und berechnete Biegelinien. Verwende normalisierte Zeichnungskoordinaten mit einer expliziten kleinen Einheit, z. B. x=1cm und einen Modellbereich 0 bis 6.");
            }
        }
        else if (diagnostic.GeneratedLine is int wrapperLine)
        {
            message.AppendLine("Ursache: Fehler im von Docdesign erzeugten LaTeX-Wrapper/Renderingpfad.");
            message.AppendLine($"Wrapperzeile {wrapperLine}: {diagnostic.Message}");
        }
        else
        {
            message.AppendLine("Ursache konnte keiner konkreten Benutzer- oder Wrapperzeile zugeordnet werden.");
            message.AppendLine(diagnostic.Message);
        }
        if (!string.IsNullOrWhiteSpace(diagnostic.Excerpt) && !diagnostic.Excerpt.Equals(diagnostic.Message, StringComparison.Ordinal))
        {
            message.AppendLine("LaTeX-Diagnose:");
            message.AppendLine(diagnostic.Excerpt);
        }
        return message.ToString().TrimEnd();
    }

    private static string FirstDiagnostic(string output)
    {
        LatexDiagnostic diagnostic = ParseDiagnostic(output);
        return diagnostic.GeneratedLine is int line ? $"Zeile {line}: {diagnostic.Message}" : diagnostic.Message;
    }

    private static string CreateWorkDirectory(string kind)
    {
        string path = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Docdesign5", "latex-work", kind + "-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(path); return path;
    }

    private static void AtomicWrite(string path, byte[] bytes)
    {
        string temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp"; File.WriteAllBytes(temp, bytes); File.Move(temp, path, true);
    }

    private static void CleanupCache(string directory, int maximumFiles)
    {
        try
        {
            foreach (var file in new DirectoryInfo(directory).EnumerateFiles("*.pdf").OrderByDescending(file => file.LastAccessTimeUtc).Skip(maximumFiles)) file.Delete();
        }
        catch { }
    }

    private static void TryDeleteDirectory(string path) { try { if (Directory.Exists(path)) Directory.Delete(path, true); } catch { } }
    private static string Sha256Hex(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value))).ToLowerInvariant();
}
