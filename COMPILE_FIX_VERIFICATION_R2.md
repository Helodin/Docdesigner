# Docdesign 5.2.4 – Compile-Fix-Verifikation R2

Stand: 17.11.2026

## Korrigierter Scope

Ausschließlich der vorhandene Revisions-Freeze-Pfad in `Docdesign5/Services/NativeHostService.cs` wurde fachlich korrigiert:

- Die vom aktuellen Freeze-Request gelesene Gesamt-/Änderungsbeschreibung wird als lokale Variable `revisionDescription` geführt.
- Der eingefrorene Revisionsdatensatz erhält `record["description"] = revisionDescription`.
- Das aktuelle Revisionsmodell erhält `revisionObject["description"] = revisionDescription`.
- Die drei zuvor unaufgelösten Verwendungen des nackten Bezeichners `description` sind entfernt.

Keine Produktversion wurde geändert; sie bleibt 5.2.4. Es wurde kein Feature ergänzt und das Benutzerhandbuch blieb unverändert.

## Quellbaum-Audit

- Alle 7 C#-Quelldateien wurden nach `description`-/`revisionDescription`-Verwendungen geprüft.
- In `FreezeRevision` existiert kein nackter C#-Bezeichner `description` mehr.
- Die verbleibenden `"description"`-Vorkommen sind beabsichtigte JSON-Schlüssel bzw. Dokumentbenennungsfelder.
- Der neue Test `tests/native_revision_description_compile_contract_524.py` sichert diesen Zustand und den Request-zu-Modell-Datenfluss ab.

## Revision-0-Freeze-Regression

Die bestehende 5.2.4-Korrektur gegen `The node already has a parent` bleibt erhalten:

- frisches `JsonArray` für Revisionsdatensätze;
- `DeepClone()` für übernommene `JsonNode`-Objekte;
- kein erneutes Einhängen eines bereits parentierten Arrays;
- transaktionales Staging, Rollback und sauberer Retry;
- Revision 0 zweimal reproduzierbar kompiliert, danach Revision A;
- 120 Quell-Lesezeichen, 105 interne Links und 2 Annotationen in der komplexen Freeze-Fixture geprüft.

## Ausgeführte Tests

Gesamte mitgelieferte JavaScript-/Python-Suite: **38 bestanden, 0 fehlgeschlagen**.

Darin enthalten:

- `native_revision_description_compile_contract_524.py`
- `freeze_transaction_contract_524.py`
- `revision_freeze_state_524.js`
- `revision_freeze_compile_524.js`
- `revision_manager_520.js`
- alle übrigen vorhandenen 5.0.x–5.2.4-Regressions- und Vertragsprüfungen

## Compile-/Publish-Grenze dieser Umgebung

Ein echter `dotnet restore`/`dotnet publish` konnte in dieser Linux-Sitzung nicht ausgeführt werden, weil kein .NET-/C#-Compiler installiert ist. Der direkte Download des offiziellen .NET SDK 10.0.404 wurde von der Sandbox-Netzwerkrichtlinie mit HTTP 403 blockiert. Deshalb bleibt dieses Artefakt ausdrücklich ein **Native Source BuildKit** und wird nicht als Windows-Portable-Build bezeichnet.

Der endgültige Windows-Gate bleibt:

```powershell
dotnet --version
dotnet restore .\Docdesign5\Docdesign5.csproj
dotnet publish .\Docdesign5\Docdesign5.csproj -c Release -r win-x64 --self-contained true
```

`global.json` verlangt dabei weiterhin exakt SDK `10.0.404`.
