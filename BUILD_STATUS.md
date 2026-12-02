# Build status

## Current status

The native Docdesign 5 source migration now targets .NET 10 and SDK 10.0.404, but a self-contained executable was **not built in this Linux session**.

The first external Windows run confirmed that SDK selection and NuGet restore work. That run exposed CS9007 in the default-project JSON literal and an unused WebView2 WPF reference that caused MSB3277. This corrected BuildKit removes the raw-string interpolation, updates WebView2 to 1.0.4314.35, filters the unused WPF control reference, and forces a clean asset reevaluation before the next publish.

Concrete blocker:

- no `dotnet` SDK or C# compiler exists in the Linux container;
- attempts to download the official .NET SDK from `dot.net`, `builds.dotnet.microsoft.com`, `dotnetcli.azureedge.net`, `dotnetcli.blob.core.windows.net`, NuGet and GitHub returned HTTP 403 through the environment's package/network policy;
- no .NET 10 SDK/runtime or WebView2 NuGet package was found in the user's available Microsoft 365 files.

Because compilation could not be performed, this package is named **Source BuildKit**, not **Windows Portable**, and no unbuilt source archive is misrepresented as a working executable.

## Required release gate

Before naming an artifact `Docdesign_5.3.4_Windows_Portable_win-x64_net10.0.404.zip`, all of the following must pass on Windows:

1. SDK `10.0.404` selected through `global.json` and `dotnet --version`
2. `dotnet restore`
3. `dotnet publish -c Release -r win-x64 --self-contained true`
4. `build\Verify-And-Package.ps1`
5. direct `Docdesign.exe` start without admin rights from a OneDrive path containing spaces
6. 10 repeated screenshot previews
7. 10 repeated PDF previews
8. 10 repeated DOCX previews with a real Word-cache hit after the first conversion
9. final-report output and clickable printed TOC verification
10. OneNote local fallback test
11. package hash and ZIP integrity verification
12. page-range acceptance for all pages, 2–5, 3–3, first/last page, invalid bounds, DOCX cache conversion, source outlines/links/annotations and revision switching
13. automatic-flow acceptance for 10 small objects, 2 × 50 %, 3 × 33 %, mixed object heights, remaining height, forced row/page, A4/A3, multi-page block/individual modes, F5 and save/reopen
14. visible heading/title/comment reservation with 50 %, remaining height and mixed rows; chapter/subchapter deactivate/reactivate; empty/multiline comments before PDF/image/text

The included GitHub Actions workflow performs steps 1-4 and produces the candidate artifact. Steps 5-10 still require Windows acceptance with the generated artifact.

## 5.3.3 source-build note

The automatic page-flow implementation, migration rules and browser PDF compiler are covered by deterministic JavaScript and Python tests in this BuildKit. The Linux session cannot execute the Windows-only .NET/WebView2 publish, Word COM conversion or interactive native-viewer checks; therefore the deliverable remains a Source BuildKit and the Windows gate above is mandatory before calling it a Portable build.

## 5.3.4 source-build note

The 5.3.4 regressions are covered by deterministic compiler and UI-model tests, including F5/final geometry equality and existing 100+ bookmark/link/annotation fixtures. The Windows-only publish, Word COM and interactive native PDF-viewer checks remain mandatory release gates.


## 5.3.2 source-build note

The 5.3.2 LaTeX adapter is source-complete and covered by static/JavaScript/Python tests, but no Windows EXE was produced in this Linux environment because the required .NET SDK 10.0.404 compiler is unavailable. A local TeX engine is intentionally detected and tested on the target Windows machine; unsupported or untested packages remain labelled accordingly. Do not describe the Source BuildKit as a prebuilt or universally package-complete TeX runtime.
