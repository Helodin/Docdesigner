# Docdesign 5 - feature migration matrix

## Implemented in source

| Area | Status | Notes |
|---|---|---|
| Native Windows startup | Implemented | .NET 10 WinForms + embedded WebView2; `asInvoker` manifest |
| Project folder | Implemented | Native folder dialog, last-project persistence, direct filesystem access |
| Source scan | Implemented | Recursive PDF/Word/image scan with ignored internal folders |
| PDF and images | Implemented | Direct chunked host reads and existing PDF compiler |
| Preview | Implemented | Unique native preview stream through WebView2 `WebResourceRequested`; no localhost |
| Final report | Implemented | Chunked transfer, temp file, atomic replace and fallback filename |
| Word to PDF | Implemented | Word COM `ExportAsFixedFormat(path, 17)`, STA thread, cleanup |
| Persistent Word cache | Implemented | Path, length, UTC timestamp and SHA-256 with atomic cache update |
| Clipboard screenshots | Implemented | Native clipboard image, name prompt in existing UI, PNG under `.Docdesign/assets` |
| Text pages | Migrated | Existing JavaScript compiler/UI |
| Cover/project data and gbd CD | Migrated | Existing UI/compiler/assets |
| Visible clickable TOC | Migrated | Existing internal PDF link annotations |
| PDF bookmarks | Migrated | Existing compiler |
| A0-A6/custom paper/orientation | Migrated | Existing compiler/UI |
| 1/2/4 objects and sizing | Migrated | Existing compiler/UI |
| Crop and frames | Migrated | Existing compiler/UI |
| Annotations | Migrated | Existing PDF.js optional editor and final rendering |
| Document naming | Migrated | Existing centralized UI logic |
| OneNote import | Implemented with limits | Native HTTP/fallback import; HTML print via hidden WebView2; persistent project archive |
| Project/output folder actions | Implemented | Native ShellExecute, no fetch |
| Persistent workspace splitters | Implemented | Visible source/properties/preview grips, minimum widths, pointer/keyboard resizing and persisted widths |
| Collapsible structure and properties | Implemented | Nested chapter chevrons persisted in project state; compact inspector sections persisted locally |
| Original-size document placement | Implemented | PDF/Word pages can remain 1:1; page expands to source or explicitly clips without silent scaling; identity overlays remain above source |
| UI zoom | Implemented | 90/100/110/125/150%, plus/minus controls, default 100%, persisted across starts |
| Continuous PDF viewer | Implemented | Default vertical lazy scrolling, physical-page navigation/current-page tracking, maximum 12 retained canvases, single-page annotation mode retained |
| Front matter tree toggles | Implemented | Cover and visible TOC are fixed selectable rows; pages and own bookmarks follow their persisted switches |
| Rich text pages | Implemented | Text, Markdown and sanitized HTML sources; live preview; multipage PDF flow; scripts/iframes/external resources blocked |
| Visible chapter headings | Implemented | Separate TOC/report visibility, level-dependent gbd heading style, real flow space, new-page and keep-with-next options |
| F5 preview refresh | Implemented | Global WebView2 reload interception; current edits committed; one refresh queued during an active build |
| Imported source PDF outlines | Implemented | Nested PDF/Word-PDF bookmarks grouped below each document; physical-page offsets remapped; per-document enable/depth options; only safe internal GoTo targets accepted |
| Office profiles / project contacts | Implemented | GFE Bozen and Holding Dornbirn profiles, project overrides, aligned cover block/contact matrix, shared placeholders/metadata source |
| Detailed header/footer editor | Implemented | Independent header/footer slots, templates/placeholders, alignments, typography, colors, lines, margins and gbd reset; original-size overlay retained |
| Central report document number | Implemented | One canonical project value linked to naming, preview, placeholders, revisions and metadata; explicit override and conflict migration |
| Cover-based report numbering | Implemented | Cover counts as page 1 by default; optional visible cover number; TOC/content offsets and logical/physical mapping aligned |
| Manual/automatic outline numbering | Implemented | Visible tree numbers, numeric continuation, free labels, duplicate confirmation, TOC/report/bookmark propagation |
| Viewer spread modes / PDF zoom | Implemented | Continuous/paged single/double modes, cover-solo pairing, lazy mixed-size spreads, independent persistent PDF zoom and Ctrl+wheel isolation |
| Project-participant cover layout | Implemented | Red section title with deliberate spacing; redundant table header removed; role remains bold above company; optional contact columns and row borders retained |
| Automatic-cover office-block alignment | Implemented | Entire office block is line-by-line right-aligned to the dynamic cover grid; hard wrapping prevents right-edge overflow; narrow-format logo collision guard retained |

## Partial or not yet Windows-runtime verified

| Area | Status | Honest limitation |
|---|---|---|
| Revision archive/delta manifests | Complete in 5.2.0 | Confirmed change review, document/page manifests, archived PDF/configuration, recovery points and historical cutoff are implemented in the UI/compiler layer without changing the protected native host |
| OneNote authenticated links | Partial | Public/direct links work in source; interactive Microsoft 365 authentication is not embedded. Protected links return a clear fallback path |
| Semantic OneNote block recognition | Partial | Browser print CSS keeps common blocks/images/tables together. It is not OCR/semantic reconstruction of every OneNote canvas type |
| Explorer focus forcing | Partial | Uses native ShellExecute. Explicit HWND foreground forcing is not yet reimplemented |
| Word diagnostics | Partial | Conversion errors are returned; the previous multi-file supervisor log set is not yet reproduced fully |
| Windows runtime acceptance | Open | This Linux environment has no .NET SDK, Windows, WebView2 or Word COM, so the C# project could not be compiled or executed here |
| Self-contained binary artifact | Blocked in this environment | Build scripts and CI workflow are included, but no validated Windows publish is claimed without an actual .NET 10 / SDK 10.0.404 build |

## Deliberately not migrated

- PowerShell backend and Word worker scripts
- localhost/127.0.0.1 server
- random TCP port
- separately launched Edge app-mode browser
- preview fast path, source fingerprint or preview reuse optimization


## 5.0.4 additions

| Area | Status |
|---|---|
| Import nested source-PDF outlines beneath each document | Implemented |
| Word-to-PDF heading bookmarks and hyperlink annotations | Implemented; cache format v2 forces one-time regeneration |
| Remap internal source-PDF links to merged physical pages | Implemented |
| Preserve safe HTTP(S)/mailto links; reject unsafe actions | Implemented |
| Local recent-project list with missing-path state/removal | Implemented |
| Optional bounded scan of a user-selected project root | Implemented |


## 5.0.5 correction

| Area | Status |
|---|---|
| Recursive PDF.js outline extraction | Implemented |
| Direct ref / named destination / name-tree / XYZ / Fit resolution | Implemented |
| Preserve structural outline parents without own destinations | Implemented |
| Write all imported entries as real final-PDF outlines | Implemented |
| Show/hide imported entries in Docdesign contents pane | Implemented |
| 119-entry external-viewer acceptance fixture | Included |


## 5.0.6 visible source TOC

| Area | Status |
|---|---|
| Per-document source bookmarks in visible report TOC | Implemented, default enabled |
| Separate visible-TOC depth filter | Implemented; default through level 2 |
| Individual source bookmark include/exclude | Implemented |
| Source rows remain navigation-only (no report headings/pages) | Implemented |
| Visible/logical target page labels | Implemented |
| Clickable remapped PDF link annotation per TOC row | Implemented |
| Stable iterative multi-page TOC calculation | Implemented, maximum 8 iterations |
| Preview/final TOC parity | Verified |


## 5.0.7 central data, source opening and final page model

| Capability | Status | Verification |
|---|---|---|
| Central project/document fields | Complete | Two-way mask update and conflict migration test |
| Compact cover classification | Complete | FB / DOC TYP / DOC # plus optional LP / REV extracted from generated PDFs |
| Central role contacts | Complete | Field view and matrix view use one record; visibility remains independent |
| Open/reveal/relink source | Complete | UI/bridge/native contract test; Word opens original source |
| Active-only final page model | Complete | Active/inactive, F5-style recompilation and frontmatter toggle tests |
| Source outlines/TOC/internal links | Complete | 119-outline fixture, 3 internal links and 9 inactive PDFs |
| 5.0.6 regression | Complete | Existing cover, viewer/navigation, TOC and recent-project suites passed |


## 5.0.8 per-object header/footer overrides

- Every page-producing source/report object defaults to `Globale Berichtseinstellung verwenden`.
- `Individuell` independently controls header and footer visibility for every page of the object.
- Supported states: both on, header only, footer only, both off.
- Ctrl/Shift multi-selection applies mode and visibility changes to all selected applicable objects.
- `headerFooterOverride` persists in the project entry; returning to global mode removes the override.
- Original-size 1:1 pages retain full physical source dimensions; enabled bands are overlays and disabled bands produce no overlay.
- Preview and final PDF use the same resolver, page metadata and identity rendering path.
- Cover/TOC/revision frontmatter metadata remains independent from content-object overrides.


## 5.0.9 hierarchical drag-and-drop regression fix

- Native WebView2 drag starts carry both Docdesign and plain-text `dataTransfer` payloads.
- Single entries and inactive entries can move before/after another source.
- A heading/subheading always moves with its complete contiguous descendant range.
- Drop modes are explicit and visually distinct: before, after, and inside heading.
- Moving inside/outside a chapter adjusts the complete block's levels while preserving relative hierarchy.
- Existing multi-selection moves as one ordered block and deduplicates children already covered by a selected heading.
- A heading cannot be dropped into its own descendant.
- Virtual cover/TOC frontmatter remains fixed, non-draggable, and outside persisted `config.entries`.
- Simple click, source checkbox, dedicated double-click, context menu, and drag start remain separate interactions.
- Persisted order drives preview/final PDF, TOC, numbering, bookmarks, page model and source-link remapping.
- Per-object 5.0.8 `headerFooterOverride` values remain attached to moved entries.


## 5.1.0 PDF source annotations and optional image documents

| Area | Status | Notes |
|---|---|---|
| Imported PDF annotations | Implemented | Per-PDF preserve / preview-only / disabled modes; default preserve |
| Annotation subtypes | Implemented | Text, FreeText, Highlight, Underline, StrikeOut, Squiggly, Square, Circle, Line/Arrow, Ink, Stamp, Popup |
| Appearance streams | Implemented | Deep-copied with PDFObjectCopier; visible fallback for missing AP |
| Comment relationships | Implemented | Contents, Popup/Parent and IRT reply links retained |
| Annotation page mapping | Implemented | Source coordinates remapped to physical report page and placed source rectangle |
| Link separation | Implemented | Link annotations remain exclusively in existing secure link pipeline |
| Optional image insertion | Implemented | Image object remains the default; PDF and Word are explicit alternatives |
| Persistent image PDF | Implemented | Lossless PNG-based PDF under `.Docdesign/generated/pdf`; normal editable PDF source |
| Persistent image DOCX | Implemented | OOXML package under `.Docdesign/generated/word`; normal Word source |
| Existing image conversion | Implemented | Context actions; replace report object or add alongside; original image file retained |
| Paper and orientation | Implemented | A0-A6, custom, fit-image; automatic/manual portrait/landscape |


## 5.1.1 multi-selection and bidirectional preview navigation

| Area | Status | Notes |
|---|---|---|
| Windows multi-selection | Fixed | Ctrl+click toggle, stable Shift range, Ctrl+A current movable list, simple-click single selection |
| Pointer sorting integration | Fixed | Selection is committed after drag threshold; selected block vs unselected single-object drag |
| Selection-safe controls | Fixed | Checkbox, chapter chevron, double-click and context menu preserve multi-selection |
| Batch properties | Verified | Mixed state plus explicit-only changes for include/title visibility/TOC/layout/header-footer |
| Visual selection state | Implemented | Every selected row plus distinct focus and range-anchor markers |
| F5 selection return | Implemented | ObjectId and relative physical page retained; inactive/removed selection falls to next active object |
| TOC to structure | Implemented | Selects object, expands parents, scrolls row, refreshes properties; source bookmark selects parent source |
| Preview to structure | Implemented | Bounding-box hit selection and page-background primary-object fallback |
| Bidirectional final page model | Implemented | `objectMap` and `objectPageSpans`, independent of visible page labels |
| Protected frontmatter | Retained | Cover/TOC selectable for properties/navigation but excluded from movement/Ctrl+A |
| Parallel F5 protection | Retained | Existing busy/queued-preview mechanism unchanged |


## 5.1.2 configurable visible page numbering

- Global continuous (backward-compatible default) or chapter-wise numbering.
- Global and per chapter/object start value, prefix, suffix, separator and optional token format.
- Explicit inheritance: nearest inheritable chapter override, explicit global bypass, or individual object override.
- Compiled visible-label preview in object properties.
- Visible labels are separate from physical PDF page indices.
- TOC text uses visible labels; TOC links, bookmarks, imported source links and preview navigation continue to use physical targets.
- Header/footer tokens: `{SeiteSichtbar}`, `{SeitePhysisch}`, `{SeitenGesamtPhysisch}`; legacy `{Seite}` aliases the visible label.
- `{SeitenGesamt}` is blank for chapter-wise/mixed numbering and remains available only for a linear visible sequence.


## 5.2.0 revision management and documentation

- Freeze revision 0 and archive compiled PDF plus configuration snapshot.
- Detect new, changed and removed documents from stable document IDs and SHA-256 manifests.
- Require an overall description and one explicit decision per detected change before creating a revision.
- Sequence 0, A-Z and AA-ZZ; retain historical records and recovery points for explicit thaw operations.
- Preserve physical page navigation while assigning stable revision labels to changed and inserted pages.
- Keep removed page slots reserved; remap annotations by document ID and logical page, marking uncertain matches for review.
- Generate an independently switchable revision-overview frontmatter document between TOC and content.
- Cut historical overview data at the selected revision so revision A cannot expose revision B.
- Bundle the 27-page illustrated PDF manual under `ui/help` and open it from the top-left help button without changing the project.


## 5.2.1 PDF.js cancellation lifecycle bugfix

- Expected `RenderingCancelledException` and `Rendering cancelled/canceled, page N` outcomes are silently discarded for stale render/document generations.
- Forced rerenders of one page are serialized: the previous RenderTask is cancelled and awaited before the canvas is reused.
- Per-page task records use identity tokens so an older completion cannot delete a newer task.
- F5, unload, preview replacement and revision changes disconnect observers, cancel animation frames, settle all page tasks and clear queues before replacing the PDFDocumentProxy.
- Lazy rendering and the 12-canvas retention limit remain active for 400+ page reports.
- Genuine malformed-PDF and page-render errors continue to emit detailed preview-error events.


## 5.2.2 source-structure click navigation

- A simple single-selection click navigates to the object's first physical preview page through `objectPageSpans`/`objectMap`.
- Visible headings navigate to their real heading region; headings without a visible title use the first active descendant.
- Cover, TOC and revision overview navigate to their own protected frontmatter pages.
- Inactive/missing targets fall to the next active physical target with a status message.
- Ctrl/Shift multi-selection, drag handles, pointer drag and double-click do not trigger the navigation.
- F5 relative-page restoration and preview/TOC/source-bookmark to structure navigation remain unchanged.


## 5.2.3 source page selection

| Capability | Status |
|---|---|
| Default all-pages mode for existing/new PDF and Word objects | Implemented |
| Inclusive from/to source-page range | Implemented |
| Persist full source and restore all pages without reimport | Implemented |
| Display cached total source-page count | Implemented |
| Reject 0, end beyond total, and from greater than to | Implemented |
| F5 rebuild of preview, totals, TOC, outlines, links and final PDF | Implemented |
| Filter source bookmarks/TOC entries outside range | Implemented |
| Drop internal links to excluded source pages without retargeting | Implemented |
| Preserve safe external links on included pages | Implemented |
| Filter/copy source annotations by selected pages | Implemented |
| Preserve original source indices in page map and revision state | Implemented |
| Apply range after full Word-to-PDF conversion/cache | Implemented |
| Multi-selection changes mode without overwriting individual bounds | Implemented |
| Native host/PDF.js viewer and bundled 5.2.0 manual unchanged | Verified by SHA-256 |


## 5.2.4 transactional revision freeze

- Existing revision `JsonNode` objects are deep-cloned into a fresh `JsonArray`; no parented node is reassigned.
- Revision PDF, `bericht.snapshot.json`, `revision.json` and the committed project configuration are staged and validated in temporary paths.
- Archive directory and `bericht.yaml` commit only after all staged artifacts validate; prior archive/configuration are rolled back on failure.
- Persistent `.Docdesign/logs/revision-freeze.log` records phase, paths and full exception stack.
- UI builds an isolated freeze candidate and displays `frozen` only after the host returns a successful commit.
- Failed freezes leave Revision 0 open and retryable, without a half-frozen record.


## 5.2.5 editable next-revision workspace

- Every successfully frozen historical revision remains immutable and read-only.
- Freezing Revision 0/A automatically creates an editable workspace for Revision A/B.
- Workspace stores base revision, target revision and reviewed-change state separately from frozen records.
- Change detection compares the workspace against the frozen base manifest and includes file, page-range and report-structure changes.
- Historical revision views cannot save, rescan or compile over the editable project state.
- Switching back restores the editable workspace; no historical PDF, snapshot or record is overwritten.
- Explicit thaw remains reserved for exceptional correction of a frozen historical revision.


## 5.2.6 revision colors and historical correction

- Persistent per-object `lastChangedRevision` with fixed A-blue, B-red, C-gold, D-green palette and deterministic cycling.
- Subtle structure-row bar/background/badge plus visible legend and tooltips; Revision 0 remains neutral.
- Earlier historical states annotate objects that are removed in a later revision.
- Every frozen revision can open an explicit correction workspace while retaining snapshot and a separate recovery PDF copy.
- Later revisions are marked `requiresReviewDueToCorrection`; the normal next-revision workspace is suspended and restored separately.
- Manifest schema 3 records report structure, order, levels, active state and page selection for delta detection.
- Revision 0/A/B/C labels and physical TOC/link/annotation remapping are regression-tested.


## 5.2.7 historical thaw action repair

- Top-level and per-row `Revision wieder zur Bearbeitung öffnen` actions are bound and clickable for every selected frozen revision.
- Active frozen states with a missing persisted `revision.revisions` entry are reconciled into a visible catalog row.
- Confirmation opens before snapshot validation, eliminating silent early return behavior.
- Recovery PDF is written before an awaited native `thawRevision` request carrying the selected revision ID and correction mode.
- Native/validation failures are surfaced visibly; successful action produces a `thaw` event and re-enables editing.
- Real DOM/WebView2 action tests cover empty-list Revision 0 and row actions for 0, A and B with later revisions.


## 5.2.8 archive-backed revision store recovery

- Project load cross-checks frozen records against actual `Revisionen/Rev_X/bericht.snapshot.json`, `revision.json` and archived PDF files.
- Freeze/thaw logs provide discovery codes only and are never treated as snapshot content.
- Missing records are reconstructed only from validated archive data; no UI-state fake snapshots are created.
- Incomplete archives show explicit Recovery-required state, expected paths, checked PDF candidates and a repeatable Recovery action.
- Historical thaw resolves the selected revision by code through the persisted/archive-backed store rather than an active UI flag.
- Fresh 0/A/B/C restart and inconsistent 5.2.4–5.2.7 fixtures are covered by real DOM/WebView2-action tests.


## 5.3.0 text object Phase 2

| Capability | Status |
|---|---|
| Reordered simple Text / Markdown / HTML / LaTeX input | Implemented |
| Existing Markdown and HTML parser/sanitizer | Preserved |
| Local pdflatex/lualatex adapter | Implemented; requires a local or deliberately bundled engine |
| Offline rendering / no shell escape | Enforced by process arguments, environment and source validation |
| amsmath, amssymb, mathtools, physics, siunitx, xcolor, graphicx | Runtime-tested per target machine; never claimed before a passing test |
| TikZ beam reference | Included in the TikZ runtime capability test |
| PGFPlots | Enabled only after its separate runtime test passes |
| LaTeX/TikZ vector PDF in preview/final report | Implemented through direct PDF import |
| Technical compatibility reference and AI prompt | Implemented in the application; version-bound to 5.3.0 |
| Installed Windows font enumeration | Implemented |
| Arbitrary Windows font embedding | Not supported in 5.3.0; transparent standard-font fallback |
| Markdown mathematics | Not added; existing renderer remains unchanged |
| HTML SVG/active content | Still blocked |
| User Manual | Unchanged (5.2.0 PDF) |


## 5.3.1 LaTeX diagnostics bugfix

| Capability | Status |
|---|---|
| Generated-wrapper line → user-code line mapping | Implemented |
| User LaTeX/TikZ error classification | Implemented |
| Docdesign wrapper/rendering-path error classification | Implemented |
| Relevant source line and compiler excerpt | Implemented |
| `Dimension too large` coordinate/unit/scaling hint | Implemented |
| Silent coordinate rewriting or automatic scaling | Not performed |
| Existing vector-PDF import | Unchanged |
| Native host, PDF viewer, revisions, HTML/Markdown, project format | Unchanged |
| User Manual | Unchanged |


## 5.3.2 Deckblattobjekte, Projektlogo und Eigenschaften übertragen

| Funktion | Status | Hinweise |
|---|---|---|
| Deckblattobjekte einzeln schalten | Unterstützt | Logo, Projektdatenbereich, Trennlinie, Projektbeteiligte, Abschlusslinie, Claim und Webadresse; vorhandene Einzelsteuerungen für Bild, Klassifikation, Büroblock, Projektdatenfelder und Kontaktmatrix bleiben erhalten |
| Projektbezogenes Deckblatt-Logo | Unterstützt | PNG/JPG/JPEG/BMP/TIF/TIFF über bestehenden Projektasset-Import; Standardlogo rücksetzbar; Fallback bei fehlendem Asset |
| Eigenschaftenpinsel | Unterstützt | Layout, Rahmen und Kopf/Fuß standardmäßig; Titel/TOC, sichtbare Seitennummerierung und Bildbeschnitt nur nach expliziter Auswahl |
| Mehrfachziele | Unterstützt | Bestehende Strg-/Umschalt-/Strg+A-Auswahl; expliziter Stapel-Apply |
| Kompatibilitätsprüfung | Unterstützt | Ungeeignete Gruppen werden pro Ziel übersprungen und im Status zusammengefasst |
| Undo | Unterstützt | Letzten Apply innerhalb der laufenden Sitzung rückgängig machen |
| Identitätsschutz | Unterstützt | Ausschließlich Whitelist-Darstellungseigenschaften; Quellidentität, Pfade, Titel/Namen, Inhalt, Quellseiten, Lesezeichen, Links und Annotationen werden nicht kopiert |
| Projektformat | Rückwärtskompatibel | Neue Deckblattfelder optional/defaultbar; Pinselzustand wird nicht persistiert |


## 5.3.3 Automatischer Seitenfluss

| Funktion | Status |
|---|---|
| Automatischer zweidimensionaler Seitenfluss (bewusst auswählbar) | Implementiert |
| Legacy-Presets 1 / 2 / 4 für bestehende Projekte | Unverändert kompatibel |
| Breite 100/75/66/50/33/25 %, frei in % oder mm | Implementiert |
| Höhe automatisch/Resthöhe/Prozent/mm | Implementiert |
| Links-nach-rechts-Zeilenfluss und automatischer Seitenumbruch | Implementiert |
| Neue Zeile / neue Seite / Restfläche | Implementiert |
| Ausrichtung links/zentriert/rechts/automatisch | Implementiert |
| Globale und objektbezogene Abstände | Implementiert |
| Mehrseitige Quellen als Block oder Einzelseitenfluss | Implementiert |
| Eigenschaften-Pinsel für neue Parameter | Implementiert |
| Geschätzte Größe und reale Seite/Zeile nach F5 | Implementiert |
| Finale Remap-Logik für TOC, Outlines, Links, Annotationen und Nummerierung | Beibehalten und regressionsgeprüft |
| Benutzerhandbuch | Absichtlich unverändert (5.2.0) |


## 5.3.4 Höhenfluss, Kapitelzweige und Objektkommentare

| Funktion | Status |
|---|---|
| Überschrift/Titel/Kommentar/Abstände vor Prozentbasis reservieren | Behoben |
| Prozenthöhe nach real verbleibender Höhe | Behoben |
| Resthöhe nach allen Reservierungen | Behoben |
| Gemischte automatische Zeilen ohne Überlagerung | Behoben |
| Kapitel und Unterkapitel aktivierbar | Implementiert |
| Vollständiger Zweigausschluss bei deaktiviertem Kapitel | Implementiert |
| Individuelle Kindzustände erhalten | Implementiert |
| Indeterminate-Anzeige bei gemischten Kindzuständen | Implementiert |
| Optionaler mehrzeiliger Kommentar vor PDF/Bild/Text | Implementiert |
| Leerer Kommentar ohne Platzverbrauch | Implementiert |
| Kommentar vom Eigenschaften-Pinsel ausgeschlossen | Implementiert |
| Neue Textobjekte heißen standardmäßig „Text“ | Implementiert |
| Bestehende Titel „Hinweis“ unverändert | Kompatibel |
| Benutzerhandbuch | Absichtlich unverändert (5.2.0) |
