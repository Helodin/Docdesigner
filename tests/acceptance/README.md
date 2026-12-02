# PDF outline acceptance fixture

Open both PDFs in an external PDF viewer such as PDF-XChange Editor.

- `Source_119_nested_bookmarks.pdf`: exactly 119 source outline entries in three levels. Destinations deliberately mix direct page references, local GoTo actions, legacy named destinations, name-tree destinations, XYZ, Fit and FitH. Some structural parents intentionally have no own destination.
- `Compiled_119_nested_bookmarks_expected.pdf`: one generated Inhaltsverzeichnis outline, one Docdesign document node and all 119 imported source entries below that document node (121 total outline items). Its visible Inhaltsverzeichnis also contains the document row plus all 119 source rows and flows across three pages. It contains 27 physical pages: three generated TOC pages plus 24 source pages.

Expected hierarchy samples:

- Deckblatt
  - Deckblatt - Abschnitt 1
    - Deckblatt - Abschnitt 1.1
- A Revisionsübersicht
- B Vorbemerkungen
- 1 Basisobjekte
  - 1.1 Materialien
  - 1.2 Querschnitte
- 2 Spezielle Objekte

Automated acceptance checks validate all 119 imported titles/order/levels, early/middle/late page targets, three remapped source link annotations, the Docdesign contents navigation, pypdf parsing and qpdf structure. PDF-XChange remains the manual Windows-viewer check.

## 5.1.0 annotation and image-document fixtures

- `Source_Annotations_5.1.0.pdf`: 3 pages, different sizes, middle page rotated, 12 supported non-Link annotation objects plus one safe external Link. Includes Popup/Parent, comment contents and a Stamp Appearance Stream.
- `Compiled_Annotations_5.1.0_expected.pdf`: preserved/remapped 5.1.0 result used for structural and renderer checks.
- `Image_to_Annotatable_PDF_5.1.0_expected.pdf`: A4 PDF created from a 1024 x 1024 PNG with lossless image embedding.

Regenerate with `node tests/pdf_source_annotations_510.js` and `node tests/image_document_workflow_510.js`.
