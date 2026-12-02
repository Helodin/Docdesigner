from pathlib import Path
root=Path(__file__).resolve().parents[1]
html=(root/'Docdesign5/ui/index.html').read_text(encoding='utf-8')
app=(root/'Docdesign5/ui/app.js').read_text(encoding='utf-8')
compiler=(root/'Docdesign5/ui/browser_compiler.js').read_text(encoding='utf-8')
project=(root/'Docdesign5/Docdesign5.csproj').read_text(encoding='utf-8')
bridge=(root/'Docdesign5/ui/bridge.js').read_text(encoding='utf-8')
for marker in ['entryPageSelectionGroup','entryPageSelectionMode','Alle Seiten','Seitenbereich','entryPageFrom','entryPageTo','entrySourcePageCount','entryPageSelectionValidation']:
    assert marker in html, marker
for marker in ['pageSelectionMode','validatePageSelection','Mehrfachauswahl: Der Modus kann gemeinsam geändert werden','sourcePageStateByEntry','Quellseitenauswahl geändert']:
    assert marker in app, marker
for marker in ['resolveSourcePageSelection','__docdesignPageSelection','selectedSourceIndices','sourcePageStates','targetSourcePageIndex']:
    assert marker in compiler, marker
assert (root/'Docdesign5/ui/help/Docdesign_Benutzerhandbuch_5.2.0.pdf').exists()
assert 'Version 5.3.4' in html and "version:'5.3.4'" in bridge
assert '<Version>5.3.4</Version>' in project and '<FileVersion>5.3.4.0</FileVersion>' in project
print({'ok':True,'modes':['all','range'],'inclusiveFields':['from','to'],'manualUnchanged':'5.2.0','version':'5.3.4'})
