# Docdesign 5 - native Windows architecture

## Process model

Docdesign 5 is a single Windows desktop process:

- .NET 10 WinForms host (`Docdesign.exe`)
- embedded Microsoft Edge WebView2 control
- existing HTML/CSS/JavaScript UI mapped through `SetVirtualHostNameToFolderMapping`
- direct `window.chrome.webview.postMessage` request/response protocol

There is no PowerShell backend, no `server.ps1`, no localhost listener, no `127.0.0.1`, no random TCP port and no separately started Edge app-mode window.

## Host protocol

`ui/bridge.js` sends `{ id, method, args }` to the .NET host. The host replies with `{ id, ok, result, error }` by `PostWebMessageAsJson`.

Binary PDF input/output is chunked for stability:

- file reads: `fileInfo` + repeated `fileChunk` calls
- report writes: `beginOutput` + repeated `appendOutputChunk` + `finishOutput`

Images returned by the host are normalized to PNG. Generated preview PDFs are exposed only inside WebView2 through `WebResourceRequested` at the virtual resource origin `https://preview.docdesign.local`. This is not an HTTP server; the response stream is supplied directly by the native process. The handler supports byte-range responses, and the bundled PDF.js viewer renders only the selected physical page to a canvas.

## Core services

- `ProjectService`: project selection, persistent last-project setting, recursive source scan, `bericht.yaml` JSON persistence and path confinement.
- `WordConversionService`: STA Word COM automation, read-only open, `ExportAsFixedFormat(path, 17)`, persistent source metadata/SHA-256 cache and atomic cache replacement.
- `NativeHostService`: dialogs, clipboard, native filesystem, atomic output, snapshots, Explorer/external files, revisions, OneNote import and UI host operations.
- `MainForm`: WebView2 initialization, virtual UI host, web-message dispatch, preview resource streams and hidden WebView2 HTML-to-PDF print for OneNote.

## Preview and PDF generation

Every preview click performs a normal compilation. No preview fingerprint, fast path or preview reuse layer is present. Only Word conversion has a persistent cache.

The JavaScript PDF compiler remains responsible for layout, cover, TOC, internal links, bookmarks, page formats, object boxes, frames, crop, annotations and final metadata. The resulting PDF is transferred in chunks to .NET, atomically installed under `Ausgabe`, copied to a unique preview snapshot and exposed to bundled PDF.js through demand-loaded byte ranges. No `file://` URL, localhost listener, TCP port, or Edge PDF iframe is used.

## Deployment

The project targets `net10.0-windows10.0.19041.0` and publishes `win-x64 --self-contained true`. The publish contains the .NET runtime, so the target PC does not need a separate .NET installation. The WebView2 Evergreen Runtime is still required; it is normally present with current Windows 10/11 and Microsoft Edge.

The application manifest requests `asInvoker`; no administrator rights are requested.
