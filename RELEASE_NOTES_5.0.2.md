# Docdesign 5.0.2

Docdesign 5.0.2 is based on the completed native 5.0.1 feature set. No native WebView2 host, PDF.js viewer core, Word cache, project service, or output service was redesigned.

## Official flat `gbd docs` branding

- The geometric `gbd` wordmark is taken directly from the user-supplied original red gbd logo artwork and converted only to the official negative white presentation. Its shape, proportions, and stroke geometry are not redrawn.
- The app/start composition uses a pure black background.
- `docs` is a separate, larger white typographic addition below the protected logo area, with clear vertical separation and a reduced Univers-like sans-serif appearance.
- The top-right accent is a single flat triangle in gbd Office/Screen red RGB `177/5/8`.
- There are no shadows, glow, blur, decorative lines, gradients, rounded tiles, or background texture.
- PNG icons for 16/24/32/48/64/128/256/512/1024 px and the Windows multi-resolution ICO are generated from the same flat master.
- The BuildKit retains `gbd-logo-original-red-reference.png`, the exact uploaded source reference used to derive the white negative silhouette.

## Simplified Windows build output

`Build_Docdesign.cmd` still performs clean restore and self-contained `win-x64` publish with SDK 10.0.404. After publish, it mirrors the complete portable file set to:

```text
Fertig_Docdesign_5.0.2\
├── Docdesign.exe
├── ui\
├── *.dll
└── all other self-contained runtime files
```

This folder is directly beside `Build_Docdesign.cmd`; `Docdesign.exe` is at its top level. The publish set is copied as a whole with `robocopy /MIR`; runtime files are not selectively extracted.

`START_HIER_Docdesign_5.0.2.txt` in the BuildKit root points to the resulting executable.

## Version metadata

- Product/package version: `5.0.2`
- Assembly version: `5.0.2.0`
- File version: `5.0.2.0`
- UI title/version: `Docdesign 5.0.2`
- Root output folder: `Fertig_Docdesign_5.0.2`

## Central office profiles and cover contact data

The project stores one selected central office profile and optional project-specific overrides. Built-in profiles:

- **gbd GFE GmbH – Bozen:** gbd GFE GmbH / Ingenieurbüro, Enrico-Fermi-Straße 18, 39100 Bozen, Italien, +39 0471 163 17 61, office.gfe@gbd.group, www.gbd.group.
- **gbd Holding ZT GmbH – Dornbirn:** Steinebach 13, 6850 Dornbirn, Österreich, office.holding@gbd.group, FN 249312 k, ATU57968738, Ziviltechnikerbüro für Bauingenieurwesen.

The selected profile feeds the automatic-cover office block, header/footer placeholders, and PDF metadata. Per-line cover switches and explicit per-project overrides do not mutate the built-in profile.

The compact project-contact matrix supports Bauherr, Auftraggeber, Architekt, Statiker/Tragwerksplaner, Prüfingenieur/Prüfer, and custom rows. Company/name, contact, address, e-mail, phone, website, and note are optional. Rows, output columns, and individual cells can be suppressed without deleting data. The cover uses a compact aligned table.

## Editable headers and footers

Header and footer are independently configurable. Left/center/right templates support free text and placeholders for project, report, page, revision, office, and selected contact data. Font size/color, alignment, separator line, line color/weight, and edge distance are editable. The gbd default can be restored. Original-size pages retain 1:1 source geometry; identity bands remain overlays.

## Central report document number

`Berichtsdokumentennummer` is the canonical project value. The naming component “Dokumentnummer” uses it by default and updates immediately with project data, filename preview, placeholders, revision filenames, and PDF metadata. A naming-context override is explicit. Existing conflicting project/naming values trigger a first-open choice rather than silent replacement. `{Berichtsdokumentennummer}` is canonical; `{Dokumentnummer}` remains an alias.

## Page numbering basis

The cover counts as physical/logical report page 1 by default. A visible TOC follows at page 2 ff.; content follows after all TOC/revision pages. If the cover is disabled, the first generated page is page 1. Cover-page number display is separately optional and defaults off. Physical indexes and revision/logical labels remain separate.

## Outline numbering

TOC-relevant chapters and objects show their assigned outline number in the report tree. Each can be automatic or manual. Numeric manual jumps update subsequent automatic siblings (`6` → `7`, `6.3` → `6.4`); free labels such as `A` and `Anhang A` are supported. Duplicates are highlighted and require conscious confirmation. Numbers propagate to report headings, visible TOC, links, and standard PDF bookmarks; imported source-PDF bookmark titles remain independent.

## Viewer layouts and independent PDF zoom

Viewer modes are persistent:

- Continuous single pages (default)
- Continuous double-page spreads
- Paged double-page spreads
- Paged single page

Double-page modes optionally keep the cover alone, followed by 2+3, 4+5, etc. Lazy rendering remains bounded for large reports. PDF zoom is separate from UI zoom and supports whole page/spread, page width, percentages, plus/minus, and Ctrl+wheel only over the preview. Ctrl+wheel outside the preview is suppressed and never changes UI scale.
