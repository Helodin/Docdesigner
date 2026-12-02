# Docdesign 5.2.3 – nicht-destruktive Quellseitenauswahl

Docdesign 5.2.3 basiert direkt auf dem veröffentlichten Stand 5.2.2. Mehrseitige PDF- und Word-Dokumentobjekte können nun vollständig oder als inklusiver Seitenbereich ausgegeben werden. Das Benutzerhandbuch 5.2.0 wurde nicht verändert.

## Eigenschaften eines Dokumentobjekts

- **Alle Seiten** bleibt die Standardeinstellung.
- **Seitenbereich** aktiviert **Von Seite** und **Bis Seite**; beide Grenzen sind enthalten.
- Die erkannte Gesamtseitenzahl wird im Eigenschaftenbereich angezeigt.
- Ungültige Werte werden direkt markiert: Seite 0, Ende über Gesamtseitenzahl und Von > Bis.
- Bei Mehrfachauswahl kann der Modus gemeinsam geändert werden. Individuelle Von-/Bis-Werte bleiben erhalten und werden nur bei Einzelauswahl bearbeitet.
- Ein Wechsel zurück zu **Alle Seiten** entfernt die Bereichswerte nicht; das vollständige Quelldokument bleibt unverändert im Objekt.

## Compiler und finales Seitenmodell

- Nur ausgewählte Quellseiten werden physisch in Vorschau und finaler PDF erzeugt und gezählt.
- Quellseitenindex → finale physische Seite wird mit den ursprünglichen Quellseitenindizes geführt.
- Sichtbare/logische Seitennummerierung, Gesamtseitenzahl, Objektspannen, F5-Navigation und Revisionsseiten arbeiten mit dem ausgewählten Bereich.
- Quell-Lesezeichen und sichtbare TOC-Unterzeilen außerhalb des Bereichs werden nicht ausgegeben.
- Interne Links von enthaltenen Seiten auf ausgeschlossene Seiten werden sicher weggelassen und niemals auf eine andere Seite umgebogen.
- Externe HTTP(S)-/mailto-Links auf enthaltenen Seiten bleiben erhalten.
- PDF-Annotationen außerhalb des Bereichs werden nicht kopiert; Annotationen auf enthaltenen Seiten werden wie bisher abgebildet.
- Deaktivierte Dokumentobjekte werden weiterhin nicht vorbereitet und beeinflussen weder Seitenzahl noch Navigation.

## Word

Word-Dateien werden unverändert zuerst vollständig über Microsoft Word nach PDF konvertiert bzw. aus dem bestehenden Cache geladen. Erst auf dem resultierenden Cache-PDF wird der ausgewählte Seitenbereich angewendet. Original-DOCX und Cache-Strategie bleiben erhalten.

## Revisionsverwaltung

Bei aktivierter Fingerprint-Erfassung werden nur ausgewählte Seiten in den Dokumentseitenzustand übernommen. Zusätzlich bleibt der ursprüngliche nullbasierte Quellseitenindex als `sourceIndex` erhalten. Ein Bereichswechsel ist dadurch eine nachvollziehbare Änderung des tatsächlich eingeblendeten Dokumentstands; ausgeschlossene Seiten zählen nicht in der Revision.

## Abnahme

Die automatisierte Regression umfasst 34 Tests. Der neue 5.2.3-Test prüft unter anderem:

- Alle Seiten und Rückwechsel von einem Bereich
- 2–4 sowie Einzelseite 3–3
- erste und letzte Seite
- 0, Ende > Gesamtseitenzahl und Von > Bis
- PDF mit 120 Lesezeichen und über 100 internen Links
- enthaltene und ausgeschlossene Annotationen
- Word/DOCX nach vollständiger PDF-Konvertierung
- deaktiviertes Objekt
- Revisions-Fingerprints und ursprüngliche Quellseitenindizes
- bestehende Navigation, TOC, Outlines, Links, Annotationen, Drag-and-drop, Mehrfachauswahl, Revisionsverwaltung und Viewer-Regressionen

## Schutz des stabilen Kerns

Der native .NET-Host, Word-Konvertierungsdienst, Bilddienst, PDF.js-Viewer/Worker, PDF-Bibliothek, Quellnavigationsmodul, Revisionsmanager und das Benutzerhandbuch 5.2.0 sind gegenüber 5.2.2 byteidentisch. Funktionale Änderungen beschränken sich auf Eigenschaften-UI, App-Zustand und Browser-PDF-Compiler.

## Version und Build

- Produktversion: `5.2.3`
- Assembly-/Dateiversion: `5.2.3.0`
- Windows-Ziel: `win-x64`, self-contained
- SDK: `.NET 10.0.404`
- Ausgabeordner des Buildskripts: `Fertig_Docdesign_5.2.3`

In der aktuellen Linux-Umgebung ist kein `dotnet`-SDK vorhanden. Deshalb wird ein reproduzierbares Native Source BuildKit ausgeliefert; `Build_Docdesign.cmd` baut und prüft das portable Windows-Paket auf einem Windows-10/11-x64-Rechner mit SDK 10.0.404.
