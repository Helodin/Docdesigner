# Docdesign 5 – modular workspace and original-size placement

## Scope protection

This extension is confined to the HTML/CSS application UI, UI state handling, and PDF layout composition. The following were hash-verified as unchanged: `Build_Docdesign.cmd`, `global.json`, the project file, native WebView2 host, project/output services, Word conversion/cache, bundled PDF.js viewer, and PDF.js worker.

## Persistent workspace splitters

- Both vertical boundaries are 12 px wide and show a centered grip.
- Pointer dragging and left/right keyboard operation are supported.
- Minimum widths: sources 250 px, properties 235 px, preview 360 px.
- Widths are persisted in browser local storage and restored after reload.

## Collapsible areas

- Chapter rows show a chevron when subordinate entries follow them.
- Collapsing hides all descendants until the next peer/ancestor level.
- Nested collapsed state remains intact when a parent is reopened.
- Collapsed chapter IDs are saved in `config.uiState.collapsedHeadings` and therefore in `bericht.yaml`.
- Inspector groups use compact native `details` sections for title/TOC, page layout, format/placement, frame, long content, crop, spacing/breaks/overrides, and comment text.
- Inspector section states are restored from local storage.

## Compact design

The header, panel headings, controls, source rows, toolbars, inspector spacing, status bar, and PDF stage padding were reduced while retaining explicit focus, labels, minimum panel widths, and keyboard-accessible splitters.

## Original size / unscaled 1:1

PDF and Word-derived document objects expose:

- `scaleMode = original`: source page is drawn at exactly its PDF point dimensions; no proportional fitting or silent downscaling is performed.
- `originalOverflow = expand`: the report page adopts each source page's physical dimensions.
- `originalOverflow = clip`: the configured target page is retained, the 1:1 source is centered and explicitly clipped by the page boundary. A layout warning states that clipping occurred.

Original-size objects are placed one per report page. Different source page sizes can therefore remain different in the combined report. The object title is drawn as a translucent overlay instead of consuming source space. The existing corporate header/footer identity is drawn after the source and therefore overlays it with its existing semi-opaque white band and red rule. Source document remains at the bottom of the PDF content z-order.

Preview and final report use the same composed page geometry. The acceptance test rendered preview and final outputs and compared their pixels for both expanded and clipped original-size cases.

## Acceptance tests

- Splitter pointer drag, keyboard minimum widths, reload persistence.
- Chapter collapse with nested descendants and persisted `bericht.yaml` state.
- Property section collapse and reload persistence.
- Original-size controls saved on a PDF object.
- 700 × 1000 pt source PDF preserved at 700 × 1000 pt in expand mode.
- The same source preserved as a 700 × 1000 pt embedded page and explicitly clipped on A4 in clip mode.
- Source XObject is drawn before title and header/footer overlays.
- Preview/final raster hashes match in both modes.
