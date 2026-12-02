# Docdesign 5.2.5 - bearbeitbarer Arbeitsstand nach eingefrorener Revision

Docdesign 5.2.5 basiert auf dem erfolgreich kompilierten 5.2.4 Compile-Fixed-R2-Stand. Der Bugfix trennt eingefrorene historische Revisionen vom bearbeitbaren Arbeitsstand der nächsten Revision. Das Benutzerhandbuch 5.2.0 bleibt unverändert.

## Korrigierter Normalworkflow

Nach erfolgreichem Einfrieren von Revision 0 wird unmittelbar ein eigenständiger, bearbeitbarer **Arbeitsstand für Revision A** erzeugt. Revision 0 bleibt unverändert eingefroren und schreibgeschützt.

Der normale Ablauf lautet:

1. Revision 0 bearbeiten und einfrieren.
2. Arbeitsstand Revision A wird automatisch bearbeitbar.
3. Quellen, Struktur, Eigenschaften, Seitenbereiche und Dokumente ändern.
4. `Änderungen prüfen` vergleicht den Arbeitsstand A mit der zuletzt eingefrorenen Revision 0.
5. Änderungen beschreiben und bestätigen.
6. Revision A einfrieren.
7. Arbeitsstand Revision B wird automatisch bearbeitbar.

Der Befehl `Einfrierung bewusst aufheben` bleibt ausschließlich die Sonderfunktion zur Korrektur einer bereits eingefrorenen historischen Revision.

## Zustandsmodell

Ein Arbeitsstand besitzt:

- `baseRevision`: zuletzt eingefrorene historische Revision;
- `targetRevision`: Zielcode des bearbeitbaren Arbeitsstands;
- `changesReviewed`: Freigabe nach Delta-Prüfung und Beschreibungen.

Eingefrorene Revisionen und Arbeitsstände verwenden getrennte Konfigurationen. Das Erzeugen oder Bearbeiten eines Arbeitsstands verändert weder historische Revisionsmetadaten noch archivierte PDF-/Snapshot-Dateien.

## UI

Die Revisionsverwaltung unterscheidet sichtbar:

- `Revision 0 - eingefroren` bzw. `Revision A - eingefroren`;
- `Arbeitsstand für Revision A - bearbeitbar` bzw. `Arbeitsstand für Revision B - bearbeitbar`.

Historische Stände können über `Stand anzeigen` schreibgeschützt geladen werden. `Zum Arbeitsstand Revision X zurückkehren` stellt die zuvor gespeicherte bearbeitbare Arbeitskonfiguration wieder her. Historische Ansichten können weder gespeichert, neu gescannt noch kompiliert werden; zum PDF-Inhalt dient die archivierte Revisions-PDF.

## Änderungserkennung

`Änderungen prüfen` verwendet das Manifest der `baseRevision` und erkennt im Arbeitsstand:

- geänderte Quelldateien und Dokumentaustausch;
- neue und entfallene Dokumente;
- Aktiv-/Deaktivstatus;
- Seitenbereichsänderungen;
- Reihenfolge, Ebenen, Titel, Kapitel und sonstige Berichtsstruktur.

Nach Prüfung werden Revisionsseitenlabels, Annotationen und Revisionsübersicht wie bisher vorbereitet. Ein Arbeitsstand ab Revision A kann erst eingefroren werden, wenn seine Änderungen geprüft und beschrieben wurden.

## Migration vorhandener Projekte

Wird ein mit 5.2.4 eingefrorenes Projekt geöffnet, legt 5.2.5 automatisch den nächsten bearbeitbaren Arbeitsstand aus der eingefrorenen Basis an. Der historische Stand wird dabei nicht verändert.

## Abnahme

Geprüfter Pflichtablauf:

- neues Projekt;
- Revision 0 einfrieren;
- Arbeitsstand A bearbeiten;
- Dokument A austauschen und Seitenbereich ändern;
- Dokument B entfallen lassen;
- Dokument C neu hinzufügen;
- Struktur/Reihenfolge/Ebene ändern;
- Delta erkennt geändert, neu, entfallen und Strukturänderung;
- Revision A einfrieren;
- Arbeitsstand B bearbeiten;
- Revision 0/A/Arbeitsstand B umschalten;
- historische Records, PDF-Pfade und Snapshots bleiben byte-/wertgleich;
- `Einfrierung bewusst aufheben` wird im Normalworkflow nicht verwendet.

## Beibehaltene Funktionen

- transaktionaler Freeze und Compile-Fix aus 5.2.4;
- Revisionsübersicht und historischer Cutoff;
- revisionsabhängige Seitenlabels;
- TOC, Quell-Outlines und interne Links;
- Annotationen und Mapping;
- PDF-Seitenbereiche und DOCX-Konvertierung;
- PDF.js-Cancellation-Fix;
- Packaging-Hotfix mit normalen gequoteten Robocopy-Pfaden.

## Version / Build

- Produktversion: `5.2.5`
- Assembly-/Dateiversion: `5.2.5.0`
- Ausgabeordner: `Fertig_Docdesign_5.2.5`
- BuildKit: Native Source BuildKit für .NET SDK 10.0.404 x64
