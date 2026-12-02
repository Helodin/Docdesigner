# Docdesign 5.0.9

Docdesign 5.0.9 basiert auf dem veröffentlichten Stand 5.0.8 und behebt gezielt die Regression beim Verschieben der Einträge unter **Quellen & Berichtsstruktur**. Die individuellen Kopf-/Fußzeileneinstellungen aus 5.0.8 bleiben vollständig erhalten.

## Wiederhergestelltes Drag-and-drop

- Einzelne PDF-, Word-, Bild- und Textobjekte lassen sich wieder nach oben oder unten verschieben.
- WebView2 erhält beim Dragstart nun explizit einen Docdesign- und Text-Payload. Damit startet der native HTML-Drag zuverlässig.
- Die Griffzone und die gesamte ungeschützte Quellenzeile bleiben ziehbar.
- Deaktivierte und ignorierte Quellen bleiben verschiebbar.

## Kapitel und Hierarchie

- Ein Kapitel bzw. Unterkapitel wird immer gemeinsam mit seinem vollständigen, zusammenhängenden Kinderblock verschoben.
- Ein Kapitel kann nicht in einen eigenen Nachfahren verschoben werden.
- Dokumente und Kapitel können an drei eindeutig markierte Ziele abgelegt werden:
  - **vor** einem Eintrag: rote Linie oberhalb;
  - **nach** einem Eintrag bzw. Kapitelblock: rote Linie unterhalb;
  - **in** ein Kapitel: roter Rahmen und hinterlegte Kapitelzeile.
- Beim Einfügen in bzw. Herausziehen aus Kapiteln werden die Gliederungsebenen des gesamten bewegten Blocks konsistent angepasst.
- Mehrfachauswahlen werden in ihrer bisherigen relativen Reihenfolge als ein Block verschoben; bereits in einem ausgewählten Kapitel enthaltene Kinder werden nicht dupliziert.

## Geschützte Einträge und Interaktionen

- Deckblatt und Inhaltsverzeichnis bleiben virtuelle, feste Frontmatter-Einträge. Sie sind weder ziehbar noch gültige Drop-Ziele und werden nicht in `config.entries` einsortiert.
- Einfachklick bleibt Auswahl.
- Doppelklick ist nun als eigener `dblclick`-Handler getrennt: Datei öffnet die Originalquelle; Kapitel klappt auf bzw. zu.
- Checkbox-Klicks ändern weiterhin den Aktivstatus, ohne die Zeilenauswahl auszulösen. Es gibt keinen neuen `pointerdown`-/`mousedown`-Handler, der Dragstarts verhindert.

## Persistenz und Ausgabe

- Reihenfolge und Ebenen werden direkt in `config.entries` geändert und über den vorhandenen atomaren Projekt-Speicherpfad in `bericht.yaml` persistiert.
- F5-Vorschau, Projekt-Neustart, Vorschau und finale PDF verwenden dieselbe gespeicherte Reihenfolge.
- Inhaltsverzeichnis, automatische Gliederungsnummern, PDF-Lesezeichen, finale Seitenreihenfolge, Seitenmodell und importierte interne Quell-Links folgen der neuen Struktur.
- Objektbezogene `headerFooterOverride`-Werte aus 5.0.8 bleiben beim Verschieben byte-/wertgleich am Objekt erhalten.

## Abnahmetests

- Einzelobjekt nach oben/unten.
- Kapitel und Unterkapitel einschließlich Kinderblock.
- Dokument in ein Kapitel und aus einem Kapitel heraus.
- Mehrfachauswahl als Block, einschließlich deaktiviertem Objekt.
- Geschütztes Deckblatt/TOC und Zyklusvermeidung.
- JSON-Persistenzrunde für Reihenfolge, Ebenen und 5.0.8-Kopf-/Fußzeilenwerte.
- Gemeinsamer PDF-Test mit PDF, simuliertem DOCX-Konvertat, Bild und deaktivierter Quelle.
- Geprüfte Ausgabe-Reihenfolge in TOC, Navigation/Lesezeichen, physischem Seitenmodell und PDF-Text.
- Interner Link des verschobenen Quell-PDFs wurde von finaler Seite 3 auf Seite 4 korrekt remappt.
- Vorschau und finale PDF lieferten identische Navigation, Seitenabbildung und Gesamtseitenzahl.
- Vollständige vorhandene 5.0.8-/5.0.7-Regression bestanden.

## Stabiler Kern

Byte-identisch zu 5.0.8 geblieben sind:

- `Program.cs`, `MainForm.cs`
- `ProjectService.cs`, `NativeHostService.cs`, `WordConversionService.cs`
- PDF.js, PDF.js-Worker, pdf-lib, Annotationsviewer und Source-Navigation-Parser
- `browser_compiler.js`
- Anwendungsmanifest

Geändert wurden für den Funktionsfix ausschließlich `app.js`, `styles.css` und `index.html`; weitere Änderungen betreffen nur Version, Tests und Dokumentation.

## Version

- Produkt-/Paketversion: `5.0.9`
- Assembly-/Dateiversion: `5.0.9.0`
- UI: `Docdesign 5.0.9`
- Buildausgabe: `Fertig_Docdesign_5.0.9`
- BuildKit: `Docdesign_5.0.9_Native_Source_BuildKit_NET10.0.404_win-x64_FINAL.zip`
