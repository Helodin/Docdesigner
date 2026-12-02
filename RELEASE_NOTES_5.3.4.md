# Docdesign 5.3.4 – Bugfix für Höhenfluss, Kapitelaktivierung und Objektkommentare

Docdesign 5.3.4 behebt zwei nachgewiesene Regressionen des automatischen Seitenflusses aus 5.3.3 und ergänzt ein bewusst kleines Kommentarfeld pro Berichtsobjekt. Nativer Host, PDF-Viewer und Benutzerhandbuch bleiben unverändert.

## Korrigierte Höhenberechnung

- Sichtbare Kapitel-/Unterkapitelüberschriften, Objekttitel, optionale Objektkommentare, Objektabstände sowie reservierte Kopf-/Fußbereiche belegen zuerst reale Höhe.
- Erst die danach verbleibende Höhe bildet die 100-%-Basis für prozentuale Objekthöhen.
- Feste Höhen bezeichnen die eigentliche Inhaltshöhe; Titel, Kommentar und Abstände werden zusätzlich reserviert.
- Resthöhe verwendet die nach allen vorangehenden Reservierungen tatsächlich freie Fläche.
- Kapitelüberschrift, Objekttitel, Kommentar und PDF-/Bild-/Textinhalt überlagern sich nicht mehr.
- Die Berechnung gilt auch nach Zeilenumbruch und bei gemischten Objektzeilen.

## Aktivierbare Kapitelzweige

- Kapitel und Unterkapitel lassen sich im Strukturbaum aktivieren und deaktivieren.
- Ein deaktiviertes Kapitel unterdrückt seinen vollständigen Unterbaum in Vorschau, finaler PDF, TOC, Seitenzählung, Outlines, Links, Annotation-Remapping und Revisionsseitenmodell.
- Individuelle Aktivzustände der Kinder bleiben gespeichert und gelten nach Reaktivierung wieder.
- Gemischte Kindzustände erscheinen am Kapitel als teilaktiv/indeterminate.
- Unter einem deaktivierten übergeordneten Kapitel zeigt der Baum den geerbten Deaktivierungszustand an.

## Objektkommentar

- Jedes PDF-, Bild- und Textobjekt besitzt optional einen mehrzeiligen Kommentar/Vorbemerkung.
- Der Text erscheint zwischen sichtbarem Objekttitel und eigentlichem Inhalt und belegt echte Layoutfläche.
- Leerer oder ausgeschalteter Kommentar belegt keinen Platz.
- Kommentar und Schaltzustand werden im Projekt gespeichert.
- Der Eigenschaften-Pinsel überträgt Kommentare absichtlich nicht.
- Quellenidentität sowie Links und Annotationen bleiben unverändert an den eigentlichen Inhalt gebunden.

## Textobjekt

Nur neu angelegte Textobjekte heißen standardmäßig **„Text“** statt **„Hinweis“**. Bestehende Textobjekte und manuell gesetzte Titel werden nicht migriert oder umbenannt.

## Abnahme

Neue Regressionstests decken Kapitelüberschrift + PDF mit 50 %, Überschrift + Resthöhe, kleine Objekte in gemischten Zeilen, Unterkapitel, Deaktivierung/Reaktivierung mit gemischten Kindzuständen, Kommentar vor PDF/Bild/Text, leeren und mehrzeiligen Kommentar, Speichern/Neustart sowie identische F5-/Finalgeometrie ab. Die vollständige vorhandene Suite prüft zusätzlich Seitenbereiche, Revisionen, Eigenschaften-Pinsel, PDF-Navigation sowie 100+ Lesezeichen/Links und Annotationen.

## Version

- Produktversion: `5.3.4`
- Assembly-/Dateiversion: `5.3.4.0`
- Ziel: `.NET 10`, `win-x64`, self-contained
- Build-SDK: `10.0.404`
