# Docdesign 5.1.0 - Root Cause der Mehrfachauswahl-Regression

## Reproduktion

Im ausgelieferten 5.1.0-UI wurde bei jeder `pointerdown`-Bewegung auf einer Quellenzeile zuerst `beginPointerSortCandidate(...)` ausgeführt. Diese Funktion rief unmittelbar `selectPointerSource(...)` auf, noch bevor feststand, ob der Benutzer klicken oder ziehen wollte.

Für ein bislang nicht selektiertes Element wurde dadurch bereits bei `pointerdown` ausgeführt:

```text
selectedIds = new Set([entry.id])
selectedId = entry.id
lastSelectedId = entry.id
```

Erst danach erreichte der normale `click` den Windows-Auswahlpfad.

### Auswirkung

- **Strg+Klick:** `pointerdown` löschte die bestehende Auswahl und setzte nur das geklickte Element. Der folgende Strg-`click` toggelte genau dieses Element wieder weg. Ergebnis: leere oder falsche Auswahl.
- **Umschalt+Klick:** `pointerdown` ersetzte den bisherigen Bereichsanker durch das geklickte Element. Der folgende Shift-`click` konnte deshalb keinen Bereich mehr zwischen altem Anker und Ziel bilden.
- **Pointer-Capture:** wurde schon bei `pointerdown` gesetzt, obwohl möglicherweise überhaupt kein Drag entstand. Damit waren Klickauswahl und Drag-Kandidat unnötig gekoppelt.
- **Doppelklick:** der erste einfache Klick des Doppelklicks reduzierte eine Mehrfachauswahl, bevor `dblclick` die Quelle öffnete.
- **Checkbox:** der Change-Handler setzte die Auswahl ausdrücklich auf genau eine Zeile zurück.

Die Regression lag somit nicht im Datenmodell oder in der Stapelbearbeitung, sondern in der Ereignisreihenfolge zwischen der pointerbasierten Sortierung aus 5.0.10 und der Klickauswahl.

## 5.1.1-Fix

1. `pointerdown` erzeugt nur einen Drag-Kandidaten; Auswahl und Pointer-Capture bleiben unverändert.
2. Erst nach Überschreiten der Fünf-Pixel-Schwelle wird ein echter Drag gestartet.
3. Startet der Drag auf einem bereits selektierten Element, wird die gesamte Auswahl bewegt.
4. Startet er auf einem nicht selektierten Element, wird erst dann eine Einzelauswahl gesetzt und nur dieses Element bewegt.
5. Strg-/Umschalt-Klick gehen unverändert an den Auswahlalgorithmus.
6. Ein einfacher unmodifizierter Klick wird kurz verzögert; `dblclick` kann ihn abbrechen und öffnet die Quelle, ohne die Mehrfachauswahl zu zerstören.
7. Checkbox, Chevron und Kontextmenü löschen bestehende Mehrfachauswahlen nicht.
8. Der Shift-Anker bleibt bei aufeinanderfolgenden Shift-Klicks stabil.
9. Strg+A nimmt nur nicht fixierte, aktuell sichtbare Strukturelemente auf; Deckblatt und TOC bleiben geschützt.
