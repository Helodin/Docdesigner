# Docdesign 5.3.1 – LaTeX-Dimensionsfehler und Quellzeilendiagnose

Docdesign 5.3.1 ist ein gezielter Bugfix auf Basis des veröffentlichten 5.3.0-BuildKits. Es wurden keine neuen Funktionen ergänzt. Nativer Host, PDF-Viewer/Worker, Revisionsverwaltung, HTML-/Markdown-Renderer, Speicherformat und das Benutzerhandbuch bleiben unverändert.

## Reproduktion und Ursache

Der gemeldete Fehler wurde mit dem tatsächlich von 5.3.0 erzeugten `input.tex`-Aufbau reproduziert:

```text
./input.tex:296: Dimension too large.
l.296 ...
```

Die Untersuchung des Wrappers ergab:

- Docdesign setzt ausschließlich feste A4-kompatible Werte: `\textwidth=186mm`, `\textheight=273mm`, `\oddsidemargin=-13mm` und `\topmargin=-20mm`.
- Es gibt im LaTeX-Adapter keine Umrechnung oder Multiplikation von TikZ-Koordinaten, Bounding-Boxen, Skalierungsfaktoren oder px/mm/pt-Werten.
- Der Benutzerinhalt wird unverändert zwischen Wrapper-Präambel und `\end{document}` eingefügt.
- Die generierte Zeile 296 gehört bei einem entsprechend langen Text zum Benutzerinhalt. Der Fehler entsteht typischerweise, wenn TeX/PGF eine physische Abmessung oberhalb seines Grenzwerts berechnet, etwa durch unnormalisierte Modellkoordinaten, eine ungeeignete x-/y-Einheit, sehr große Skalierungsfaktoren oder eine Division durch einen sehr kleinen Wert in einer Biegelinienberechnung.

Der bisherige Fehlerdialog zeigte jedoch ausschließlich die Wrapperzeile 296. Dadurch sah ein Fehler im Benutzerinhalt wie ein interner Docdesign-Fehler aus.

## Korrektur

- Der generierte Wrapper besitzt nun eindeutige Start-/Endmarken für den Benutzerinhalt.
- Docdesign berechnet und speichert die exakte Zuordnung zwischen generierter Wrapperzeile und Benutzerzeile.
- Compilerfehler werden unterschieden als:
  - **Fehler im Benutzer-LaTeX/TikZ-Code**, mit Benutzerzeile, generierter Zeile und relevantem Quelltext;
  - **Fehler im von Docdesign erzeugten LaTeX-Wrapper/Renderingpfad**, mit Wrapperzeile;
  - nicht eindeutig zuordenbare Compilerdiagnose.
- Für `Dimension too large` wird ein konkreter Hinweis zu TikZ-Koordinaten, Einheiten, Skalierungsfaktoren, sehr kleinen Divisoren und Biegelinien ausgegeben.
- `\errorcontextlines=999` liefert bei verschachtelten TikZ-/PGF-Makros einen aussagekräftigeren Kontext.
- Der Benutzer-Code wird weiterhin nicht automatisch verändert oder still skaliert.
- LaTeX/TikZ bleibt als PDF/Vektor in Vorschau und finaler PDF erhalten.

## Tests

- Exakte Reproduktion von `input.tex:296: Dimension too large`.
- Zuordnung der generierten Zeile 296 zur richtigen Benutzerzeile.
- Separate Wrapperfehler-Klassifizierung.
- Brüche, Indizes, Integrale, Summen, griechische Zeichen und Matrizen zu PDF kompiliert.
- TikZ-Einfeldträgerprofil enthält Festlager, Loslager, Streckenlast, Auflagerreaktionen und Biegelinie; die Zielruntime lässt TikZ nur nach bestandenem Pakettest zu.
- Bestehende JavaScript- und Python-Regressionen vollständig ausgeführt.
- Benutzerhandbuch-Checksumme unverändert.

## Version und Build

- Produktversion: `5.3.1`
- Assembly-/Dateiversion: `5.3.1.0`
- Ziel: `.NET SDK 10.0.404`, `net10.0-windows10.0.19041.0`, `win-x64`, self-contained
- Ausgabeordner: `Fertig_Docdesign_5.3.1`
