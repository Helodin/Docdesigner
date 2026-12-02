# Docdesign 5.0.5

Docdesign 5.0.5 corrects the incomplete source-outline implementation in 5.0.4. It is based on the published 5.0.4 BuildKit and does not redesign the native WinForms/WebView2 host, bundled PDF viewer or annotation viewer.

## Complete source-PDF outlines

- Source outlines are now read recursively with the bundled PDF.js parser rather than relying only on pdf-lib low-level dictionaries.
- Direct page-reference destinations, local `GoTo` actions, named destinations, destination name trees, `XYZ`, `Fit`, `FitH`, `FitBH` and `FitR` destinations are resolved to actual zero-based source page indexes.
- Structural outline nodes without their own destination remain present. They inherit the first valid descendant target; branches without any target safely use the document's first page.
- Every source title, source order and source level is retained beneath the respective Docdesign document node.
- Final PDF outline entries use concrete physical output-page references, so external PDF viewers do not depend on copied source name trees.
- Word sources continue to be converted to PDF first with heading bookmarks enabled; the same PDF.js outline extraction then runs on that intermediate PDF.

## Internal PDF links

- Internal link annotations are read independently through PDF.js page annotations.
- Direct and named destinations are resolved and remapped to the physical output page.
- Existing placement, crop, scale and split-page transforms are applied to link rectangles.
- Safe HTTP(S)/mailto behavior from 5.0.4 remains unchanged.

## Docdesign contents view

- Imported source bookmarks are included in the returned navigation model beneath their document node.
- The preview contents pane has a persistent `Quell-Lesezeichen anzeigen` switch.

## Acceptance

- Included source fixture: 119 nested outline entries across three levels and 24 source pages.
- Destination forms are mixed across direct references, local actions, legacy named destinations, name-tree destinations, XYZ, Fit and FitH.
- Included compiled fixture: 121 total outline items (generated TOC + Docdesign document node + all 119 source items).
- Automated checks verify full count/hierarchy, early/middle/late targets and three remapped internal source links.

## Version

- Product/package version: `5.0.5`
- Assembly/file version: `5.0.5.0`
- UI title/version: `Docdesign 5.0.5`
- Root output folder: `Fertig_Docdesign_5.0.5`
- Portable artifact name: `Docdesign_5.0.5_Windows_Portable_win-x64_net10.0.404.zip`
