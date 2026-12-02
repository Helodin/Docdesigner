# Docdesign 5.1.0 - PDF-Anmerkungen und optionale Bilddokumente

Docdesign 5.1.0 baut auf dem ausgelieferten Stand 5.0.10 auf. Die pointerbasierte hierarchische Sortierung aus 5.0.10 und sämtliche Funktionen aus 5.0.8/5.0.7 bleiben erhalten.

## Quell-Anmerkungen aus PDF-Dateien

Für jedes PDF-Quellenobjekt ist **Quell-Anmerkungen übernehmen** standardmäßig aktiv. Drei Modi stehen zur Verfügung:

- **Anmerkungen anzeigen und in PDF erhalten**: Vorschau und Gesamt-PDF enthalten die remappten PDF-Annotationen einschließlich Kommentar-/Popup-Inhalten.
- **Nur anzeigen**: Vorschau enthält die Anmerkungen; die finale Gesamt-PDF nicht.
- **Nicht übernehmen**: weder Vorschau noch finale Gesamt-PDF übernehmen Quell-Anmerkungen.

Unterstützt werden Text/Sticky Note, FreeText/Textbox, Highlight, Underline, StrikeOut, Squiggly, Square, Circle, Line/Arrow, Ink/Freihand, Stamp und Popup. Vorhandene Appearance Streams werden samt abhängiger PDF-Objekte kopiert. Fehlt ein Appearance Stream, zeichnet Docdesign eine sichtbare Fallback-Markierung und behält das eigentliche Annotation Dictionary sowie Contents, Autor-/Betreffdaten und Popup-/Antwortbeziehungen bei.

Annotationen werden von der Quellseite auf die tatsächlich erzeugte physische Berichtsseite und deren skaliertes/positioniertes Quellrechteck abgebildet. Dies gilt auch bei unterschiedlichen Seitengrößen, Teilsegmenten und Quellseitenrotation. Link-Annotationen werden bewusst ausgeschlossen und weiterhin nur durch die vorhandene interne/externe Linklogik remappt, damit kein Link doppelt entsteht.

Die Quell-PDF wird niemals verändert. Docdesign liest sie bei jedem F5/Build neu ein. Externe Änderungen und neue Kommentare werden daher beim nächsten Build berücksichtigt.

## Optionaler Bild-/Screenshot-zu-Dokument-Workflow

PNG/JPG/Screenshot bleiben standardmäßig unverändert als Bildobjekt. Es gibt keine automatische Konvertierung vorhandener Bildobjekte.

Beim Einfügen stehen zur Wahl:

1. **Als Bildobjekt belassen (Standard)**
2. **Als annotierbares PDF anlegen**
3. **Als Word-Dokument anlegen**

Die Auswahl wird für das nächste Einfügen gemerkt, initial ist jedoch Bildobjekt eingestellt. Über das Kontextmenü eines Bildobjekts stehen zusätzlich **In annotierbares PDF umwandeln ...** und **In Word umwandeln ...** bereit. Bei einer späteren Konvertierung kann das neue Dokumentobjekt das Bildobjekt im Bericht ersetzen oder zusätzlich eingefügt werden; die Originalbilddatei wird in beiden Fällen nicht gelöscht.

### PDF-Modus

- PNG-basierte, verlustfreie Einbettung ohne JPEG-Neukomprimierung
- A0-A6, benutzerdefiniertes Format oder An Bild anpassen
- automatische oder manuelle Hoch-/Quer-Ausrichtung
- dauerhafte Speicherung unter `.Docdesign/generated/pdf`
- Behandlung als normales PDF-Quellenobjekt mit standardmäßig aktivierter Quell-Anmerkungsübernahme
- kein Cache anstelle der bearbeiteten Quelle: PDF-XChange/Adobe-Änderungen an genau dieser Datei werden bei F5 neu gelesen

### Word-Modus

- minimales DOCX mit PNG-Einbettung und gewähltem Papierformat
- dauerhafte Speicherung unter `.Docdesign/generated/word`
- Behandlung als normales Word-Quellenobjekt
- die bestehende Word-zu-PDF-Konvertierung und Cache-Invalidierung bleiben maßgeblich

## Stabiler Kern

Unverändert blieben `Program.cs`, `MainForm.cs`, `ProjectService.cs`, `WordConversionService.cs`, PDF.js, der PDF.js-Worker, `annotation_viewer.mjs` und `source_navigation.mjs`. Die nativen Erweiterungen sind in `ImageDocumentService.cs` isoliert; `NativeHostService.cs` erhielt nur die zugehörigen Dispatch-Aufrufe und Bilddateiauswahl. Der vorhandene PDF-Viewer-/Preview-Kern wurde nicht verändert.

## Abnahme

- Fixture mit 12 Annotationsobjekten auf früher, mittlerer und später Seite
- Text/Popup/FreeText/Markup/Square/Circle/Line-Arrow/Ink/Stamp
- Appearance Stream plus Fallbacks ohne Appearance Stream
- gedrehte Seite und drei unterschiedliche Seitengrößen
- Erhalten, Nur anzeigen und Nicht übernehmen separat geprüft
- externe Link-Annotation neben Quell-Anmerkungen ohne Doppelverarbeitung geprüft
- A4-Bild-PDF enthält das originale 1024 x 1024 PNG lossless als Flate-kodiertes RGB-Bild
- bestehende Seitenmodell-, Link-, Lesezeichen-, TOC-, Kopf-/Fußzeilen- und Pointer-Sortier-Regressionen werden weiterhin ausgeführt

## Version / Build

- Produktversion: `5.1.0`
- Assembly-/Dateiversion: `5.1.0.0`
- Buildausgabe: `Fertig_Docdesign_5.1.0`
- erforderliches SDK: `.NET SDK 10.0.404 x64`
