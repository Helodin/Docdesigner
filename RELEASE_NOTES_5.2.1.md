# Docdesign 5.2.1 - PDF.js RenderTask cancellation bugfix

Docdesign 5.2.1 is a focused bugfix release based on the final 5.2.0 source tree. No feature, compiler, revision-data or native-host behavior was added or changed.

## Fixed symptom

Large-document preview activity could show fatal dialogs such as:

- `Vorschau fehlgeschlagen - Rendering cancelled, page 84`
- `Vorschau fehlgeschlagen - Rendering cancelled, page 109`

The messages were expected PDF.js cancellation results caused by lazy-page eviction, zoom/view-mode changes, F5/reload, preview replacement or revision changes. PDF.js does not always expose these results only as a `RenderingCancelledException`; some builds surface the message form `Rendering cancelled, page N`.

## Viewer lifecycle correction

Only `Docdesign5/ui/annotation_viewer.mjs` was functionally changed:

- Recognize `RenderingCancelledException`, `AbortException`, `Rendering cancelled, page N`, `Rendering canceled, page N` and render-task cancellation messages as expected cancellation outcomes.
- Suppress those outcomes when the render request or document generation is stale.
- Continue to emit concrete preview errors for genuine PDF page/load/render failures.
- Serialize forced rerenders per page so two PDF.js RenderTasks never write to the same canvas concurrently.
- Cancel and await the previous task before resizing/reusing/removing its canvas.
- Guard per-page task-map cleanup with record/token identity so an older finally block cannot remove a newer task.
- Disconnect IntersectionObserver, stop animation-frame scroll work, cancel/await all page tasks and clear queues before replacing the PDFDocumentProxy.
- Invalidate older document loads with a document-load serial before F5, unload or revision-preview replacement.
- Retain lazy virtualization and the maximum of 12 rendered pages for 400+ page documents.

## Acceptance

A real bundled PDF.js/WebView2-equivalent browser test uses a generated 420-page PDF and verifies:

- rapid navigation through pages 84, 109, 330, 401 and 419;
- repeated F5-style unload/load cycles;
- repeated revision-0/A URL generations;
- zoom changes and overlapping resize requests;
- continuous single, continuous double, paged double and paged single modes;
- distant contents-style navigation;
- zero expected-cancellation preview-error events;
- zero same-canvas/multiple-render conflicts;
- a connected, non-white current-page canvas;
- maximum 12 retained rendered pages;
- a truly malformed PDF still produces one concrete preview error;
- successful recovery and rendering after the true error.

The complete project regression suite and protected-core checks are also run before packaging.

## Unchanged protected core

Byte-identical to the final 5.2.0 release:

- native host and project/file/Word/image services;
- `browser_compiler.js`;
- `revision_manager.js`;
- PDF.js library and worker;
- pdf-lib;
- source-navigation parser;
- revision data model and stored revision format.

## Version / build

- Product version: `5.2.1`
- Assembly/file version: `5.2.1.0`
- Output folder: `Fertig_Docdesign_5.2.1`
- Required build SDK: `.NET SDK 10.0.404 x64`
- The bundled illustrated 5.2.0 manual remains valid because 5.2.1 changes only the internal preview cancellation lifecycle.
