# Docdesign 5.2.2 - Strukturklick navigiert zur PDF-Vorschau

Docdesign 5.2.2 ist ein gezielter Navigations-Bugfix auf Basis von 5.2.1. Es wurden keine neuen Dokument-, Revisions- oder PDF-Rendering-Funktionen hinzugefügt. Das Benutzerhandbuch 5.2.0 bleibt unverändert.

## Wiederhergestellte Navigation

Ein einfacher Klick in `Quellen & Berichtsstruktur` navigiert die vorhandene PDF-Vorschau jetzt wieder anhand der stabilen ObjectId-zu-physischer-Seitenspanne:

- aktives PDF-/DOCX-/Bild-/Textobjekt: erste physische Seite des Objekts;
- mehrseitiges Objekt: beim normalen Klick erste Seite;
- sichtbares Kapitel: physische Seite der tatsächlichen Kapitelüberschrift;
- Kapitel ohne sichtbare Überschrift: erstes aktives enthaltenes Element;
- Deckblatt, Inhaltsverzeichnis und Revisionsübersicht: jeweilige Frontmatter-Seite;
- deaktiviertes/ausgeblendetes Element: kein ungültiges Ziel; nächstes aktives Ziel mit kurzer Statusmeldung.

Die Navigation leitet das Ziel nicht aus sichtbaren oder revisionsabhängigen Seitenlabels ab.

## Unveränderte Interaktionen

- F5 behält weiterhin die relative zuvor betrachtete Seite eines mehrseitigen Objekts.
- Strg-/Umschalt-Mehrfachauswahl löst keinen Sprung pro hinzugefügtem Element aus.
- Klick/Pointerdown am Drag-Griff und tatsächliches Pointer-Drag lösen keinen Navigationssprung aus.
- Doppelklick öffnet weiterhin die Quelle bzw. klappt Kapitel auf/zu.
- Vorschau/TOC/Quell-Unterlesezeichen zu Struktur/Eigenschaften bleibt unverändert erhalten.

## Regressionstest

Die 5.2.2-Fixture kompiliert Deckblatt, TOC, Revisionsübersicht, sichtbares und unsichtbares Kapitel, mehrseitiges PDF mit Quell-Unterlesezeichen, mehrseitiges DOCX und ein deaktiviertes Objekt. Geprüft werden physische Ziele, F5-relative Seite, Mehrfachauswahl, Drag-and-drop und die bestehende Gegenrichtung.

## Geschützter Kern

Unverändert gegenüber 5.2.1:

- nativer Host und Dateidienste;
- PDF.js-Viewer/Renderer einschließlich 5.2.1-Cancellation-Fix;
- PDF-Compiler;
- Revisionsdatenkern und gespeichertes Revisionsformat;
- PDF.js, Worker, pdf-lib und Quell-Navigationsparser.

Funktional geändert wurde nur `Docdesign5/ui/app.js`; weitere Änderungen betreffen Versions-, Build-, Test- und Release-Metadaten.

## Version / Build

- Produktversion: `5.2.2`
- Assembly-/Dateiversion: `5.2.2.0`
- Ausgabeordner: `Fertig_Docdesign_5.2.2`
- BuildKit: Native Source BuildKit für .NET SDK 10.0.404 x64
