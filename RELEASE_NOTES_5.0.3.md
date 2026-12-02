# Docdesign 5.0.3

Docdesign 5.0.3 is a focused cover-layout bug-fix release based on 5.0.2. No native WebView2 host, PDF viewer, Word cache, project service, output service, office profile, contact-data model, or other report feature was redesigned.

## Project participants on the automatic cover

- `PROJEKTBETEILIGTE` remains a compact gbd-red section title.
- The redundant table header row (including `ROLLE / FIRMA`) is removed.
- A fixed, explicit vertical gap now separates the section title from the first participant row; the former title/header overlap cannot occur.
- Each row keeps the role in bold, with the company/name directly below in regular type.
- Long roles and company names wrap independently, preserving bold/regular hierarchy across wrapped lines.
- Row padding is balanced and the neutral gray grid/borders remain aligned with the supplied reference.
- Optional contact columns (address, e-mail, phone, etc.) continue to render beside the role/company column without changing saved contact data.

## Office / author block on the automatic cover

- The complete office block is anchored to the same dynamic right-hand layout edge as the other cover content and the lower light-gray rule.
- Every office line is right-aligned to that edge; the visible text block no longer sits toward the page center.
- The right edge is calculated from the current page width, so A4, A3, landscape, and custom page formats use their own layout grid instead of a fixed A4 coordinate.
- Long company, address, phone, e-mail, and web values are hard-wrapped inside the available block width and cannot run beyond the page edge.
- The established vertical position is retained. Only unusually narrow formats that would collide with the logo move the office block below the logo protection area.
- Preview and final PDF use the same automatic-cover compiler path and were pixel-compared on A4, A3, and a custom 360 x 240 mm format.

## Version and build output

- Product/package version: `5.0.3`
- Assembly/file version: `5.0.3.0`
- UI title/version: `Docdesign 5.0.3`
- Root output folder: `Fertig_Docdesign_5.0.3`
- Portable artifact name: `Docdesign_5.0.3_Windows_Portable_win-x64_net10.0.404.zip`
