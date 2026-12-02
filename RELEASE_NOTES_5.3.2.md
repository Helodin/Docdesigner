# Docdesign 5.3.2 – einzeln schaltbare Deckblattobjekte und projektbezogenes Logo

Docdesign 5.3.2 erweitert ausschließlich das automatische Deckblatt der nativen Windows-Basis 5.3.1. Revisionslogik, nativer Host, PDF-Viewer und das Benutzerhandbuch bleiben unverändert.

## Neu

- Die bislang fest gezeichneten Deckblattobjekte lassen sich in **Deckblatt / Projektdaten** einzeln ein- und ausblenden:
  - Logo,
  - Titel- und Projektdatenbereich,
  - rote Trennlinie,
  - Projektbeteiligte,
  - Abschlusslinie,
  - Claim „constructive thinking“,
  - Webadresse im Fußbereich.
- Bereits vorhandene Einzelschalter bleiben erhalten für Projektbild/Wasserzeichen, Klassifikationszeile, Büroblock, einzelne Projektdatenfelder sowie Zeilen, Spalten und Zellen der Projektbeteiligten.
- Das Deckblatt-Logo kann durch PNG, JPG/JPEG, BMP oder TIF/TIFF ersetzt werden.
- Die ausgewählte Datei wird über den bestehenden, geschützten Bildimport nach `.Docdesign/assets/` im Projekt kopiert. Das Projekt referenziert deshalb nicht die verschiebbare Originaldatei; am nativen Host ist dafür kein neuer Dateidialog-/Backendpfad nötig.
- **Standardlogo wiederherstellen** löscht die projektbezogene Auswahl aus der Konfiguration und aktiviert wieder das mitgelieferte gbd-Logo.
- Kann ein gespeichertes Projektlogo nicht gelesen werden, verwendet der Compiler automatisch das Standardlogo, statt die Vorschau oder PDF-Erzeugung abzubrechen.
- Vorschau und finale PDF verwenden denselben Deckblatt-Compiler und dieselben gespeicherten Sichtbarkeits-/Logoeinstellungen.

## Eigenschaften übertragen

- Ein Pinsel in **Quellen & Berichtsstruktur** erfasst ausschließlich ausdrücklich gewählte Darstellungsgruppen eines Quellobjekts.
- Gruppen: Layout, Rahmen, Kopf/Fuß, Titel-/TOC-Sichtbarkeit, sichtbare Seitennummerierung und Bildbeschnitt.
- **Alle kompatiblen Darstellungseigenschaften** aktiviert alle Gruppen bewusst in einem Schritt.
- Ein einfacher Zielklick wendet den aktiven Pinsel sofort an; mit Strg-/Umschalt-Auswahl können mehrere Ziele markiert und gesammelt aktualisiert werden.
- Bildbeschnitt wird nur von Bildobjekt zu Bildobjekt übertragen. Nicht kompatible Gruppen werden übersprungen und im Status gemeldet.
- Objektidentität, Quelldatei/Pfad, Dokumenttitel/-name, Inhalt, Quellseitenzahl, Lesezeichen, Links und Annotationen gehören zu keiner Kopierliste und bleiben unverändert.
- Die letzte Übertragung kann innerhalb der laufenden Sitzung rückgängig gemacht werden. Apply und Undo markieren den Stand sofort als geändert, speichern ohne Verzögerung und invalidieren die Vorschau.
- Der Pinselzustand selbst wird nicht in `bericht.yaml` geschrieben. Bestehende Projekte und das Projektformat bleiben rückwärtskompatibel.

## Kompatibilität

- Ziel: Windows 10/11 x64
- Framework: .NET 10.0, festes SDK 10.0.404
- Runtime: self-contained `win-x64`
- Host: native WinForms-/WebView2-Anwendung ohne HTTP-/PowerShell-Backend
- Bestehende 5.3.1-Projekte werden migriert, indem alle neuen Deckblattobjektschalter standardmäßig aktiv sind und das Standardlogo verwendet wird.

## Nicht geändert

- Revisionslogik und Revisionsspeicher
- nativer Host und PDF-Viewer
- Word-Konvertierung, Quellenmodell und Berichtskompilierung außerhalb des Deckblatts
- `Docdesign5/ui/help/Docdesign_Benutzerhandbuch_5.2.0.pdf`
