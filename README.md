# Docdesign 5 - native Windows Source BuildKit

Current product version: **Docdesign 5.3.4**. See `RELEASE_NOTES_5.3.4.md` for the automatic-flow bugfixes, hierarchical chapter activation and optional object comments, and `TECHNISCHE_KOMPATIBILITAETSREFERENZ_5.3.4.md` for the Text/Markdown/HTML/LaTeX profile. The 5.2.8 revision-store recovery and the unchanged illustrated 5.2.0 manual remain included.

Docdesign 5 replaces the former PowerShell/localhost/browser architecture with a single native Windows desktop process based on .NET 10 WinForms and embedded Microsoft Edge WebView2.

## Architecture

- no PowerShell backend
- no localhost or 127.0.0.1
- no random port
- no separately launched Edge window
- direct JavaScript ↔ .NET messaging through WebView2
- self-contained `win-x64` publish configuration
- no administrator rights requested
- existing HTML/CSS/JavaScript UI and PDF compiler retained
- normal full preview compilation on every click
- Word→PDF and the additive LaTeX adapter use isolated persistent caches

See `ARCHITECTURE.md` for details.

The current workspace also includes persistent three-column splitters, collapsible chapters and property sections, and explicit PDF/Word original-size placement. In 1:1 mode, the user chooses between adopting the physical source-page format and explicit clipping on the configured target page; the source is never silently scaled. See `MODULAR_UI_ORIGINAL_SIZE.md`.

## Build on Windows

Prerequisites on the build machine only:

- Windows 10/11 x64
- .NET SDK 10.0.404 x64 installed at `C:\Program Files\dotnet\sdk\10.0.404`
- no Visual Studio or Visual Studio Code is required
- internet/NuGet access for Microsoft.Web.WebView2

The project uses `Microsoft.Web.WebView2` 1.0.4314.35. Because the NuGet package contributes both WinForms and WPF control references, the project removes the unused WPF reference before assembly resolution. No old WPF DLL or manual package `HintPath` is used.

Easiest option (double-click from the extracted BuildKit root):

```text
Build_Docdesign.cmd
```

The script checks Windows x64 and the exact .NET SDK 10.0.404 installation, runs NuGet restore, publishes `Release` as self-contained `win-x64`, verifies key output files and writes the portable folder to:

```text
Fertig_Docdesign_5.3.4
```

The entire folder must be copied to the target PC, not only `Docdesign.exe`.

Alternative developer workflow:

```powershell
.\build\Build_Windows_SelfContained.ps1
.\build\Verify-And-Package.ps1
```

`Build_Docdesign.cmd` first publishes under `publish\win-x64`, then mirrors the complete portable set to `Fertig_Docdesign_5.3.4` beside the build script. `Docdesign.exe` is at that folder's top level. The alternative verification workflow writes `artifacts\Docdesign_5.3.4_Windows_Portable_win-x64_net10.0.404.zip`.

The target user's PC does not require a separate .NET installation because publishing is self-contained. WebView2 Evergreen Runtime remains required and is normally installed with current Microsoft Edge/Windows.

## Important build status

No .NET SDK or C# compiler is available in the current Linux build environment, and all official SDK/NuGet binary download endpoints were blocked with HTTP 403. Therefore this deliverable contains the source and reproducible build/verification workflow, but does **not** claim to contain an executed or validated Windows EXE.

See `BUILD_STATUS.md`, `FEATURE_MATRIX.md` and `TEST_REPORT.md`.
