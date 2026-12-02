# Docdesign 5.0.8

Docdesign 5.0.8 basiert auf dem veröffentlichten Stand 5.0.7. Der native Host, der PDF-Viewer-Kern, Word-Konvertierung, Quell-PDF-Navigation und das zentrale finale Seitenmodell bleiben unverändert.

## Individuelle Kopf- und Fußzeile je Berichtsobjekt

- Jedes seitenbildende Quellen-/Berichtsobjekt besitzt im Eigenschaftenbereich **Kopf- und Fußzeile dieses Objekts**.
- Standard ist **Globale Berichtseinstellung verwenden**. Es wird kein redundanter Objektwert gespeichert.
- **Individuell** bietet zwei unabhängige Schalter:
  - **Kopfzeile anzeigen**
  - **Fußzeile anzeigen**
- Unterstützt und automatisiert geprüft sind: beide an, nur Kopfzeile, nur Fußzeile und beide aus.
- Die Objektentscheidung gilt standardmäßig für alle Seiten eines mehrseitigen PDF-/Word-Dokuments.
- Bestehende seitenspezifische JSON-Overrides bleiben als bewusste Expertenfunktion erhalten und können weiterhin einzelne Seiten abweichend steuern.

## Mehrfachauswahl und Persistenz

- Bei Strg-/Umschalt-Mehrfachauswahl zeigt der Modus einen gemischten Zustand, falls die Objekte unterschiedliche Einstellungen besitzen.
- Ein Wechsel auf **Individuell** oder **Globale Berichtseinstellung verwenden** wird auf alle ausgewählten seitenbildenden Objekte angewendet.
- Die beiden Anzeigeschalter werden ebenfalls gemeinsam auf die Auswahl angewendet.
- Individuelle Werte werden im jeweiligen Eintrag von `bericht.yaml` als `headerFooterOverride` gespeichert; Rückkehr zum globalen Modus entfernt die Abweichung vollständig.

## Originalgröße / unskaliert

- Die Quelle bleibt physisch 1:1 und erhält weder Skalierung noch Platzabzug.
- Aktivierte Kopf-/Fußzeilen werden weiterhin als Overlay über die unveränderte Quellseite gezeichnet.
- Sind beide Objekt-Schalter aus, wird auf den Seiten dieses Objekts kein Kopf-/Fußzeilenband gezeichnet.

## Vorschau und finale PDF

- Vorschau und finale PDF verwenden denselben Resolver, dieselben Seitenmetadaten und denselben Overlay-Zeichenpfad.
- Ein automatisierter Rendervergleich bestätigt für den Fall **beide aus** identische Vorschau-/Finalausgabe.
- Deckblatt, Inhaltsverzeichnis und Revisionsübersicht verwenden weiterhin ihre eigenen Frontmatter-Metadaten; Objekt-Overrides greifen ausschließlich auf Inhaltsobjekte.

## Regressionen und stabiler Kern

- Alle vorhandenen 5.0.7-Tests für zentrales Projektdatenmodell, Deckblattklassifikation, Projektbeteiligte, aktives finales Seitenmodell, 119 verschachtelte Quell-Lesezeichen, interne Quell-Links, sichtbares Quellen-TOC, Quellen öffnen und Recent Projects bleiben im BuildKit enthalten.
- Unverändert: `Program.cs`, `MainForm.cs`, `ProjectService.cs`, `NativeHostService.cs`, `WordConversionService.cs`, PDF.js/Worker, pdf-lib, Annotationsviewer, Source-Navigation-Parser und Anwendungsmanifest.
- Geändert wurden nur die HTML/CSS/JavaScript-Oberfläche, der gemeinsame Browser-PDF-Compiler sowie Versions-/Test-/Paketdokumentation.

## Version

- Produkt-/Paketversion: `5.0.8`
- Assembly-/Dateiversion: `5.0.8.0`
- UI: `Docdesign 5.0.8`
- Buildausgabe: `Fertig_Docdesign_5.0.8`
- BuildKit: `Docdesign_5.0.8_Native_Source_BuildKit_NET10.0.404_win-x64_FINAL.zip`
