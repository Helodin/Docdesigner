# Docdesign 5.2.6 - Revisionsfarben, historische Korrektur und Seitennummerierungsprüfung

Docdesign 5.2.6 basiert auf 5.2.5. Der native Host, PDF.js-Viewer, Browser-PDF-Compiler und das Benutzerhandbuch 5.2.0 bleiben unverändert.

## Revisionsfarben in Quellen & Berichtsstruktur

Der aktuelle Stand eines Objekts speichert persistent `lastChangedRevision`. Markiert wird die Revision, in der dieses Objekt zuletzt neu hinzugefügt oder geändert wurde. Unveränderte Objekte behalten ihre bisherige Kennzeichnung.

Feste Palette:

- Revision A: Blau `#3B6FB6`
- Revision B: Rot `#B64A45`
- Revision C: Gold `#B88900`
- Revision D: Grün `#3D8B5A`
- weitere Revisionen: deterministische zyklische Palette mit ausreichendem Kontrast
- Revision 0: neutral

Die Darstellung verwendet einen dezenten linken Farbbalken, sehr leichten Hintergrund und ein kleines Revisionsbadge. Eine kompakte Legende und Tooltips erklären die Zuordnung. Farbwerte werden in `revision.colorMap` gespeichert.

Entfallene Objekte erscheinen nicht als aktive Quellen im aktuellen Arbeitsstand. In einer früheren historischen Revision werden sie mit `entfällt X` gekennzeichnet, sobald eine spätere Revision ihre Entfernung dokumentiert.

## Revision wieder zur Bearbeitung öffnen

Jede eingefrorene Revision besitzt direkt in der Liste und im ausgewählten historischen Stand den Befehl:

`Revision wieder zur Bearbeitung öffnen`

Nach ausdrücklicher Warnung entsteht ein eigener Korrektur-Arbeitsstand exakt dieser Revision. Der normale Arbeitsstand der nächsten Revision wird separat gespeichert und später wiederhergestellt.

Gesichert werden:

- Snapshot der eingefrorenen Revision;
- bisheriger PDF-Pfad;
- separate physische Sicherung der Original-PDF unter `.Docdesign/generated/pdf`;
- Grund und Zeitpunkt der Korrektur.

Spätere eingefrorene Revisionen werden als `neu zu prüfen` markiert und zeigen den Bezug zur korrigierten Basisrevision. Sie werden nicht automatisch überschrieben. Nach erneutem Einfrieren der korrigierten Revision kehrt Docdesign zum zuvor aktiven normalen Arbeitsstand zurück.

Der normale Workflow Revision 0 -> Arbeitsstand A -> Revision A -> Arbeitsstand B bleibt unverändert. Der Auftau-/Korrekturbefehl ist nur die bewusste historische Sonderfunktion.

## Änderungserkennung

Das Manifest enthält zusätzlich eine persistente Strukturrepräsentation und `structureHash`. Dadurch werden neben Dateiänderungen auch erkannt:

- Reihenfolge und Gliederungsebenen;
- Kapitel, Titel und Aktivstatus;
- Seitenbereichsänderungen;
- hinzugefügte oder entfernte Struktur-/Textobjekte.

Deaktivierte, fehlende oder aus dem Bericht entfernte zuvor aktive Dokumente werden als `entfallen` eingestuft.

## Seitennummerierung 0 -> A -> B -> C

Automatisierte Abnahme:

- Revision 0: `1, 2, 3`
- Revision A: geänderte Seite `2A`, Zusatzseite `2.1A`
- Revision B: erneut geänderte Seite `2B`, unveränderte Zusatzseite bleibt `2.1A`
- Revision C: unveränderte Seite bleibt `2B`, geänderte Zusatzseite wird `2.1C`

Physische Seitenindizes bleiben strikt getrennt. Sichtbares TOC, PDF-Lesezeichen, interne Quelllinks und Annotationen verwenden weiterhin die korrekten physischen Ziele.

## Abnahme

Geprüft wurden:

- persistente A/B/C/D-Farbpalette und algorithmische weitere Farben;
- Kennzeichnung des letzten Änderungsstands;
- historische Entfall-Markierung;
- Revisionen 0/A/B/C und Arbeitsstand D;
- Revision 0 auswählen und bewusst zur Korrektur öffnen;
- Sicherung der Original-PDF und des Snapshots;
- A/B/C als neu zu prüfen markieren;
- Korrektur 0 erneut einfrieren und Arbeitsstand D wiederherstellen;
- Revisionslabels A/B/C;
- TOC, physische Indizes, interne Links und Annotationen.

## Version / Build

- Produktversion: `5.2.6`
- Assembly-/Dateiversion: `5.2.6.0`
- Ausgabeordner: `Fertig_Docdesign_5.2.6`
- BuildKit: Native Source BuildKit für .NET SDK 10.0.404 x64
