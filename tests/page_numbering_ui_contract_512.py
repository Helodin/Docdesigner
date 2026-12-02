from pathlib import Path
root=Path(__file__).resolve().parents[1]
html=(root/'Docdesign5/ui/index.html').read_text(encoding='utf-8')
app=(root/'Docdesign5/ui/app.js').read_text(encoding='utf-8')
compiler=(root/'Docdesign5/ui/browser_compiler.js').read_text(encoding='utf-8')
bridge=(root/'Docdesign5/ui/bridge.js').read_text(encoding='utf-8')
project=(root/'Docdesign5/Docdesign5.csproj').read_text(encoding='utf-8')
for control in ['globalPageNumberingMode','globalPageNumberingStart','globalPageNumberingPrefix','globalPageNumberingSuffix','globalPageNumberingSeparator','globalPageNumberingFormat','globalPageNumberingPreview','entryPageNumberingScope','entryPageNumberingMode','entryPageNumberingStart','entryPageNumberingPrefix','entryPageNumberingSuffix','entryPageNumberingSeparator','entryPageNumberingFormat','entryPageNumberingChildren','entryPageNumberingPreview']:
    assert f'id="{control}"' in html, f'missing UI control {control}'
for token in ['{SeiteSichtbar}','{SeitePhysisch}','{SeitenGesamtPhysisch}']:
    assert token in html and token.strip('{}') in compiler, f'missing placeholder {token}'
for marker in ['createVisiblePageNumberingModel','visibleLabel','labelsByPhysicalIndex','hasLinearVisibleTotal','physicalNumber']:
    assert marker in compiler, f'missing compiler marker {marker}'
for marker in ['effectivePageNumberingForEntry','pageNumberingPreviewForEntry','applyEntryPageNumberingScope','previewFinalPageModel']:
    assert marker in app, f'missing app marker {marker}'
assert "version:'5.3.4'" in bridge
assert '<Version>5.3.4</Version>' in project and '<FileVersion>5.3.4.0</FileVersion>' in project
print({'ok':True,'globalControls':7,'objectControls':9,'placeholders':3,'version':'5.3.4'})
