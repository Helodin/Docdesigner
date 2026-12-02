# Docdesign 5.0.1

## Versioning

- Product/version shown in the UI: `5.0.1`.
- .NET package version: `5.0.1`.
- Assembly/FileVersion: `5.0.1.0`.
- Build diagnostics write product, assembly/file version, SDK, target, date, and SDK path to `BUILD_INFO.txt`.
- Portable output folder: `Fertig\Docdesign_5.0.1_Windows_Portable_win-x64_net10.0.404`.

## UI zoom

The header provides `−`, `UI n%`, `+`, and a direct selector for 90%, 100%, 110%, 125%, and 150%. The default is 100%. The selection is stored in local storage and restored at startup. PDF output geometry is not modified; the PDF.js backing canvas compensates for the UI scale to retain display quality.

## Continuous PDF viewer

- Default mode: `Fortlaufend scrollen`.
- All physical pages have lightweight placeholders, but only visible and nearby pages are rendered.
- At most 12 page canvases are retained; distant canvases are released.
- Scrolling updates the current-page control.
- Previous/next, direct page input, and contents navigation scroll to the requested physical page.
- `Einzelseite` remains available. Annotation editing temporarily uses the single-page surface for the current physical page and returns to the prior continuous/single preference when closed.
- The existing PDF.js + WebView2 range-resource path is retained. No iframe, Edge PDF plug-in, localhost listener, or TCP server is used.

## Front matter toggles

`Deckblatt` and `Inhaltsverzeichnis` are fixed, selectable rows at the start of the report tree. Both are enabled by default.

- Disabling the cover removes its page and its own bookmark while preserving all project/cover data.
- Disabling the visible TOC removes its pages and own bookmark; chapter/document bookmarks remain.
- Multi-selection and the common `In Bericht aufnehmen` control can toggle both together.

## Rich text pages

Manual text pages support `Text`, `Markdown`, and safe `HTML` modes. The unmodified source is saved in the project. A sanitized live preview is shown.

Markdown supports headings, bold/italic, lists, tables, links, rules, block quotes, inline code, and fenced code blocks. HTML supports the corresponding semantic elements and a restricted style set for colors, backgrounds, borders, spacing, alignment, font sizes, decoration, and tables.

Scripts, iframes, embedded objects, forms, event handlers, CSS URLs/imports/expressions, and external image loads are removed. Data images and application-local assets are accepted by the sanitizer. The PDF renderer uses the same sanitized semantic model and flows content across pages.

## Chapter headings

Chapters and subchapters now separate:

- `Im Inhaltsverzeichnis anzeigen / als Lesezeichen`;
- `Überschrift im Bericht anzeigen`;
- `Neue Seite beginnen`;
- `Mit folgendem Element zusammenhalten`.

New chapters default to TOC/bookmark enabled, visible report heading enabled, no forced new page, and keep-with-next enabled. Visible headings consume real flow space and use level-dependent gbd styling. Hidden structure headings may remain in the TOC/bookmarks and target the following actual content position.

## F5

F5 is globally intercepted and invokes `Vorschau aktualisieren (F5)` instead of reloading WebView2. Active form/text values are committed first. If a build is already running, one refresh is queued; repeated F5 presses do not start parallel builds.

## Imported source PDF bookmarks

PDF and Word-derived PDF objects now expose `Quell-Lesezeichen übernehmen`, enabled by default, plus a depth selector for all levels or only the first 1–5 levels.

- Existing nested source outlines retain title, order, and hierarchy beneath the respective document bookmark.
- Relative source-page destinations are mapped to the physical pages of the combined report after cover, visible TOC, revision pages, preceding documents, and long-page segmentation.
- Direct internal destination arrays and safe internal named destinations are supported.
- Only local `GoTo` actions are accepted. URI, remote-GoTo, launch, JavaScript, and other external/action bookmarks are discarded.
- Word-generated PDFs follow the same extraction path after Word export/cache preparation.
- Imported source bookmarks remain separate from the visible table of contents and never create visible report headings.
- Preview and final report use the same imported outline model and mapped targets.

## Retained 5.0 features

Persistent splitters, collapsible chapter/property sections, explicit original-size 1:1 placement, explicit clipping, title/header/footer overlays, Word cache, native startup, and the secure WebView2/PDF.js viewer remain in place.
