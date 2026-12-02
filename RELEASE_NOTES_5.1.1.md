# Docdesign 5.1.1 - Mehrfachauswahl und bidirektionale Vorschau-Navigation

Docdesign 5.1.1 ist ein gezielter Bugfix auf Basis von 5.1.0. Es wurden keine zusätzlichen fachfremden Funktionen aufgenommen. Die PDF-Annotationslogik und der optionale Bild/Screenshot-zu-PDF/DOCX-Workflow aus 5.1.0 bleiben erhalten.

## Behobene Regression: Mehrfachauswahl

Die Root Cause ist in `ROOT_CAUSE_5.1.0_MULTI_SELECTION.md` dokumentiert: Die pointerbasierte Sortierung setzte bereits bei `pointerdown` eine Einzelauswahl und Pointer-Capture. Dadurch waren Strg-/Umschalt-Klick bereits zerstört, bevor das normale Click-Ereignis ausgeführt wurde.

5.1.1 trennt Klick und Drag wieder sauber:

- `pointerdown` erzeugt nur einen Drag-Kandidaten.
- Auswahl und Pointer-Capture werden erst nach Überschreiten der Fünf-Pixel-Drag-Schwelle gesetzt.
- Strg+Klick fügt einzelne Elemente hinzu oder entfernt sie.
- Umschalt+Klick wählt den sichtbaren zusammenhängenden Bereich zwischen stabilem Anker und Ziel.
- Strg+A wählt alle verschiebbaren Elemente der aktuellen sichtbaren Liste; Deckblatt und Inhaltsverzeichnis bleiben ausgeschlossen und geschützt.
- Einfachklick setzt eine Einzelauswahl.
- Drag auf einem ausgewählten Element bewegt die gesamte Auswahl als zusammenhängenden Block.
- Drag auf einem nicht ausgewählten Element schaltet erst bei tatsächlichem Drag sinnvoll auf dieses eine Element um.
- Checkbox, Chevron, Doppelklick und Kontextmenü löschen eine bestehende Mehrfachauswahl nicht unbeabsichtigt.
- Doppelklick bricht den kurz verzögerten Einfachklick ab und öffnet die Quelle bzw. klappt ein Kapitel, ohne vorher die Mehrfachauswahl zu reduzieren.
- Alle ausgewählten Zeilen sind markiert; Fokus und Bereichsanker besitzen zusätzliche eindeutige Markierungen.

## Stapelbearbeitung

Der Eigenschaftenbereich verwendet weiterhin gemeinsame Werte bzw. `Gemischt`. Nur tatsächlich geänderte Eigenschaften werden auf die Auswahl geschrieben. Getestet wurden insbesondere:

- Aktivierung
- Titelanzeige
- TOC-/Lesezeichensichtbarkeit
- Papierformat
- Orientierung
- Kopf-/Fußzeilenmodus und einzelne Kopf-/Fußzeilenschalter

Nicht geänderte individuelle Titel, Orientierungen und andere Objektwerte bleiben unverändert.

## Bidirektionale Auswahl- und Navigationssynchronisation

### Struktur -> Vorschau bei F5

Vor einer Vorschauaktualisierung merkt sich Docdesign:

- die fokussierte ObjectId der aktuellen Auswahl,
- die aktuell betrachtete physische Seite,
- den relativen physischen Seitenindex innerhalb des ausgewählten Objekts.

Nach der Neuerzeugung springt die Vorschau wieder zur entsprechenden Objektseite. Bei mehrseitigen PDF-/Word-Objekten bleibt die relative Seite erhalten, soweit sie weiterhin existiert. Ist das Objekt deaktiviert oder entfernt, wird das nächste aktive Strukturelement gewählt und der Grund kurz angezeigt. Der vorhandene Busy-/Queue-Mechanismus verhindert weiterhin parallele F5-Builds.

### Inhaltsnavigation -> Struktur/Eigenschaften

Ein Klick in der Docdesign-Inhaltsnavigation:

- navigiert zur PDF-Seite,
- setzt zugleich eine Einzelauswahl in `Quellen & Berichtsstruktur`,
- klappt notwendige Elternkapitel auf,
- scrollt die Zeile ins Sichtfeld,
- zeigt deren Eigenschaften.

Bei importierten Quell-PDF-Unterlesezeichen wird das übergeordnete PDF-Quellenobjekt ausgewählt; der konkrete Quell-Unterpunkt wird im Eigenschaftenhinweis angezeigt.

### PDF-Vorschau -> Struktur/Eigenschaften

Ein Klick auf eine gerenderte PDF-Seite verwendet die stabilen Objektregionen des finalen Seitenmodells:

- bei mehreren Elementen wird die angeklickte Bounding-Box getroffen,
- ein Klick auf Seitenhintergrund nimmt das primäre/oberste Element,
- Deckblatt und Inhaltsverzeichnis wählen die geschützten Frontmatter-Einträge.

Die Zuordnung wird nicht aus sichtbaren Seitennummern abgeleitet. Der Compiler liefert `objectMap` mit ObjectId, physischer Seite und normalisierten Bounding-Boxen sowie `objectPageSpans` mit stabilen Seitenspannen.

## Automatisierte Abnahme

Neue Tests decken ab:

- Strg+Klick hinzufügen/entfernen
- stabiler Umschalt-Bereich über Kapitel, Unterkapitel und Kinder
- Strg+A ohne Frontmatter
- Mehrfach-Drag und Drag eines nicht ausgewählten Elements
- Checkbox, Chevron, Doppelklick und Kontextmenü
- gemischte Werte und Stapelbearbeitung ohne Überschreiben unveränderter Felder
- JSON-Roundtrip sowie F5-/Final-PDF-Reihenfolge nach Mehrfach-Drag
- Deckblatt, TOC, Kapitel, mehrseitiges PDF, mehrseitiges Word, Quell-Lesezeichen, deaktiviertes Element und zwei Objekte auf einer physischen Seite
- Bounding-Box-Hit-Test, Quell-Lesezeichen-Elternauswahl, relative F5-Seite und Fallback auf das nächste aktive Objekt

## Stabiler Kern

Nicht geändert wurden:

- `Program.cs`
- `MainForm.cs`
- `NativeHostService.cs`
- `ProjectService.cs`
- `WordConversionService.cs`
- `ImageDocumentService.cs`
- PDF.js und Worker
- pdf-lib
- `annotation_viewer.mjs`
- `source_navigation.mjs`

Geändert wurden nur UI-Auswahlsteuerung, Styles/Versionstexte und das bestehende Browser-Compiler-Seitenmodell für die stabile ObjectId-/Bounding-Box-Zuordnung.

## Version / Build

- Produktversion: `5.1.1`
- Assembly-/Dateiversion: `5.1.1.0`
- Buildausgabe: `Fertig_Docdesign_5.1.1`
- erforderliches SDK: `.NET SDK 10.0.404 x64`
