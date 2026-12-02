# Docdesign 5.2.7 - funktionierendes Öffnen historischer Revisionen

Docdesign 5.2.7 basiert auf dem veröffentlichten 5.2.6-Stand. Der Bugfix repariert den sichtbaren, aber reaktionslosen Befehl `Revision wieder zur Bearbeitung öffnen`. Das Benutzerhandbuch 5.2.0 bleibt unverändert.

## Root Cause

`thawActiveRevision()` suchte vor dem Bestätigungsdialog mit `revisionRecord()` nach dem ausgewählten Revisionsdatensatz. Bei der im echten System beobachteten Inkonsistenz war oben Revision 0 als eingefroren aktiv, während `revision.revisions` leer war. Die Funktion führte dann ein stilles `return` aus:

- kein Warnungsdialog;
- kein nativer Request;
- keine Status-/Fehlermeldung;
- kein Protokolleintrag.

Zusätzlich erzeugte 5.2.6 den Korrektur-Arbeitsstand nur im Browser und rief die vorhandene native `thawRevision`-Methode nicht auf.

## Korrektur

- Der Bestätigungsdialog erscheint unmittelbar nach Prüfung des eingefrorenen Status, noch vor Snapshot-/Katalogvalidierung.
- Fehlende Listeneinträge einer aktiv eingefrorenen Revision werden aus dem aktiven Snapshot rekonstruiert und in der Liste sichtbar gemacht.
- Der rekonstruierte Datensatz enthält Revisionscode, Datum, Beschreibung, Snapshot, Manifest soweit vorhanden und den konventionellen Archiv-PDF-Pfad.
- Nach Bestätigung und Pflichtbegründung wird die Original-PDF als separate Wiederherstellungskopie gesichert.
- Anschließend ruft und `await`et die UI den nativen Request:

```text
thawRevision({ config, reason, revision, correctionMode: true })
```

- Erst eine erfolgreiche native Antwort aktiviert den `Korrektur-Arbeitsstand Revision X`.
- Backend-, Snapshot-, PDF-Sicherungs- und Validierungsfehler erzeugen eine konkrete sichtbare Fehlermeldung mit Revisionscode; zusätzlich wird der Stack in der Konsole protokolliert.
- Der Revisionslog erhält einen `thaw`-Eintrag.

## UI- und Zustandsverhalten

- Der obere Button ist in jeder ausgewählten eingefrorenen historischen Revision sichtbar und aktiv.
- Jede Zeile der Revisionsliste besitzt ebenfalls `Revision wieder zur Bearbeitung öffnen`.
- Nach erfolgreichem Öffnen werden Quellenstruktur und Eigenschaften wieder editierbar.
- Spätere Revisionen bleiben unverändert und werden als `neu zu prüfen` markiert.
- Der normale Arbeitsstand der nächsten Revision bleibt getrennt und wird nach dem erneuten Einfrieren wiederhergestellt.

## Echter DOM-/Action-Test

Mit der tatsächlich ausgelieferten HTML-/JavaScript-Oberfläche und dem nativen WebView2-Message-Protokoll wurden geprüft:

1. Revision 0 eingefroren, Revisionsliste leer: Liste wird repariert, oberer Button reagiert.
2. Revisionen 0/A/B/C vorhanden: Zeilenaktion für Revision 0.
3. Zeilenaktion für Revision A.
4. Zeilenaktion für Revision B.

Für alle Fälle:

- Warnungsdialog erscheint genau einmal;
- Begründung wird erfasst;
- Recovery-PDF wird geschrieben;
- nativer `thawRevision`-Request wird mit der ausgewählten Revisions-ID aufgerufen und abgewartet;
- `thaw`-Logeintrag entsteht;
- Korrektur-Arbeitsstand ist editierbar;
- spätere Revisionen werden markiert;
- keine stille Nichtreaktion.

## Geschützter Kern

Unverändert gegenüber 5.2.6:

- nativer Host und transaktionaler Freeze-/Compile-Fix;
- PDF.js-Viewer und Worker;
- Browser-PDF-Compiler;
- Word-/Bilddienste;
- Revisionsfarben, Seitenlabels und Revisionsschema;
- Benutzerhandbuch 5.2.0.

Funktional geändert wurde ausschließlich die UI-Aktion/Zustandsreparatur in `app.js`; weitere Änderungen betreffen Tests und Versions-/Release-Metadaten.

## Version / Build

- Produktversion: `5.2.7`
- Assembly-/Dateiversion: `5.2.7.0`
- Ausgabeordner: `Fertig_Docdesign_5.2.7`
- BuildKit: Native Source BuildKit für .NET SDK 10.0.404 x64
