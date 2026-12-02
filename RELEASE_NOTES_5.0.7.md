# Docdesign 5.0.7

Docdesign 5.0.7 basiert auf dem veröffentlichten Stand 5.0.6 und behält dessen Quell-Lesezeichen-, sichtbare-TOC-, Word-Cache- und PDF-Viewer-Funktionen bei.

## Zentrale Projekt- und Dokumentdaten

- Projektnummer, Projekt-/Leistungsphase, Fachbereich, Dokumenttyp, Dokumentnummer, aktive Revision und Berichtstitel/Beschreibung besitzen je genau eine zentrale Quelle.
- Deckblatt-/Projektdatenmaske und Dokumentnamensmaske schreiben bei normaler Verwendung unmittelbar denselben zentralen Wert.
- Jede Komponente der Dokumentnamensmaske kann nur über die sichtbare Option **abweichend** entkoppelt werden.
- Alte widersprüchliche Werte werden nicht still überschrieben. Ein einmaliger Migrationsdialog bietet Projektwert, Namensmaskenwert oder eine ausdrücklich abweichende Namensmaskenbelegung an.
- Zentrale Werte werden nicht zusätzlich in den Namenskomponenten gespeichert.

## Kompakte Dokumentklassifikation auf dem Deckblatt

- Ein einzeiliger Block zeigt standardmäßig **FB**, **DOC TYP** und **DOC #**.
- **LP** und **REV** können zusätzlich eingeblendet werden.
- Jede Komponente ist separat sichtbar/sichtbar schaltbar; sämtliche Werte stammen ausschließlich aus den zentralen Dokumentdaten.
- Klassifizierte Dokumentnummer/Phase werden nicht nochmals als separate Metadatenzeile dupliziert.

## Zentrale Projektbeteiligte

- Bauherr, Auftraggeber, Architekt, Statiker/Tragwerksplaner und Prüfer besitzen je einen zentralen Rollendatensatz mit Firma/Name, Ansprechpartner, Adresse, E-Mail, Telefon, Website und Notiz.
- „Felder und Reihenfolge“ und Kontaktmatrix bearbeiten denselben Firmen-/Namenswert.
- Freie Beteiligte verwenden dasselbe Datenschema.
- Sichtbarkeit als normales Deckblattfeld, Sichtbarkeit als Kontaktzeile, Feldreihenfolge und Kontaktspalten bleiben unabhängige Darstellungsoptionen.
- Widersprüchliche Altwerte werden einmalig zur Auswahl gestellt.

## Quellen direkt öffnen

- Doppelklick auf ein Dateiobjekt öffnet die dauerhaft gespeicherte Originalquelle mit der Windows-Standardanwendung.
- Word-Einträge öffnen die DOC/DOCX/DOCM-Quelle, niemals die Cache-PDF.
- Clipboard-Bilder öffnen die im Projekt gespeicherte PNG-Datei.
- Rechtsklick bietet **Quelldatei öffnen**, **Im Explorer anzeigen** und **Quelle neu zuordnen …**.
- Kapitel ohne Quelldatei werden per Doppelklick nur auf-/zugeklappt.
- Fehlende Quellen zeigen den gespeicherten Pfad und können neu zugeordnet werden.
- Das Shell-Öffnen hält in Docdesign keinen Dateistream offen und blockiert die Anwendung nicht.

## Korrigiertes finales Seitenmodell

- Nur tatsächlich aktive und in die aktuelle Vorschau/finale PDF übernommene Seiten zählen.
- Deaktivierte Quellen und deaktiviertes Frontmatter beeinflussen weder `{Seite}` noch `{SeitenGesamt}` oder Navigationsoffsets.
- Die sichtbare Seitenzahl wird nach finaler Filterung und TOC-Stabilisierung aus einem einzigen physischen Seitenmodell abgeleitet.
- Persistierte Seitenzähler aus früher größeren Berichten werden nicht fortgesetzt.
- Vor dem Speichern prüft der Compiler Seitenanzahl, sichtbare Nummern, TOC-/Outline-Ziele und interne Linkziele. Ein inkonsistentes Modell bricht mit einer klaren Fehlermeldung ab.
- Der Zustand `Seite > SeitenGesamt` ist damit technisch ausgeschlossen.

## Quell-PDF-Navigation

- Quell-Unterseiten zählen ausschließlich als bereits vorhandene physische Inhaltsseiten.
- Importierte Lesezeichen, sichtbare Quell-TOC-Zeilen und interne Link-Annotationen erzeugen keine Quellseiten.
- Deaktivierte PDFs liefern keine Seiten, Quell-TOC-Zeilen, Outlines oder Linkziele.
- Nach stabiler TOC-Seitenzahl werden Quellstartindizes, sichtbare Seitenwerte, Outlines und Linkziele einmal final remappt.
- Der 5.0.6-Hierarchie- und Tiefenfilter bleibt erhalten.

## Abnahmetests

- Zentrales Datenmodell einschließlich vier widersprüchlicher Altwerttypen und ausdrücklicher Abweichung.
- Deckblattklassifikation vor/nach Änderung sämtlicher zentraler Werte.
- Rollenfelder und Kontaktmatrix mit voneinander unabhängiger Sichtbarkeit/Spaltenauswahl.
- Ein-/Ausblenden von Quellen: 5 → 8 → 3 Inhaltsseiten; Deckblatt/TOC an/aus; gezähltes/nicht gezähltes Deckblatt.
- 119 verschachtelte Quell-Lesezeichen, 3 interne Quell-Links, 3-seitiges sichtbares Inhaltsverzeichnis und 9 weitere deaktivierte PDFs.
- Frühes, mittleres und spätes Outline-/Linkziel geprüft; 120 klickbare TOC-Zeilen plus 3 importierte interne Links.
- Vollständige vorhandene Smoke-/Regressionstests für Deckblatt, Bürolayout, Teilnehmerlayout, Quellnavigation, sichtbare Quell-TOC-Optionen und Recent Projects bestanden.

## Stabiler Kern

Unverändert gegenüber 5.0.6:

- `Program.cs` und `MainForm.cs`
- `ProjectService.cs` und `WordConversionService.cs`
- PDF.js, PDF.js-Worker, pdf-lib, Annotationsviewer und Source-Navigation-Parser
- Anwendungsmanifest

`NativeHostService.cs` wurde ausschließlich um die drei angeforderten, kleinen Shell-/Explorer-/Neuzuordnungsaktionen ergänzt. Initialisierung, WebView2-Lebenszyklus, Vorschau-Transport, Output-Transfer und Word-Konvertierung wurden nicht geändert.

## Version

- Produkt-/Paketversion: `5.0.7`
- Assembly-/Dateiversion: `5.0.7.0`
- UI: `Docdesign 5.0.7`
- Buildausgabe: `Fertig_Docdesign_5.0.7`
- BuildKit: `Docdesign_5.0.7_Native_Source_BuildKit_NET10.0.404_win-x64_FINAL.zip`
