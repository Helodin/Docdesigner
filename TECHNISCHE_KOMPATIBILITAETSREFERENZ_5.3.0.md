# Docdesign 5.3.0 – Technische Kompatibilitätsreferenz

Diese Referenz beschreibt ausschließlich den ausgelieferten Stand. Das bestehende Benutzerhandbuch 5.2.0 bleibt unverändert.

## Statusbegriffe

- **Vollständig:** Der definierte Kompatibilitätstest wurde mit der aktuell erkannten lokalen Laufzeit bestanden.
- **Teilweise:** Ein bewusst begrenzter Teil des Formats wird verarbeitet.
- **Nicht unterstützt:** Der definierte Test ist fehlgeschlagen oder die Funktion ist gesperrt.
- **Nicht getestet:** Für diesen Windows-Rechner liegt noch kein bestandener Laufzeittest vor.

## Text

**Teilweise unterstützt.** Klartext und Zeilenumbrüche. Globale Typografie gilt nur ohne explizitere Formatierung. Der klassische PDF-Pfad verwendet PDF-Standardschrift-Fallbacks; nicht abbildbare Unicode-Zeichen können ersetzt werden.

## Markdown

**Teilweise unterstützt.** Überschriften, fett, kursiv, einfache Listen, Tabellen, Blockzitate, Trennlinien, Inline-Code, Codeblöcke und HTTP(S)-/mailto-/Ankerlinks. Keine Markdown-Bilder, Fußnoten, Aufgabenlisten, Plugins oder Markdown-Mathematik. Der vorhandene Renderer wurde nicht ausgetauscht.

## HTML

**Teilweise unterstützt.** Sichere Text-/Tabellen-/Linkelemente und lokale PNG/JPEG-Bilder unter `assets/`. Scripts, Ereignishandler, iframes, Formulare, Netzwerkressourcen, SVG, MathML und aktive Inhalte bleiben gesperrt. Explizite CSS-Angaben werden nicht durch Defaults ersetzt.

## LaTeX / TikZ

Profil: `Docdesign-LaTeX-1.0 / 5.3.0`.

Docdesign 5.3.0 liefert einen modularen Adapter für eine **lokal vorhandene** `pdflatex`- oder `lualatex`-Engine. Das Rendern läuft ohne Shell-Escape, ohne Netzwerkzugriff und mit eingeschränkten Ein-/Ausgabepfaden. Eine nicht verifizierte TeX-Distribution ist bewusst nicht Bestandteil des Source BuildKits.

Die Anwendung kompiliert vor der ersten Verwendung getrennte Profiltests für:

- `amsmath`
- `amssymb`
- `mathtools`
- `physics`
- `siunitx`
- `xcolor`
- `graphicx`
- TikZ
- PGFPlots

Nur bestandene Tests werden als **Vollständig** markiert und in die verwaltete Präambel aufgenommen. PGFPlots bleibt sonst **Nicht unterstützt** bzw. **Nicht getestet**. Der Status ist im Dialog **Unterstützte Syntax / KI-Kompatibilität** sichtbar und wird in den kopierten KI-Prompt übernommen.

Zulässig ist Dokumentinhalt, nicht ein vollständiges TeX-Dokument. `\documentclass`, `\usepackage`, `\input`, `\include`, Datei-I/O und Shell-Befehle sind gesperrt. Lokale Bilder sind nur als `\includegraphics{assets/datei.png}` für PNG, JPEG oder PDF zulässig.

## Ausgabe und Cache

LaTeX/TikZ wird als PDF erzeugt und als PDF-Seite in Vorschau und Bericht übernommen; Vektorinhalt bleibt Vektorinhalt. Der Cache-Schlüssel enthält Profilversion, Engineversion, getestete Pakete, Code und Renderingoptionen. Bestehende Text-/Markdown-/HTML-Pfade werden dadurch nicht verändert.

## Schriften

Installierte Windows-Schriftfamilien werden lokal aufgelistet. Der klassische Text-PDF-Pfad bildet Arial-/Sans-Serif-ähnliche Schriften auf Helvetica, Times-/Serif-ähnliche Schriften auf Times Roman und Courier-/Mono-ähnliche Schriften auf Courier ab. Beliebige lokale Schriften werden in 5.3.0 nicht eingebettet. LaTeX-Schriften bleiben von der allgemeinen Texttypografie getrennt. Computer Modern, Latin Modern, Latin Modern Math, New Computer Modern und CMU werden nur als lokal verfügbar angezeigt, wenn Windows sie tatsächlich meldet.
