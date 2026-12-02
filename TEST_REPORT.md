# Docdesign 5 - test report

Test date: 17 November 2026 (corrected BuildKit after first Windows publish attempt)

## Static architecture checks

- project target: `net10.0-windows10.0.19041.0`
- `UseWindowsForms=true`
- `win-x64`, self-contained publish settings
- WebView2 package reference `1.0.4314.35` and native WinForms `WebView2` control
- WinForms-only asset filtering removes the unused package-injected WPF control before assembly reference resolution; no legacy WPF DLL or manual `HintPath` is used
- native PDF preview uses bundled PDF.js on a canvas and a WebView2 `WebResourceRequested` byte-range endpoint; the Edge PDF iframe path is removed
- UI virtual-host mapping, WebMessageReceived and PostWebMessageAsJson
- `asInvoker` application manifest
- no PowerShell/backend script in the Docdesign 5 source tree
- no localhost, 127.0.0.1, TcpListener or HttpListener in application source
- no `/api/` calls in the direct bridge/OneNote module
- no preview fast-path/fingerprint module

## UI/compiler host-protocol tests

The migrated UI and PDF compiler were executed in Chromium with a mocked `window.chrome.webview` implementing the exact request/response contract.

Thirty normal preview builds completed:

| Active source | Runs | Host source operations | Output transfers | Browser errors |
|---|---:|---:|---:|---:|
| Screenshot/PNG | 10 | 10 `imagePngBytes` | 10 chunked outputs | 0 |
| Local PDF | 10 | 10 `fileInfo` + 10 `fileChunk` | 10 chunked outputs | 0 |
| DOCX/cache PDF | 10 | 10 `convertWord`, 10 chunked cache-PDF reads | 10 chunked outputs | 0 |

No HTTP API call was used; the test protocol used only WebView2-style messages. The JavaScript compiler created a new PDF on every click. No preview acceleration was present.

## Source and packaging validation possible in this environment

- JavaScript syntax passed for bridge, app, browser compiler, annotation viewer and OneNote module.
- C# source brace/string/comment structure was checked.
- project XML and application manifest parse successfully.
- the default-project JSON raw literal parses successfully without interpolation; dynamic project name/date values are assigned through `JsonObject` after parsing.
- binary transfer protocol uses bounded chunks in both directions.
- core source hashes are recorded in `CORE_FREEZE_SHA256.txt`.

## Native PDF viewer acceptance

A generated 415-page PDF (approximately 7.9 MB) was opened with the bundled PDF.js viewer in headless Microsoft Edge. Page 1 rendered to a non-empty canvas; navigation `1 → 2 → 100 → 415 → 1` succeeded; the same PDF URL was destroyed and opened again; and the viewer used 1 MiB partial-content range responses after its initial probe. No browser page errors occurred. The Windows host range handler and CSP/CORS configuration were also statically validated. See `NATIVE_PDF_VIEWER_FIX.md`.

## Modular UI and original-size acceptance

- Both splitters were pointer-dragged, keyboard-clamped to their minimum widths, reloaded, and verified to retain their widths.
- A nested chapter tree was collapsed and reloaded; descendants remained hidden and the collapsed heading ID was present in saved project state.
- The page-layout property section was collapsed and restored from local storage.
- A PDF object saved `scaleMode=original` and explicit `originalOverflow=clip` through the UI.
- A 700 × 1000 pt source PDF remained 700 × 1000 pt in expand mode. In clip mode, the A4 page remained A4 while the embedded source XObject remained 700 × 1000 pt and was centered with negative offsets rather than scaled.
- Content stream order was checked: source page first, object-title overlay second, corporate header/footer overlay last.
- Preview and final outputs had identical raster hashes for expanded and clipped original-size tests.
- Protected build, native host, WebView2/PDF.js viewer, project/output services, and Word-cache hashes remained unchanged.

See `MODULAR_UI_ORIGINAL_SIZE.md`.

## Docdesign 5.0.1 acceptance

- UI zoom 90%, 100%, 125%, and 150% was selected, visually reported, persisted, and restored after reload.
- F5 from an active Markdown textarea triggered preview rather than WebView2 navigation; current source was preserved; repeated F5 during a build produced one queued refresh and no parallel build.
- A 415-page, multi-megabyte PDF opened in continuous mode with 415 lightweight slots and no more than 12 retained canvases. Direct navigation to page 100 and back to page 1 succeeded; the same PDF reopened; partial-content range requests remained active.
- Cover/TOC rows were enabled by default, multi-selected, disabled/re-enabled, and persisted without losing project data. Page counts and PDF outline titles confirmed that only each front-matter item and its own bookmark were removed; chapter bookmarks remained.
- Markdown and safe HTML live previews were validated. Scripts, iframes, and external images were removed. Markdown headings, emphasis, lists, tables, links, rules, and code rendered across multiple PDF pages with preview/final raster parity.
- Visible and hidden chapter headings, new-page, keep-with-next, actual TOC targets, report-space ordering, and preview/final raster parity were validated.
- Prior splitter/collapse/original-size tests and native host/service/PDF.js library hashes remained valid.

See `RELEASE_NOTES_5.0.1.md`.

## Source-outline acceptance

- A three-page PDF with nested levels, duplicate titles, a safe named destination, and an unsafe external URI action was merged together with cover, visible TOC, preceding content, and a second Word-derived PDF.
- Imported bookmarks were grouped beneath their respective document bookmarks, preserving hierarchy/order and avoiding cross-document title collisions.
- Physical destinations were verified after all front-matter and preceding-document offsets: source pages 1/2/3 mapped to the document's actual combined-report pages.
- The Word-derived PDF used the same extraction path and respected a configured maximum source depth of one.
- Disabling source-bookmark import removed only that document's imported children while preserving the document's normal bookmark.
- The unsafe URI action was absent; the safe internal named destination remained.
- Preview and final PDF outline title/level/page tuples were identical.

## Docdesign 5.0.2 extended acceptance

- Branding was regenerated from the uploaded official red gbd source silhouette; pixel comparison confirmed the white negative wordmark region is the scaled source mask without redrawn geometry. Flat black, larger `docs`, protection-space gap, exact RGB 177/5/8 corner, and 16–256 px icons were checked.
- Build-script inspection confirmed self-contained publish to staging, complete `robocopy /MIR` to root-level `Fertig_Docdesign_5.0.2`, and top-level `Docdesign.exe` verification.
- Both office profiles, project-only overrides, cover office block, company register/VAT placeholders, PDF metadata source, and preview/final parity were tested.
- The project-contact matrix persisted fixed/custom rows, cell/row/column output switches, and rendered an aligned cover table.
- Central report-document-number conflict migration, immediate project/naming synchronization, explicit naming override, filename preview, placeholders, and PDF metadata were tested.
- Cover on + one-page TOC produced pages 1/2/3; cover on + two-page TOC put content on page 4; cover off made the first generated page page 1. Optional visible cover number and default hidden cover number were verified.
- Manual outline jumps (`6`, `7.3`) continued automatic siblings as `7`, `7.4`; tree, report headings, TOC and bookmarks agreed; duplicate numbers were highlighted/confirmable without reordering.
- Continuous/paged single/double viewer modes, cover-solo pairing, mixed A4/A3 spreads, direct page 100 navigation, bounded lazy canvases, persistent mode, and independent PDF zoom/Ctrl+wheel isolation were tested with 415 pages.

## Tests not executable in this Linux environment

The environment has no .NET SDK and outbound Microsoft/NuGet binary downloads return HTTP 403. It also has no Windows, WebView2 runtime or Microsoft Word COM. Therefore these claims are intentionally not made:

- successful `dotnet restore` or C# compilation
- successful self-contained `win-x64` publish
- actual Windows process startup
- real WebView2 preview rendering in the .NET host
- actual Microsoft Word automation/cache hit
- signed or SmartScreen-trusted EXE

`Build_Windows_SelfContained.cmd`, `Build_Windows_SelfContained.ps1` and a `windows-latest` GitHub Actions workflow are included to produce and verify the portable output in a suitable Windows/.NET build environment.

## Docdesign 5.0.3 participant-layout regression

- Static compiler inspection confirms that no participant table-header rectangle or header-label text is drawn.
- The section title is drawn in the existing gbd red and followed by an explicit title-size-plus-7-point gap before the first row.
- Role and company lines are wrapped separately; all wrapped role lines use the bold font and company lines use the regular font.
- Optional contact columns, row/cell output switches, borders, saved contact values, and automatic-cover-only scope remain unchanged.
- JavaScript syntax checks and a generated automatic-cover PDF smoke test pass in the Linux test harness. Native Windows/WebView2 execution remains subject to the release gate below.

## Docdesign 5.0.3 office-block alignment regression

- Generated automatic covers were tested in A4 portrait, A3 portrait, and custom 360 x 240 mm landscape formats.
- Extracted PDF text coordinates confirmed that the office lines terminate at the dynamically calculated right layout edge within the renderer's sub-point text-metric tolerance.
- An intentionally overlong no-space e-mail value was hard-wrapped inside the office block; no extracted text line crossed the right grid or the calculated left block boundary.
- A4 was rendered at 200 dpi and visually inspected for logo/block separation, right alignment, clipping, and page-edge overflow.
- Preview and final PDFs were rendered and pixel-compared for all three formats: zero changed pages and 0.0% changed pixels.
- The native WinForms/WebView2 host, project/output services, PDF.js viewer files, annotation viewer, and Word conversion/cache were not changed.


## Docdesign 5.0.4 source navigation and recent-projects regression

Test date: 17 November 2026

- Reproduced the previous merge behavior with a three-page source PDF: nested source bookmarks survived, but both an internal page link and an HTTPS link disappeared after page embedding.
- The corrected compiler produced three physical output pages, retained the document parent plus all three nested source bookmarks, remapped the page-1 internal link to physical output page 3, and retained the safe HTTPS link.
- A `javascript:` URI in the same source fixture was discarded.
- Link-enabled and annotation-stripped versions rendered identically in Poppler at 160 dpi: 0 changed pages and 0.0% changed pixels on all three pages.
- Word export is configured with `WdExportCreateHeadingBookmarks = 1`; the Word cache format was advanced to version 2 so already cached PDFs created without bookmarks are regenerated once.
- Existing automatic-cover participant-layout and office-alignment smoke tests passed for A4, A3, and 360 x 240 mm custom format in preview/final modes.
- All nine application JavaScript files passed `node --check`; project and manifest XML parsed successfully; 204 literal UI element references resolved to existing HTML IDs.
- Recent-project persistence, missing-path state, removal, native dispatch, bridge methods, compact UI and bounded root scan contract checks passed.
- The current Linux environment has no .NET SDK or C# compiler. Consequently the source BuildKit is statically and behaviorally tested, but a Windows self-contained EXE must still be produced by `Build_Docdesign.cmd` on the documented Windows/.NET 10.0.404 build machine.


## Docdesign 5.0.5 complete source-outline acceptance

Test date: 17 November 2026

### Reproduction against published 5.0.4

The 5.0.4 BuildKit was extracted unchanged and compiled against the new 119-entry fixture. It returned 111 source bookmark states because eight structural nodes without directly resolvable destinations were dropped. More importantly, the Docdesign contents-navigation result contained 0 imported source items and only 2 total items (generated TOC plus document node). This reproduces the user-visible failure shown in the screenshots.

### Corrected 5.0.5 acceptance fixture

- Source: 24 pages, exactly 119 outline items, three hierarchy levels.
- Destination coverage: direct page refs, `/A /GoTo`, legacy named destinations, destination name tree, XYZ, Fit and FitH.
- Eight structural nodes intentionally have no direct destination.
- Final: 25 physical pages and exactly 121 outline items: generated TOC + Docdesign document node + all 119 source items beneath the document.
- Titles/order/levels include Deckblatt, Inhalt, Dokument-Hauptknoten, A Revisionsübersicht, B Vorbemerkungen, 1 Basisobjekte, 1.1 Materialien, 1.2 Querschnitte and 2 Spezielle Objekte.
- Docdesign contents-navigation result contains all 119 imported items and marks them as optional source-bookmark rows.
- Early/middle/late target samples resolve correctly: source pages 1/10/21 become final physical pages 2/11/22 after the generated TOC page.
- Three source internal links plus the generated TOC link are present and point to remapped physical output pages.
- pypdf independently parsed all 121 final outline items and every final destination; qpdf reported no syntax or stream errors.
- A 25-page Poppler render and a link/outline-stripped control differ on 0 pages and 0.0% of pixels.
- The acceptance PDFs are included under `tests/acceptance/` for manual opening in PDF-XChange Editor on Windows.

### Regression and scope protection

- Existing source-navigation, participant-cover and office-alignment tests passed.
- All application/test JavaScript and the new PDF.js navigation module passed syntax checks.
- 205 literal UI ID references resolve to existing HTML elements.
- The native Program/MainForm host, PDF.js engine/worker, annotation viewer, pdf-lib bundle and application manifest remain byte-identical to the 5.0.4 basis.
- PDF-XChange Editor is not available in the Linux build environment, so the included external-viewer fixture is prepared but the PDF-XChange GUI check itself is explicitly not claimed as executed here.


## Docdesign 5.0.6 visible source-bookmark TOC acceptance

Test date: 17 November 2026

- A 24-page source with 119 nested bookmarks was compiled with all source levels visible in the report TOC.
- The existing document row remained the parent; exactly 119 indented source rows followed it.
- The visible TOC flowed across three pages and stabilized after two iterations (initial estimate followed by stable page count).
- Final report length was 27 pages: three TOC pages plus 24 source pages. No visible report-heading/content pages were created by source TOC rows.
- All 120 visible TOC rows (document + 119 source bookmarks) produced link annotations. Every link target was checked against the remapped physical output page.
- Visible/logical labels for all 119 source rows matched the labels of their target report pages.
- Early/middle/late samples moved correctly after the three-page front matter: source pages 1/10/21 target final pages 4/13/24.
- Three imported internal source links also remained correct after the new TOC offset, for 123 internal links total in the acceptance output.
- PDF outlines remained unchanged in substance: 119 imported source outlines beneath the document node, plus generated TOC/document nodes.
- A separate per-document-options test used `Bis Ebene 2` plus two individual exclusions: 33 visible source rows, one TOC page, 25 final pages and all 119 PDF outlines retained.
- Preview and final output had identical page count, TOC model and link count. Poppler render comparison across all 25 pages reported 0 changed pages and 0.0% changed pixels.
- The per-document bookmark catalog is persisted after preview and supports individual include/exclude plus enable-all/disable-all without editing the source PDF.
- All JavaScript/MJS syntax, 5.0.6 version/build metadata, UI IDs, qpdf structure and prior cover/navigation tests passed.


## Docdesign 5.0.7 acceptance

Date: 17 November 2026

### Central data

- `central_project_data_507.js`: central filename `TD99999_LP5_RST_CAL_007_B_Standberechnung LP5`; four legacy conflicts detected and resolved explicitly; central naming components retain no duplicate value.
- `cover_classification_507.js`: generated cover text contains `FB STR`, `DOC TYP INF`, `DOC # 002`, `LP LP4`, `REV 0`; second build contains only the changed central values `RST`, `CAL`, `007`, `LP5`, `B`.
- `contact_centralization_507.js`: normal field output and contact-matrix output read the same role record; row visibility, normal-field visibility and e-mail column remain independently configurable.

### Final pages and source navigation

- `final_page_model_507.js`: 5/5 with one active source, 8/8 after a second source is activated, 10/10 with counted cover/TOC, 10 physical / 9 visible with uncounted cover, and 3/3 after switching active sources.
- No generated visible page number exceeded `{SeitenGesamt}`.
- `pdf_large_outline_119_smoke.js`: 119 nested imported outline items, 119 visible source-TOC rows, 3 TOC pages stabilized after 2 iterations, 9 inactive PDFs excluded, 120 clickable TOC rows and 3 remapped internal source links.
- Early/middle/late sampled source targets remapped to final physical pages 4, 13 and 24.
- Additional runs verified TOC off, uncounted cover and activation of a second document.

### Regression and stable core

- All JavaScript syntax checks passed.
- Existing cover office alignment, participant layout, source navigation, visible source-TOC options and recent-project contract tests passed.
- Byte-identical to 5.0.6: Program/MainForm, ProjectService, WordConversionService, PDF.js, worker, pdf-lib, annotation viewer, source-navigation parser and application manifest.
- NativeHostService change is limited to source open/reveal/relink dispatch and shell/file-dialog helpers; no WebView2, preview, output-transfer or Word-conversion path changed.


## Docdesign 5.0.8 acceptance

Test date: 17 November 2026

### Per-object header/footer model and batch editing

- `tests/object_header_footer_model_508.js`: passed.
- Default mode is `inherit` / **Globale Berichtseinstellung verwenden**.
- Batch switch to `individual` initialized every selected object from the current global detailed header/footer state.
- Batch updates for `headerEnabled` and `footerEnabled` reached all selected source/report objects.
- JSON round-trip retained `headerFooterOverride`; returning to global mode removed the override.

### PDF rendering matrix

- `tests/object_header_footer_508.js`: passed with a two-page PDF source.
- Global/inherit: 2 header overlays and 2 footer overlays.
- Individual both on: 2 header overlays and 2 footer overlays.
- Individual header only: 2 header overlays and 0 footer overlays.
- Individual footer only: 0 header overlays and 2 footer overlays.
- Individual both off: 0 header overlays and 0 footer overlays.
- All six generated variants retained 2 source pages and both source markers.
- In original-size 1:1 mode every page-map region stayed exactly width 1 / height 1: no source scaling and no header/footer space deduction.
- Preview/final text, placement and rendered first-page PNG were identical for **both off**; render SHA-256: `bb19d2ee225a1e60bd6ece33d719d187f4d09acbc2b433c92649635887763b9f`.

### Full 5.0.7 regression

All existing tests passed after the 5.0.8 change:

- central project/document/contact data and migration conflicts;
- cover classification and office/participant alignment;
- active-only final page model (5 → 8 → 3 pages, counted and non-counted cover cases);
- 119 nested source bookmarks, visible source TOC and 123 internal links;
- source PDF internal/external navigation;
- visible source-TOC depth/exclusion options and preview/final parity;
- Recent Projects contract and UI ID integrity (223 referenced IDs);
- source opening/reveal/relink contract (16 acceptance markers).

### Stable-core verification

The SHA-256 values of `Program.cs`, `MainForm.cs`, all three native services, PDF.js/worker, annotation viewer, pdf-lib, source-navigation parser and app manifest are byte-identical to the published 5.0.7 BuildKit.

### Build limitation

The Linux verification container does not contain the .NET SDK (`dotnet-not-installed`). Therefore JavaScript/compiler/PDF regression tests and static package verification were executed here; the Windows self-contained EXE must be produced with the included `Build_Docdesign.cmd` on Windows using .NET SDK 10.0.404, as in prior releases.


## Docdesign 5.0.9 acceptance

Test date: 17 November 2026

### Hierarchy and persistence

- `tests/drag_drop_hierarchy_509.js`: passed.
- Verified single moves, chapter subtree moves, subchapter plus child, document into chapter, document out of chapter, multi-selection block and disabled source.
- Invalid chapter-to-own-descendant move was rejected.
- Cover/TOC IDs were rejected as targets by the persisted source model.
- JSON round-trip retained order, levels and the 5.0.8 `headerFooterOverride` value.

### UI/WebView2 drag contract

- `tests/drag_drop_ui_contract_509.py`: 15 markers passed.
- Source rows and explicit handles remain draggable except fixed frontmatter.
- Dragstart sets Docdesign and plain-text payloads and `dropEffect=move`.
- No checkbox `pointerdown`/`mousedown` cancellation was introduced.
- Click selection and dedicated `dblclick` source-open/chapter-toggle dispatch coexist with drag.
- CSS contains distinct before/after/inside drop indicators.

### PDF, DOCX, image and inactive-object output order

- `tests/drag_drop_pdf_order_509.js`: passed.
- Final hierarchy: `Nachweise` → DOCX → linked PDF → inactive PDF; then `Hauptquellen` → image.
- Navigation/bookmark order, visible TOC order and physical page order followed the persisted hierarchy.
- The inactive PDF was not compiled.
- DOCX text preceded PDF text; image remained last in the physical source order.
- The moved PDF's internal link was remapped from final page 3 to final page 4.
- Final visible page total: 5.
- Preview and final PDF returned identical navigation, page map and page total.
- PDF, simulated Word→PDF conversion, PNG image, disabled object, nested headings, multi-selection and 5.0.8 header/footer data were all present in the case.

### Full regression

All 5.0.8 object-header/footer tests and all existing 5.0.7 central-data, cover, page-model, 119-bookmark, source-link, visible-source-TOC, Recent Projects and source-opening tests passed. The source-opening acceptance contract was updated only to accept the dedicated `dblclick` handler introduced to keep click, double-click and drag independent.

### Stable-core verification

The native host/services, PDF viewer libraries, source-navigation parser, PDF compiler and app manifest remain byte-identical to the published 5.0.8 BuildKit. Only `app.js`, `styles.css` and `index.html` changed for the drag-and-drop fix; bridge/project changes are version-only.

### Build limitation

The Linux verification container has no .NET SDK. The included Windows scripts build the self-contained `win-x64` application with .NET SDK 10.0.404, as in 5.0.8.


## Docdesign 5.1.0 acceptance - PDF annotations and image documents

Executed in the Linux validation environment on 2026-11-17:

- 20 JavaScript/Python regression and contract tests passed.
- Source annotation fixture: 3 pages with sizes 300 x 420 pt, 500 x 300 pt (rotated 90 degrees), and 260 x 520 pt.
- Preserved non-Link annotation subtypes: Text, Popup, FreeText, Highlight, Underline, StrikeOut, Squiggly, Square, Circle, Line/OpenArrow, Ink, Stamp.
- Popup body, parent comment, FreeText contents and Stamp comment survived extraction/remapping.
- Preserve mode kept all 12 non-Link annotations; preview-only mode kept 12 in preview and 0 in final; disabled mode kept 0.
- One external Link remained in the established link pipeline and was neither duplicated nor dropped.
- 10 fixture annotations without `/AP` were reported and received discreet fallback markers; the Stamp `/AP` Form XObject was deep-copied.
- `qpdf --check` reported no syntax or stream encoding errors for annotation and generated-image PDFs.
- `pdfinfo` reported 3 pages and 13 total annotations (12 supported source annotations plus one Link) in the preserved fixture.
- Dual-renderer check completed with pdftoppm and pdfium for all 3 pages; both rendered every page. Renderer-specific synthesized annotation appearances produced expected pixel differences.
- Generated image PDF: one A4 page, original 1024 x 1024 RGB/8-bit PNG embedded losslessly (Flate image, no JPEG encoding).
- Visual render inspection confirmed rotated source-page content remained rotated and annotation locations stayed on the corresponding physical page.

Windows build limitation: no .NET SDK/C# compiler is installed in this Linux container. The native `ImageDocumentService.cs` and dispatch integration were therefore checked by static contracts, but the self-contained Windows EXE must be built with the supplied .NET SDK 10.0.404 workflow on Windows.


## Docdesign 5.1.1 acceptance - multi-selection and bidirectional navigation

Executed in the Linux validation environment on 2026-11-17:

- 23 JavaScript/Python tests passed, including the complete 5.1.0 annotation/image-document suite and all earlier 5.0.7-5.0.10 regressions.
- Reproduced root cause: the 5.1.0 pointer sorter changed `selectedIds` and set pointer capture during `pointerdown`, before Ctrl-/Shift-click selection could run.
- DOM/pointer/keyboard test proved Ctrl+click add/remove, stable Shift range across chapter/subchapter/children, movable-only Ctrl+A, selected-block drag and unselected-single drag.
- Checkbox, collapse chevron, double-click and context-menu paths retained existing multi-selection.
- Mixed values were detected; explicit batch changes were applied to title visibility, TOC, paper and header/footer settings while unchanged titles and orientations remained intact.
- Multi-drag structure survived JSON restart/F5 round-trip; the existing PDF order test again verified preview/final parity, TOC order, bookmark order and remapped internal links.
- Bidirectional navigation fixture compiled 8 physical pages containing cover, TOC, chapter, 2-page PDF, 2-page Word source, a disabled source and two image objects on one page.
- `objectMap`/`objectPageSpans` contained cover, TOC, chapter, PDF, Word and both image objects; the disabled object was absent.
- Bounding-box hit testing distinguished the two objects sharing a page; background fallback selected a primary page object.
- Imported source bookmark resolved to its parent PDF object and parent chapter path.
- F5 intent restored the second physical page of the selected multi-page PDF; a disabled selected object fell forward to the next active image object with an explanatory reason.
- Cover and TOC mapped to protected frontmatter ObjectIds.
- Static UI audit found 361 unique HTML IDs, 242 directly referenced IDs, no missing IDs and no duplicates.
- Native host/services, image-document service, PDF.js, worker, pdf-lib, `annotation_viewer.mjs` and `source_navigation.mjs` remained byte-identical to the packaged 5.1.0 baseline.

Windows build limitation remains unchanged: this Linux container has no .NET Windows SDK/C# compiler. The self-contained Windows executable must be produced with the supplied .NET SDK 10.0.404 build workflow.
- Post-suite PDF validation: `qpdf --check` passed for all 36 generated PDFs; the reordered multi-source F5 preview and final PDF were byte-identical (5 pages).


## Docdesign 5.1.2 acceptance – visible page numbering

Automated tests added:

- `tests/page_numbering_model_512.js`: global/chapter inheritance, explicit global bypass, individual override, prefix/suffix formatting and JSON round-trip.
- `tests/visible_page_numbering_512.js`: backward-compatible continuous numbering, chapter `3`/`4`, manual chapter `6`, individual suffix `A`, next object global, custom `RevB-` format, disabled source, cover/TOC on, uncounted cover, preview/final parity and physical source-link parity.
- `tests/page_numbering_ui_contract_512.py`: required global/object controls, placeholder guidance and version metadata.

Large-source regression remains covered by `tests/pdf_large_outline_119_smoke.js`: 119 source outline items, 120 clickable TOC rows, three imported internal links (123 internal links total), multi-page TOC stabilization and physical-target validation.

The complete JavaScript/Python regression suite passes in the Linux verification environment. Windows self-contained publish is intentionally delegated to `Build_Docdesign.cmd` because the required Windows .NET SDK 10.0.404/WebView2 publish toolchain is not present in this container.

Verification result for the packaged 5.1.2 source tree: **26/26 automated tests passed** (19 JavaScript PDF/model tests and 7 Python UI/native contract tests). The generated chapter-mode preview and final PDFs were byte-identical in the acceptance fixture; extracted labels were `3-1`, `3-2`, `3-3`, `4-1`, `4-2`, `6-1A`, `6-2A`, `6-3`, while physical placeholders remained `1/8` through `8/8`.


## Docdesign 5.2.0 acceptance - revision management and manual

- Complete automated regression: **29/29 passed**.
- Revision algorithm: 0/A/B sequence, stable page slots, changed/additional/removed pages, reserved removed labels, mandatory descriptions and historical cutoff.
- Compiler integration: revision-overview frontmatter, document/page fingerprints, revision labels with physical navigation unchanged.
- End-to-end fixture: changed + new + removed + multipage sources; source outline, internal source link and source annotation retained.
- Existing 119-outline/123-link fixture and all 5.0.7-5.1.2 regressions passed.
- Protected core contract: 11 native/viewer/parser files byte-identical to the packaged 5.1.2 baseline.
- Full package run created 48 PDFs; every file passed `qpdf --check`.
- Illustrated manual: 27 pages, nine annotated final-UI screenshots, 66 outline items, embedded Unicode fonts, no near-blank rendered pages and clean `qpdf --check`.
- Windows runtime publish remains unexecuted in Linux; use the supplied .NET SDK 10.0.404 Windows build workflow.


## Docdesign 5.2.1 acceptance - viewer RenderTask cancellation

- Real PDF.js browser stress fixture: **420 pages** with dense vector/text content.
- Rapid navigation included the reported pages 84 and 109 plus pages 330, 401 and 419.
- Repeated F5-style unload/load and revision-0/A URL-generation replacement completed without expected-cancellation error events.
- Concurrent zoom, resize, continuous/paged and single/double-mode transitions completed with zero same-canvas conflicts.
- Current-page canvas remained connected, non-empty and visibly rendered; lazy retention stayed below the 12-page limit.
- Malformed PDF produced a concrete non-cancellation preview error and the viewer recovered on the next valid load.
- The native host, project/file/Word/image services, PDF compiler and revision data engine remained byte-identical to 5.2.0.


## Docdesign 5.2.2 acceptance - structure click to preview

- Fixture includes cover, visible TOC, revision overview, a visible chapter, a chapter without visible heading, a two-page PDF, a two-page DOCX, a source sub-bookmark and a disabled source.
- Simple click resolves through physical `objectPageSpans`/`objectMap`; it never derives the target from visible revision labels.
- Frontmatter pages, visible heading position, hidden-heading first child and first pages of PDF/DOCX are asserted.
- F5 continues to restore the second relative PDF page.
- Ctrl/Shift selection and drag-handle/control clicks are asserted not to navigate; drag-and-drop still succeeds.
- Source bookmark and preview bounding-box reverse navigation remain intact.
- Native host, PDF.js viewer/renderer, compiler and revision data core remain byte-identical to 5.2.1.


## Docdesign 5.2.3 acceptance – source page selection

Automated regression result: **34 passed, 0 failed**.

New acceptance fixtures:

- `tests/source_page_range_523.js`
  - six-page PDF; all pages; range 2–4; single page 3–3; first and last page;
  - rejects 0, end > total and from > to;
  - 120 source bookmarks, 105 valid internal links, excluded-source and excluded-target links, safe external link;
  - included/excluded PDF annotations;
  - DOCX path through complete Word conversion/cache result before selection;
  - disabled object isolation;
  - revision fingerprints and original `sourceIndex` values.
- `tests/source_page_range_ui_contract_523.py`
  - property controls, total-page display, validation markers, version 5.2.3 and unchanged 5.2.0 manual.

Measured range fixture result:

- total source pages: 6
- selected pages: 2, 3, 4
- physical output pages: 3
- included source bookmarks: 60
- included/remapped links: 106
- included source annotations: 1
- all pages restored after switching back: 6

All pre-existing JavaScript and Python regressions passed, including large outlines, annotations, revision 0/A/B, visible page numbering, structure-click navigation, multi-selection, drag/drop hierarchy, packaging-path checks and viewer cancellation behavior.

The Linux container has no `dotnet` executable, so no Windows self-contained EXE was produced in this session. The Windows build gate remains `Build_Docdesign.cmd` with SDK 10.0.404.


## Docdesign 5.2.4 acceptance - transactional Revision 0 freeze

- Root-cause contract removes the parented-array reassignment that entered `JsonNode.AssignParent`.
- UI candidate test proves the live project remains open until commit, restores after failure and retries cleanly.
- Transaction fixture injects a project-config commit failure and verifies complete archive/config rollback, then a successful retry.
- Complex freeze fixture compiles Revision 0 twice and then Revision A with cover, TOC, revision overview, 120 source outlines, 105 internal links, PDF annotations, DOCX conversion and source page ranges.
- Generated frontmatter/content pages are copied into fresh target PDF documents; repeated compilation produces no node-parent exception.
- Viewer, compiler, revision manager, Word/image services and user manual remain unchanged from 5.2.3.


## Docdesign 5.2.5 acceptance - historical revisions and editable workspaces

- Revision 0 freezes to an immutable record and immediately produces editable workspace A.
- Workspace A changes cover replacement/path, page range, add/remove and structure order/level.
- Manifest delta returns changed, new, removed and a dedicated report-structure change.
- After descriptions/review, Revision A freezes and editable workspace B is produced.
- Historical snapshots for Revision 0 and A are read-only; returning to workspace B preserves its edit.
- Frozen record values/PDF paths remain unchanged throughout switching.
- UI contract blocks save, rescan and compile while a historical snapshot is shown.
- Explicit thaw is not used anywhere in the normal 0 -> A -> B workflow.
- Existing transactional freeze, node-parent, compile-scope, page-range, link, annotation, viewer, navigation, drag/drop and packaging regressions remain required.


## Docdesign 5.2.6 acceptance - colors, historical correction and numbering

- Fixed palette verified: A `#3B6FB6`, B `#B64A45`, C `#B88900`, D `#3D8B5A`; later codes cycle deterministically.
- Object revision tags and color map survive JSON persistence; unchanged objects retain their prior revision tag.
- Historical removed-object marker resolves the first later removal revision.
- Historical Revision 0 correction keeps a snapshot and separate recovery PDF, marks A/B/C for review and restores normal workspace D.
- Revision labels verified: A `1,2A,2.1A,3`; B `1,2B,2.1A,3`; C `1,2B,2.1C,3`.
- Compiler fixture verifies visible labels while physical indices, TOC target, internal source link and annotation remain correctly remapped.
- Native host, PDF.js viewer, BrowserCompiler and bundled 5.2.0 manual remain byte-identical to 5.2.5.


## Docdesign 5.2.7 acceptance - historical thaw DOM/action

- Browser/WebView2-message harness loads the actually shipped `index.html`, `app.js`, `bridge.js` and CSS.
- Exact inconsistent state (active Revision 0 frozen, persisted revision list empty) is repaired to one visible row before action.
- The top thaw button produces one immediate confirmation, recovery PDF, awaited native `thawRevision` call, correction workspace and editable structure.
- With persisted 0/A/B/C history, per-row thaw actions are executed independently for 0, A and B.
- Later sets A/B/C, B/C and C respectively are marked for review.
- Every successful action writes a `thaw` event; backend response is required before editing is enabled.
- Existing 5.2.6 colors/numbering/remapping and all earlier regression suites remain required.


## Docdesign 5.2.8 acceptance - revision-store migration/recovery

- Real DOM/WebView2-message fixture with active Revision 0 frozen, empty catalog and freeze/thaw/workspace/prepared events for 0/A/B/C.
- With real archive snapshot/metadata/PDF fixtures, 0/A/B/C catalog rows are restored and Revision 0 thaw succeeds.
- Without archive files, no fake record is created; UI reports Recovery required with the expected snapshot/archive path and never calls native thaw.
- Recovery assistant reruns archive discovery without modifying historical data.
- Fresh persisted 0/A/B/C plus archive restart shows four frozen rows; every revision resolves to a snapshot and PDF and remains read-only/thaw-capable.
- Startup creates a next workspace only from the latest validated frozen revision, not from an older selected history view.
- All 5.2.7 thaw, 5.2.6 numbering/color/remapping and earlier freeze/viewer/compiler regressions remain required.


## Docdesign 5.3.0 acceptance – Text object Phase 2

Validation in the available Linux source environment:

- JavaScript syntax checks passed for `app.js`, `bridge.js`, `browser_compiler.js`, `revision_manager.js` and `rich_text.js`.
- 28 JavaScript regression programs passed.
- 20 Python contract/regression programs passed.
- Added 5.3.0 checks cover the four format modes, reordered input UI, compatibility reference, AI-prompt action, native adapter routing, offline/shell restrictions, cache key, vector-PDF import, font enumeration, optional project fields, revision detection for text objects and the unchanged user manual checksum.
- Available TeX Live 2026 Linux validation compiled fractions, indices, integrals, matrices, sums, Greek symbols and colors to PDF and produced an understandable undefined-command failure.
- In the validation environment, `amsmath`, `amssymb`, `xcolor` and `graphicx` were present. `mathtools`, `physics`, `siunitx`, TikZ and PGFPlots were absent and therefore are not claimed as tested here.
- The application performs the authoritative per-package and combined-profile test on the actual Windows target. Its TikZ test includes the Einfeldträger, Festlager/Loslager, distributed load, support reactions and deflection curve. PGFPlots is only admitted after its own test passes.
- C#/.NET publish remains unexecuted in this Linux environment because .NET SDK 10.0.404 is unavailable. The artifact is a Native Source BuildKit, not a prebuilt Windows executable.

The existing `Docdesign_Benutzerhandbuch_5.2.0.pdf` SHA-256 remains `9ff115d7303786479a70bfa412a9dc14f95a9b71deabfd64b1ac426601219113`.


## Docdesign 5.3.1 acceptance – LaTeX `Dimension too large`

- Reproduced the reported compiler form exactly as `./input.tex:296: Dimension too large` with the 5.3.0 generated-wrapper layout.
- Confirmed that the wrapper's own fixed A4 dimensions are `186mm × 273mm` with small margins and do not multiply user coordinates, scales or units.
- Verified generated line 296 maps to user line 286 in the controlled reproducer.
- Verified a deliberately broken wrapper dimension is classified outside the user-code range.
- Verified the 5.3.1 diagnostic source contains separate user-code and wrapper/rendering-path messages, the relevant source line and raw LaTeX excerpt.
- Compiled fractions, indices, integrals, sums, matrices and Greek symbols to a PDF with pdfTeX; the result remains PDF/vector, not a raster conversion.
- Verified the target-runtime TikZ test still contains the reference beam with Festlager, Loslager, distributed load, reactions `R_A`/`R_B` and deflection curve. TikZ is admitted only after this runtime package test passes.
- Full JavaScript and Python regression suites were run after the isolated fix.
- Native host, PDF.js viewer/worker, revision engine, rich-text/Markdown/HTML renderer, project format and manual were not functionally changed.

The unchanged user manual SHA-256 remains `9ff115d7303786479a70bfa412a9dc14f95a9b71deabfd64b1ac426601219113`.


## Docdesign 5.3.2 acceptance – Deckblattobjekte, projektbezogenes Logo und Eigenschaftenpinsel

Datum: 2026-11-18

- `tests/cover_visibility_logo_532.js`: automatische Deckblattobjekte vollständig deaktivierbar; explizit aktivierte Objekte erscheinen in Vorschau und finalem PDF; projektbezogenes Logo wird aus dem gespeicherten Projektasset gelesen; fehlendes Projektlogo fällt ohne Compile-Abbruch auf das Standardlogo zurück; Seitenzahl bleibt unverändert.
- `tests/format_brush_532.js`: Layout/Rahmen/Kopf-Fuß standardmäßig, optionale Titel-/TOC-Sichtbarkeit, sichtbare Seitennummerierung und Bildbeschnitt; Whitelist schützt ObjectId, DocumentId, Quelldatei/-pfad, Titel, Text/Seiteninhalt, Quellseitenzahl, Quell-Lesezeichen und Linkeinstellungen; Bildbeschnitt nur Bild→Bild; inkompatible Gruppen werden gemeldet; Mehrfachziel und Undo geprüft.
- Vollständige JavaScript-Suite: 31/31 bestanden, einschließlich identischer Layoutanwendung in Vorschau und finaler PDF.
- Vollständige Python-Vertrags-/Regression-Suite: 21/21 bestanden.
- Auswahl-/Drag-and-drop-Regression: Strg-/Umschalt-Auswahl, Strg+A, Multi-Drag, Einzel-Drag, Checkbox, Kontextmenü und persistente Reihenfolge bestanden.
- Revisions-/Kernschutz: 11 geschützte Kern-/Viewerdateien byte-identisch zur Freeze-Prüfung, einschließlich `Program.cs`, `MainForm.cs`, `NativeHostService.cs`, `ProjectService.cs`, Word-/Bildservice, Revisionsmanager und PDF-Viewerdateien.
- Benutzerhandbuch unverändert: `Docdesign5/ui/help/Docdesign_Benutzerhandbuch_5.2.0.pdf`.
- JavaScript-Syntaxprüfung für `app.js`, `browser_compiler.js`, `bridge.js` und die neuen 5.3.2-Tests bestanden.
- Windows-Publish konnte in der Linux-Prüfumgebung nicht ausgeführt werden, weil kein `dotnet`-SDK installiert ist. Das BuildKit pinnt weiterhin SDK 10.0.404 und enthält den unveränderten Windows-Build-/Self-contained-Publishpfad für `win-x64`.


## Docdesign 5.3.3 acceptance – automatischer Seitenfluss

### Neue automatische Tests

- `node tests/automatic_page_flow_533.js`
  - 10 kleine Objekte auf einer Seite
  - 2 × 50 % und 3 × 33 % in einer Zeile
  - Text 15 % + PDF 50 % + Bild 25 %
  - Resthöhe, neue Zeile, neue Seite
  - A4/A3-Mischbericht
  - mehrseitige Quelle als Block und im Einzelseitenfluss
  - identische Objektgeometrie in Vorschau und finalem Bericht
  - Legacy-Fallback ohne `layoutMode`
- `python3 tests/automatic_page_flow_ui_contract_533.py`
  - UI-Felder, Persistenzschlüssel, Eigenschaften-Pinsel, Neuprojektstandard, Legacy-Migration und Version

### Regressionsabdeckung

Die bestehende Suite bleibt maßgeblich für Seitenbereiche, 100+ Quell-Lesezeichen und Links, Annotationen, objektbezogene Kopf-/Fußzeilen, F5-Navigation, Revisionsablauf, Eigenschaften-Pinsel und finales physisches Seitenmodell. Der Windows-native Publish und interaktive Viewer-/Word-COM-Test bleiben gemäß `BUILD_STATUS.md` ein Windows-Release-Gate.


### Gesamtlauf 5.3.3

Der vollständige lokale Lauf am 18.11.2026 bestand mit **54 von 54 Tests** (32 JavaScript- und 22 Python-Tests). JavaScript-Syntaxprüfung für `app.js`, `browser_compiler.js` und `bridge.js` sowie die HTML-Parserprüfung bestanden ebenfalls. Eine Windows-EXE wurde in der Linux-Umgebung nicht erzeugt; siehe Release-Gate in `BUILD_STATUS.md`.


## Docdesign 5.3.4 acceptance – Höhenfluss, Kapitelaktivierung und Objektkommentare

Neue Tests:

- `tests/flow_heading_preface_534.js`: sichtbare Kapitel-/Unterkapitelüberschrift mit 50 %, Resthöhe und kleinen gemischten Objekten; Kommentar vor PDF, Bild und Textobjekt; leerer/mehrzeiliger Kommentar; Persistenz; identische F5-/Finalgeometrie; effektiver Kapitelzweigfilter.
- `tests/chapter_activation_preface_ui_534.js`: Kapitelcheckbox, indeterminate-Zustand, Erhalt gemischter Kindzustände, Unterkapitelgrenzen, Ausschluss des Kommentars vom Eigenschaften-Pinsel sowie Standardtitel „Text“ nur für neue Textobjekte.

Die bestehende Gesamtsuite bleibt für Seitenbereiche, Mehrfachauswahl, Pointer-Drag-and-drop, Eigenschaften-Pinsel, Revisionen, F5/PDF-Navigation, finales Seitenmodell, Kopf-/Fußzeilen und die 120-Lesezeichen-/105-Link-/Annotationsfixtures aktiv. Das Benutzerhandbuch wurde nicht verändert.


### Gesamtlauf 5.3.4

Der vollständige lokale Lauf bestand mit **57 von 57 Tests**. Darin enthalten sind die 5.3.4-Regressionsfälle sowie die unveränderten Großfixtures mit 120 Quell-Lesezeichen, 105 internen Links, externem Link und Quellannotation. JavaScript-Syntaxprüfungen für die geänderten UI-/Compiler-/Revisionsdateien bestanden. Eine Windows-EXE wurde in der Linux-Umgebung nicht erzeugt; das Windows-Release-Gate in `BUILD_STATUS.md` bleibt verbindlich.
