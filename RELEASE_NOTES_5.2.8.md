# Docdesign 5.2.8 - Archiv-basierte Revisionsmigration und Recovery

Docdesign 5.2.8 basiert auf dem veröffentlichten 5.2.7-Stand. Der Bugfix behebt inkonsistente Altprojekte, bei denen die Oberfläche eine Revision als eingefroren zeigt, während die persistierte Frozen-Liste leer oder unvollständig ist. Das Benutzerhandbuch 5.2.0 bleibt unverändert.

## Grundsatz

5.2.8 rekonstruiert keine historischen Snapshots allein aus UI-Flags oder Revisionsprotokollen. Das Protokoll dient nur zur Ermittlung möglicher Revisionscodes. Ein eingefrorener Datensatz wird nur wiederhergestellt, wenn tatsächlich vorhandene Archivdaten validiert werden können.

## Archiv-Discovery

Beim Projektladen werden für alle durch vorhandene Records, aktive Revision, Workspace-Basis und Freeze-/Thaw-Protokolle belegten Revisionscodes geprüft:

```text
Revisionen/Rev_X/bericht.snapshot.json
Revisionen/Rev_X/revision.json
referenzierte bzw. im Snapshot benannte Revisions-PDF
```

Validiert werden:

- parsebarer Snapshot mit Revisionsdaten;
- optional vorhandene eigenständige `revision.json`;
- Revisionscode und Beschreibung;
- vorhandene archivierte PDF mit nichtleerer Datei;
- Baseline-Manifest, Snapshot-Metadaten und PDF-Pfad.

Nur bei vollständigem Snapshot plus tatsächlich vorhandener PDF wird der Frozen-List-Eintrag rekonstruiert oder ergänzt.

## Unvollständige Archive

Fehlt der Snapshot oder die PDF, wird kein Fake-Snapshot erzeugt. Die Revisionsverwaltung zeigt stattdessen:

`Snapshot unvollständig / Recovery erforderlich`

Angezeigt werden:

- betroffene Revision;
- erwarteter Snapshot-Pfad;
- erwarteter Archivordner;
- geprüfte PDF-Pfade;
- konkrete Datei-/Parse-Diagnose.

Der Button `Revisionsspeicher prüfen / Recovery` führt die Discovery erneut aus. Historische Daten werden dabei nicht überschrieben. Auftauen bleibt blockiert, bis ein vollständiger tatsächlicher Archivstand vorhanden ist.

## Auftauen per Revisionscode

`Revision wieder zur Bearbeitung öffnen` löst den Frozen-Snapshot jetzt anhand der ausgewählten Revisions-ID auf – nicht anhand des aktuellen UI-Flags. Wenn der persistierte Listeneintrag fehlt, wird gezielt im Archivordner gesucht. Bei Erfolg wird der Record gespeichert und der vorhandene 5.2.7-Thaw-/Recovery-PDF-/Backend-Pfad verwendet. Bei Fehler erscheint die konkrete Archivdiagnose statt „nicht als eingefroren markiert“.

## Transaktionaler Freeze

Der bestehende 5.2.4-Host-Freeze bleibt unverändert. Nach erfolgreichem Commit enthält dessen zurückgegebene Konfiguration Frozen-Record, Snapshot-Metadaten und PDF-Pfad. 5.2.8 markiert diesen Stand unmittelbar als validiert, bevor die UI „eingefroren“ bzw. den nächsten Arbeitsstand anzeigt.

## Altprojekt-Migration 5.2.4–5.2.7

- Freeze-/Thaw-Ereignisse liefern Discovery-Hinweise, aber niemals Snapshot-Inhalt.
- Vorhandene Archivordner werden gelesen und validiert.
- Fehlende Listeneinträge für 0/A/B/C werden aus den jeweiligen echten Archivdateien wiederhergestellt.
- Existieren spätere eingefrorene Revisionen, wird der normale Arbeitsstand aus der neuesten validierten Basis erzeugt.
- Unvollständige Archive werden nur diagnostiziert, nicht erfunden oder überschrieben.

## Abnahme

1. Inkonsistentes Fixture: aktive Revision 0 eingefroren, Frozen-Liste leer, Log enthält 0/A/B/C, Archive vorhanden:
   - Liste 0/A/B/C wird wiederhergestellt;
   - Revision 0 lässt sich auftauen.
2. Gleiches Fixture ohne Archive:
   - Liste bleibt leer;
   - Recovery-required-Meldung mit `Revisionen/Rev_0/bericht.snapshot.json`;
   - kein nativer Thaw-Aufruf und kein Datenverlust.
3. Frisches Projekt mit 0/A/B/C, Neustart:
   - Frozen-Liste vollständig;
   - alle Snapshots/PDFs validiert;
   - 0/A/B/C auswählbar und jeweils read-only-/thaw-fähig.

## Geschützter Kern

Unverändert gegenüber 5.2.7:

- nativer Host und transaktionaler Freeze-/Compile-Fix;
- PDF.js-Viewer/Worker;
- Browser-PDF-Compiler;
- Revisionsmanager, Seitennummerierung, Farben, Links und Annotationen;
- Word-/Bilddienste;
- Benutzerhandbuch 5.2.0.

Funktional geändert wurden ausschließlich `app.js`, `bridge.js` und die Recovery-Anzeige in `index.html`/`styles.css`.

## Version / Build

- Produktversion: `5.2.8`
- Assembly-/Dateiversion: `5.2.8.0`
- Ausgabeordner: `Fertig_Docdesign_5.2.8`
- BuildKit: Native Source BuildKit für .NET SDK 10.0.404 x64
