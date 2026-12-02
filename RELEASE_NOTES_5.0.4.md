# Docdesign 5.0.4

Docdesign 5.0.4 is a focused native-source update based on the verified 5.0.3 state. The WinForms/WebView2 startup host, preview streaming, bundled PDF.js viewer and annotation viewer were not redesigned.

## Source PDF bookmarks and links

- Word sources are first exported to the existing local PDF cache with Word heading bookmarks enabled.
- The compiler reads the resulting PDF outline and groups imported bookmark hierarchies beneath the corresponding report document.
- Direct and `GoTo` internal PDF link annotations are extracted before source pages are embedded.
- Link rectangles are transformed with the actual placement/crop/scale and internal destinations are remapped to the new physical report page.
- For split long pages, a destination coordinate is used to select the correct physical segment when available.
- Safe external `http`, `https` and `mailto` links can be retained. File, launch, JavaScript, remote-GoTo and other actions are discarded.
- Per document, bookmark import, internal-link import, external-link import and bookmark depth can be controlled in the inspector.

## Recent projects

- A local list under `%LOCALAPPDATA%\Docdesign5` stores project name, path, last-opened and last-edited timestamps.
- The compact `Zuletzt bearbeitete Projekte` area opens and switches projects directly.
- Missing or moved paths are clearly marked and can be removed from the list without deleting project data.
- An optional user-selected project root can be scanned for `bericht.yaml` projects. The scan is restricted to that root, excludes generated Docdesign folders, has a depth limit and never scans the whole disk implicitly.

## Version

- Product/package version: `5.0.4`
- Assembly/file version: `5.0.4.0`
- UI title/version: `Docdesign 5.0.4`
- Root output folder: `Fertig_Docdesign_5.0.4`
- Portable artifact name: `Docdesign_5.0.4_Windows_Portable_win-x64_net10.0.404.zip`
