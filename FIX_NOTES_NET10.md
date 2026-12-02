# Docdesign 5 – .NET 10 build correction

## Addressed compiler error CS9007

`ProjectService.CreateDefault()` no longer uses an interpolated raw string for the large default JSON document. The JSON is parsed from a non-interpolated raw literal, then `projectName` and `date` are assigned through `JsonObject`. This removes the ambiguous consecutive-brace parsing that caused CS9007 while preserving proper JSON escaping for dynamic values.

## Addressed WindowsBase/WebView2 reference conflict

- `Microsoft.Web.WebView2` is updated from `1.0.3537.50` to stable `1.0.4314.35`.
- The application remains a WinForms-only project (`UseWindowsForms=true`, `UseWPF=false`).
- A project target removes the unused package-injected `Microsoft.Web.WebView2.Wpf` reference before `ResolveAssemblyReferences`.
- The WinForms and Core WebView2 references continue to come from the NuGet package.
- No legacy net5.0 WPF DLL, copied package assembly, manual `HintPath`, or direct `WindowsBase` reference is used.

## Clean restore

`Build_Docdesign.cmd` deletes stale `Docdesign5\obj` and `Docdesign5\bin` directories, then runs restore with `--force-evaluate` before publishing self-contained for `win-x64`. This ensures that the updated package and reference assets are reevaluated on the next double-click build.

## Environment limitation

The BuildKit is statically validated in the supplied Linux environment. That environment has no .NET SDK, Windows reference packs, WebView2 runtime, or Windows execution environment, so the final Windows restore/publish and runtime launch must be performed by double-clicking `Build_Docdesign.cmd` on the Windows x64 machine with SDK 10.0.404.

## Native PDF preview follow-up

The subsequent native preview correction is documented in `NATIVE_PDF_VIEWER_FIX.md`. It replaces the blocked Edge PDF iframe with the bundled demand-loaded PDF.js canvas viewer and a range-capable WebView2 resource response. The compiler and Word cache were not changed.
