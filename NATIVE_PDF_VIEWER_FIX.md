# Docdesign 5 – native PDF viewer correction

## Scope

Only the native preview path was changed. Startup/build configuration, report compiler, output generation, project model, and Word-to-PDF cache remain unchanged.

## Root cause

The normal preview used an iframe that navigated to a generated `https://preview.docdesign.local/...` URL. The application content-security policy did not permit that cross-origin frame, and relying on the embedded Edge PDF plug-in also provided no controlled demand-loaded rendering path.

## Corrected viewer

- The iframe/Edge PDF plug-in path has been removed.
- The existing bundled PDF.js viewer is now the normal native preview surface, not only the annotation surface.
- The UI permits `connect-src` only to the tokenized `https://preview.docdesign.local` resource origin.
- WebView2 `WebResourceRequested` serves the registered local snapshot directly from the native process.
- No `file://` URL, localhost listener, HTTP server, TCP port, or external browser is used.
- The native response supports `GET`, `HEAD`, `OPTIONS`, CORS, `Accept-Ranges`, and single RFC-style byte ranges with `206 Partial Content` / `Content-Range`.
- PDF.js uses 1 MiB range chunks with streaming and automatic prefetch disabled.
- Only the requested physical page is rendered to the canvas. Navigating to another page cancels an in-progress render and renders the selected page.
- The current physical-page API is used by previous/next, direct page entry, and the existing contents navigation.
- The PDF.js document and range streams are released before a rebuild or project switch, allowing the same PDF to be opened repeatedly.

## Acceptance test performed

A generated 415-page, approximately 7.9 MB PDF was loaded in headless Microsoft Edge through the bundled PDF.js module and a range-capable cross-origin resource endpoint. The test passed:

1. page 1 rendered to a non-empty canvas;
2. navigation `1 → 2 → 100 → 415 → 1` returned and rendered the requested physical page numbers;
3. the exact same PDF URL was destroyed/reloaded and page 1 rendered again;
4. PDF.js changed from its initial probe to 1 MiB `206 Partial Content` range requests;
5. JavaScript produced no page errors.

The host-side C# range handler was statically checked for normal, open-ended, suffix, invalid, and unsatisfiable byte-range cases. Final WebView2/Windows runtime verification remains part of the user's `Build_Docdesign.cmd` rebuild and local acceptance run.
