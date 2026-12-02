# Docdesign 5.3.0 – Textobjekt Phase 2

Docdesign 5.3.0 baut additiv auf dem bestätigten 5.2.8-Stand auf. Der native PDF-Viewer, Revisions-Freeze/Thaw, Projektformat, Word-Konvertierung sowie die bestehenden Text-, Markdown- und HTML-Renderer bleiben erhalten. Das Benutzerhandbuch 5.2.0 wurde nicht verändert.

## Neu

- Text-/Codeeingabe im Eigenschaftenbereich nach oben verschoben.
- Klarer Formatumschalter: Text, Markdown, HTML, LaTeX.
- Große schlichte Eingabe, manuelle Vorschau/Aktualisierung, sichtbare Fehlerdiagnose.
- Dialog **Unterstützte Syntax / KI-Kompatibilität** für alle vier Modi.
- Versionsgebundener Button **KI-Prompt kopieren**.
- Modularer lokaler LaTeX-Adapter für `pdflatex`/`lualatex` auf Windows.
- Offline-Rendering ohne Shell-Escape; keine Netzwerkressourcen oder externen Prozesse aus TeX-Code.
- Laufzeit-Selbsttests für amsmath, amssymb, mathtools, physics, siunitx, xcolor, graphicx, TikZ und PGFPlots.
- Pakete werden erst nach bestandenem Test in die verwaltete Präambel aufgenommen; PGFPlots wird nicht pauschal aktiviert.
- LaTeX/TikZ-Ausgabe wird als PDF/Vektor in Vorschau und finalen Bericht übernommen.
- Verständliche Compilerdiagnose mit Zeilenhinweis, soweit die Engine ihn liefert.
- Cache anhand von Profil, Engine, getesteten Paketen, Code und Optionen.
- Optionale globale Texttypografie und lokale Windows-Schriftenerkennung mit transparenten PDF-Fallbacks.
- Text-/Format-/Typografieänderungen fließen in das Revisionsmanifest ein.

## Sicherheit und Grenzen

Docdesign bleibt eine einfache Codeeingabe. Es gibt keinen Formeleditor, keinen grafischen Editor und keinen TikZ-Assistenten. Vollständige TeX-Dokumente, eigene Präambeln, `\input`, `\include`, Datei-I/O und Shell-Befehle sind gesperrt. Bilder dürfen nur relativ unter `assets/` liegen. HTML/SVG-Sicherheitsregeln bleiben unverändert; SVG im HTML-Textobjekt bleibt gesperrt.

Das BuildKit enthält bewusst keine ungeprüfte TeX-Distribution. Es erkennt eine lokale TeX-Live-/MiKTeX-Installation oder eine bewusst unter `runtime\latex\bin\windows` bereitgestellte und lizenzkonform getestete portable Laufzeit. Ohne lokale Engine bleibt der Status **Nicht getestet** und LaTeX zeigt eine konkrete Installationsdiagnose.

## Version und Build

- Produktversion: `5.3.0`
- Assembly-/Dateiversion: `5.3.0.0`
- Ziel: `.NET SDK 10.0.404`, `net10.0-windows10.0.19041.0`, `win-x64`, self-contained
- Ausgabeordner: `Fertig_Docdesign_5.3.0`
