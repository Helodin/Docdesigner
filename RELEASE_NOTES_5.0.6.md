# Docdesign 5.0.6

Docdesign 5.0.6 extends the now-correct 5.0.5 source-PDF navigation with an optional visible table-of-contents representation. It does not modify the stable native WinForms/WebView2 host, PDF.js engine/worker or annotation viewer.

## Source bookmarks in the visible table of contents

Each PDF or Word-PDF document now has a separate option:

- `Quell-Lesezeichen im Inhaltsverzeichnis anzeigen`
- enabled by default;
- default visible depth is `Bis Ebene 2`, preventing large PDFs from expanding all 100+ rows without an explicit choice;
- filter choices: all levels, level 1 only, through level 2, level 3, level 4 or level 5;
- individual source bookmarks can be included/excluded after the first preview has populated the per-document catalog;
- `Alle anzeigen` and `Alle ausblenden` are available for the selected document.

The existing Docdesign document row remains the parent. Source rows are indented according to their original hierarchy. Deckblatt/Inhalt source bookmarks are normal rows and can be excluded individually without changing the source PDF. Source TOC rows do not create report headings or additional content pages.

## Page labels, targets and pagination

- Source TOC rows show the same visible/logical page labels used on their target report pages, with physical numbering as a fallback.
- Every generated row is a real clickable PDF link annotation targeting the remapped physical output page.
- The compiler first composes report content and resolves source bookmark targets.
- TOC page count is then calculated iteratively until stable (maximum eight iterations).
- Final front-matter offsets, logical labels, physical targets, TOC text and link annotations are written only after stabilization.
- Preview and final PDF use the same compiler path and model.

## Acceptance

- 119 imported source bookmarks generate 119 visible source rows plus their document parent.
- The visible TOC flows across three pages.
- Stabilization converges in two iterations.
- All 120 visible TOC rows are clickable and all targets are validated.
- Three imported internal source links remain correct after the three-page TOC offset.
- All 119 source PDF outlines remain present beneath the document node.
- A depth-2 test with two individual exclusions shows exactly 33 source rows and leaves all 119 PDF outlines untouched.
- Preview/final render comparison: 25 pages, 0 changed pages and 0.0% changed pixels.

## Version

- Product/package version: `5.0.6`
- Assembly/file version: `5.0.6.0`
- UI title/version: `Docdesign 5.0.6`
- Root output folder: `Fertig_Docdesign_5.0.6`
- Portable artifact name: `Docdesign_5.0.6_Windows_Portable_win-x64_net10.0.404.zip`
