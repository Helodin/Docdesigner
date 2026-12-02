# Docdesign 5.3.3 – automatischer Seitenfluss

Docdesign 5.3.3 ergänzt die Windows-native Basis 5.3.2 um einen zweidimensionalen, größenbasierten Seitenfluss. Der native Host, der PDF-Viewer, die Revisionslogik und das eingebettete Benutzerhandbuch wurden nicht umgebaut.

## Neu

- Neuer, bewusst auswählbarer Layoutmodus **Automatischer Seitenfluss**.
- Neue und bestehende Projekte ohne `layoutMode` bleiben zunächst im kompatiblen **Legacy-Preset 1 / 2 / 4**; es gibt keine rückwirkende Layoutänderung.
- Objektbreite: 100 %, 75 %, 66 %, 50 %, 33 %, 25 %, benutzerdefinierte Prozentbreite oder feste Breite in mm.
- Objekthöhe: automatisch nach Inhalt, Resthöhe, Prozenthöhe oder feste Höhe in mm.
- Zeilenfluss von links nach rechts; bei fehlender Restbreite beginnt automatisch eine neue Zeile, bei fehlender Resthöhe eine neue Seite.
- Horizontale Ausrichtung links, zentriert, rechts oder automatisch.
- Vertikale Platzierung im Fluss, neue Zeile, neue Seite oder Restfläche.
- Globale und objektbezogene Abstände oben, unten, links, rechts sowie getrennte horizontale und vertikale Objektabstände.
- Mehrseitige PDF-/Word-Quellen wahlweise als zusammenhängender Seitenblock oder als einzeln fließende Quellseiten.
- Eigenschaften-Pinsel überträgt alle neuen Layoutparameter.
- Eigenschaftsanzeige zeigt geschätzte Größe sowie nach F5 die reale Seite und Zeile.

## Seitenmodell und Schutz bestehender Funktionen

Der Compiler erzeugt zuerst das endgültige physische Seitenmodell und mappt danach Inhaltsverzeichnis, Outlines, interne/externe PDF-Links, Quell-Lesezeichen, Annotationen, sichtbare Seitenbezeichnungen, Kapitelnummern und Vorschau-Navigation. Seitenbereiche, Originalgröße 1:1, Bildbeschnitt, Rahmen, Titel, objektbezogene Kopf-/Fußzeilen, Revisionen und die bestehende Vorschau bleiben erhalten.

## Abnahme

Automatisiert geprüft wurden unter anderem:

- 10 kleine Objekte auf einer Seite
- 2 × 50 % und 3 × 33 % in einer Zeile
- Text 15 % + PDF 50 % + Bild 25 %
- Resthöhe, neue Zeile und neue Seite
- A4/A3-Mischbericht
- mehrseitige Quellen als Block und im Einzelseitenfluss
- identische Geometrie in F5-Vorschau und finaler PDF
- Legacy-Projektmigration ohne Layoutänderung
- bestehende Seitenbereichs-, Link-, Lesezeichen-, Annotationen-, Kopf-/Fuß-, Revisions- und Eigenschaften-Pinsel-Regressionstests

## Version / Build

- Produktversion: `5.3.3`
- Assembly-/Dateiversion: `5.3.3.0`
- Ziel: `.NET 10`, `win-x64`, self-contained
- Build-SDK: `10.0.404`
