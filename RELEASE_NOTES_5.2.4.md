# Docdesign 5.2.4 - transaktionales Einfrieren von Revision 0

Docdesign 5.2.4 basiert auf dem veröffentlichten 5.2.3-Stand. Der Bugfix beseitigt den reproduzierbaren Fehler `The node already has a parent` beim Einfrieren einer Revision. Das Benutzerhandbuch 5.2.0 bleibt unverändert.

## Root Cause

`NativeHostService.FreezeRevision` las das bereits an `revisionObject` gebundene `JsonArray revisions` und wies dieselbe Node-Instanz anschließend nochmals mit `revisionObject["revisions"] = revisions` zu. `System.Text.Json.Nodes.JsonNode.AssignParent` verweigert das Reparenting und warf `InvalidOperationException: The node already has a parent`.

Zu diesem Zeitpunkt waren PDF und Snapshot bereits teilweise in den endgültigen Revisionsordner geschrieben. Gleichzeitig hatte die UI vor dem eigentlichen Commit schon einen geöffneten/pending Datensatz in die Live-Konfiguration eingefügt.

## Korrektur

- Für die Revisionsliste wird immer ein frisches `JsonArray` erzeugt.
- Bestehende Revisionsdatensätze werden ausschließlich per `DeepClone()` übernommen.
- Der aktuelle Record und die Host-Antwort verwenden ebenfalls frische/gekoppelte Kopien.
- Kein bereits parented `JsonNode`, `JsonArray` oder `JsonObject` wird einem zweiten Parent zugewiesen.
- Der PDF-Compiler verwendet weiterhin für Cover, TOC, Revisionsübersicht und Inhalte jeweils frische PDF-Dokumente und `copyPages` in das Zieldokument.

## Transaktionaler Freeze

Vor dem Commit werden in einem temporären Transaktionsordner erzeugt und validiert:

- archivierte Revisions-PDF mit `%PDF-`-Signatur;
- vollständiger `bericht.snapshot.json`;
- eigenständige `revision.json`;
- zukünftige Projektkonfiguration.

Erst danach werden Archivordner und `bericht.yaml` atomar in den endgültigen Stand verschoben. Ein vorhandener Revisionsordner und die bisherige Projektkonfiguration werden während des Commits gesichert. Bei jedem Fehler werden beide zurückgerollt; Temp-Dateien werden entfernt.

Ein dauerhaftes Protokoll unter `.Docdesign/logs/revision-freeze.log` enthält Revision, Phase, Quell-/Zielpfade und den vollständigen Stacktrace.

## UI-Zustand

- Ein pending Record wird nur in einer isolierten Kandidatenkonfiguration erzeugt.
- Die Live-Konfiguration bleibt bis zum erfolgreichen Host-Commit geöffnet und unverändert.
- Erst die erfolgreich zurückgegebene Commit-Konfiguration setzt Status `eingefroren`.
- Bei Fehler wird der ursprüngliche geöffnete Zustand wieder gerendert.
- Ein erneuter Freeze-Versuch beginnt ohne halbfertigen Datensatz.

## Abnahme

Geprüft wurden:

- neues Projekt, Revision 0 und `Erstausgabe`;
- Deckblatt, TOC und Revisionsübersicht;
- PDF mit 120 Outlines und 105 internen Links;
- PDF-Annotationen;
- DOCX-Konvertierung;
- PDF-Seitenbereich 2-4 und DOCX-Seitenbereich 5-6;
- zweimalige identische Revisions-PDF-Erzeugung;
- injizierter Commitfehler mit vollständigem Rollback;
- erfolgreicher Wiederholungsversuch;
- Revision A nach eingefrorener Revision 0;
- keine `node already has a parent`-Exception.

## Geschützter Kern

Unverändert gegenüber 5.2.3:

- WinForms/WebView2-Hostaufbau und Message-Dispatch;
- PDF.js-Viewer/Renderer;
- Word- und Bilddienste;
- Browser-PDF-Compiler;
- Revisionsmanager und gespeichertes Revisionsschema;
- PDF.js, Worker, pdf-lib und Quell-Navigationsparser.

Die einzige native Änderung ist auf den bestehenden revisionsspezifischen Archivierungspfad `FreezeRevision` sowie dessen private Validierungs-/Rollback-Helfer begrenzt. Es gibt keine Änderung am allgemeinen Host-, Viewer- oder Compilerverhalten.

## Version / Build

- Produktversion: `5.2.4`
- Assembly-/Dateiversion: `5.2.4.0`
- Ausgabeordner: `Fertig_Docdesign_5.2.4`
- BuildKit: Native Source BuildKit für .NET SDK 10.0.404 x64
