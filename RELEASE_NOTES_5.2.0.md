# Docdesign 5.2.0 - Revisionsverwaltung und integrierte Dokumentation

Docdesign 5.2.0 basiert direkt auf dem bestätigten 5.1.2-BuildKit (SHA-256 `adc2dc1f7bb3b9627d8b2099954d6a5b293f793309dd91fe8277471bf7ef159b`). Der geschützte native Host, PDF.js-Viewer, Worker, pdf-lib, Dateidienste und Quell-Navigationsparser blieben byteidentisch.

## Revisionsverwaltung

- Revision 0 mit automatischer Beschreibung `Erstausgabe` einfrieren.
- Standardfolge 0, A-Z und AA-ZZ.
- SHA-256-basierte Erkennung neuer, geänderter und entfallener Dokumente.
- Stabile Dokument-IDs und Dokument-/Seitenmanifeste.
- Gesamtbeschreibung pro Revision und Einzelentscheidung pro erkannter Änderung.
- Keine Übernahme vor ausdrücklicher Bestätigung.
- Eingefrorene Gesamt-PDF und Konfigurationssnapshot unter `Revisionen/Rev_<Code>`.
- Bewusstes Auftauen mit Warnung, Pflichtgrund und Wiederherstellungspunkt.
- Archivierte Revisions-PDFs schreibgeschützt anzeigen, ohne Projektdateien zu verändern.

## Austauschseiten und Remapping

- Physischer PDF-Index bleibt strikt vom sichtbaren/logischen Label getrennt.
- Geänderte Seiten erhalten z. B. `3A`, später `3B`.
- Eingefügte Zusatzseiten erhalten z. B. `3.1A`, ohne unveränderte Folgeseiten umzunummerieren.
- Entfallene Seiten-Slots werden reserviert und nicht als neue Seitenidentität wiederverwendet.
- TOC, PDF-Lesezeichen, interne Quelllinks und sichere externe Links bleiben physisch remappt.
- Annotationen bleiben an Dokument-ID und logische Seite gebunden; unklare Zuordnungen werden als prüfpflichtig gespeichert.

## Revisionsübersicht

- Eigenes, unabhängig schaltbares Frontmatter-Dokument.
- Reihenfolge: Deckblatt, Inhaltsverzeichnis, Revisionsübersicht, Inhalte.
- Chronologische Revisionen mit Datum, Gesamtanlass, betroffenen Dokumenten/Seiten und Einzelbeschreibungen.
- Historischer Cutoff: Revision A enthält keine Informationen aus B.
- Daten werden unabhängig von der PDF in der Projektkonfiguration und den Revisionssnapshots gespeichert.

## Benutzerhandbuch

- 27-seitiges bebildertes PDF-Handbuch unter `ui/help/Docdesign_Benutzerhandbuch_5.2.0.pdf`.
- Neun annotierte Screenshots der finalen UI.
- Oberfläche, Dokumente, Einstellungen, Links, Outlines, Annotationen, Revisionsablauf 0-A, Austauschseiten, Revisionsübersicht, Grenzen, Fehlerbehebung und reale Versionshistorie.
- Dezentes Hilfe-Symbol links oben öffnet das Handbuch im integrierten Fenster, ohne das Projekt zu verändern.
- Klare Fehlermeldung, falls die PDF-Datei fehlt.

## Automatisierte Abnahme

- 29/29 JavaScript-/Python-Tests bestanden.
- 0-A-B-Test mit geändertem, neuem, entfallenem und mehrseitigem Dokument bestanden.
- Quell-Outline, interner Quelllink, sichtbares TOC und PDF-Annotation im Revisionslauf erhalten.
- 119-Outline-/123-Link-Regressionsfixture bestanden.
- 48 während der vollständigen Paketprüfung erzeugte PDFs mit `qpdf --check` fehlerfrei.
- Handbuch: 27 Seiten, 66 PDF-Outline-Einträge, eingebettete Unicode-Schriften, keine leeren Seiten, `qpdf --check` bestanden.

## Build

- Produktversion: `5.2.0`
- Assembly-/Dateiversion: `5.2.0.0`
- Buildausgabe: `Fertig_Docdesign_5.2.0`
- erforderliches SDK: `.NET SDK 10.0.404 x64`
- Windows-Publish ist in der Linux-Prüfumgebung nicht ausführbar; der Native Source BuildKit enthält den reproduzierbaren Windows-Buildpfad.
