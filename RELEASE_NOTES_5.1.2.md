# Docdesign 5.1.2 – konfigurierbare sichtbare Seitennummerierung

Docdesign 5.1.2 erweitert den veröffentlichten Stand 5.1.1 ausschließlich um die sichtbare Seitennummerierung für Revisions- und Austauschseiten. Der stabile native Host, der PDF.js-Viewer, die PDF-Parser und die Word-/Bilddienste wurden nicht geändert.

## Globale Seitennummerierung

Unter „Ausgabe & Seitenidentität“ stehen jetzt zur Verfügung:

- fortlaufende Nummerierung (weiterhin Standard, ab Deckblatt gemäß bestehender Deckblatt-Zähloption),
- kapitelweise Nummerierung mit Neustart pro oberstem sichtbaren/manuellen Kapitel,
- Startwert,
- Präfix und Suffix,
- frei wählbares Trennzeichen,
- optionales Format mit `{Präfix}`, `{Kapitel}`, `{Trennzeichen}`, `{Seite}` und `{Suffix}`.

Beispiele: `3-1`, `3-2`, `4-1`, `A-3-2`, `3-2A`, `RevB-3-2`.

Frontmatter ohne Kapitel (Deckblatt, Inhaltsverzeichnis, Revisionsübersicht) erhält im kapitelweisen Modus eine fortlaufende sichtbare Bezeichnung mit globalem Präfix/Suffix. Ein laut bestehender Option nicht mitgezähltes Deckblatt bleibt ohne sichtbare Seitenbezeichnung.

## Kapitel- und Objektvorgaben

Jedes Kapitel sowie jedes Quellen-/Berichtsobjekt kann:

- die Kapitel- bzw. globale Vorgabe erben,
- ausdrücklich die globale Vorgabe verwenden (und damit eine Kapitelvorgabe umgehen),
- eine individuelle Einstellung mit Modus, Startwert, Präfix, Suffix, Trennzeichen und Format erhalten.

Individuelle Kapitelvorgaben werden standardmäßig an Unterobjekte vererbt. „Auf Unterobjekte vererben“ kann ausgeschaltet werden. Ein Unterobjekt kann die Vererbung durch eine eigene Einstellung oder „Explizit globale Vorgabe verwenden“ beenden. Für mehrseitige Quellen gilt die wirksame Einstellung auf allen physischen Seiten der Quelle.

Die Eigenschaften zeigen die resultierende Bezeichnung als Vorschau. Nach einem Vorschau-Build wird die tatsächlich kompilierte Bezeichnung samt physischer Seite angezeigt.

## Physische und sichtbare Seitenidentität

PDF-Navigation bleibt strikt physisch:

- TOC-Links,
- PDF-Lesezeichen,
- Docdesign-Inhaltsnavigation,
- importierte interne Quelllinks,
- ObjectId-/Bounding-Box-Navigation.

Nur die sichtbare Bezeichnung in Kopf-/Fußzeilen und im Inhaltsverzeichnis wird formatiert. Der physische Index wird nicht aus sichtbaren Nummern abgeleitet.

Neue Platzhalter:

- `{SeiteSichtbar}` – formatierte sichtbare Bezeichnung,
- `{SeitePhysisch}` – 1-basierter physischer PDF-Seitenindex,
- `{SeitenGesamtPhysisch}` – tatsächliche physische Gesamtseitenzahl,
- `{Seite}` – Kompatibilitätsalias für `{SeiteSichtbar}`.

`{SeitenGesamt}` ist nur belegt, wenn der Bericht eine durchgehend lineare sichtbare Zählung besitzt. Bei kapitelweisen oder gemischten individuellen Zählungen bleibt der Wert leer; ein verwaistes „von“ wird aus dem gerenderten Text entfernt. Damit wird keine irreführende lineare Gesamtbezeichnung erzeugt.

## Revisionslogik

Präfix und Suffix sind rein manuelle sichtbare Seitennummerierungswerte. Sie ändern weder die aktive Dokumentrevision noch Revisionsereignisse oder eingefrorene Revisionen.

## Automatisierte Abnahme

Geprüft wurden:

- bisheriger Standard fortlaufend,
- global kapitelweise mit Kapitel `3`, `4` und manuell gesetztem Kapitel `6`,
- individuelles Suffix `A` und anschließende Rückkehr zur globalen Nummerierung,
- Präfix `RevB-` und benutzerdefiniertes Format,
- deaktivierte Quellen,
- Deckblatt und TOC an/aus sowie Deckblatt gezählt/nicht gezählt,
- identische sichtbare Labels in Vorschau und finaler PDF,
- physische Linkziele bei sichtbaren manuellen Labels,
- vorhandene 119-Outline-/123-Link-Abnahme für große Quell-PDFs,
- alle bestehenden 5.0.7–5.1.1 Regressionstests.

## Version / Build

- Produktversion: `5.1.2`
- Assembly-/Dateiversion: `5.1.2.0`
- Buildausgabe: `Fertig_Docdesign_5.1.2`
- erforderliches SDK: `.NET SDK 10.0.404 x64`
