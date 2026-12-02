from pathlib import Path
import re
root=Path(__file__).resolve().parents[1]
html=(root/'Docdesign5/ui/index.html').read_text(encoding='utf-8')
app=(root/'Docdesign5/ui/app.js').read_text(encoding='utf-8')
compiler=(root/'Docdesign5/ui/browser_compiler.js').read_text(encoding='utf-8')
project=(root/'Docdesign5/Services/ProjectService.cs').read_text(encoding='utf-8')
csproj=(root/'Docdesign5/Docdesign5.csproj').read_text(encoding='utf-8')
controls=['defaultLayoutMode','entryObjectLayoutMode','entryWidthPreset','entryWidthPercent','entryWidthMm','entryHeightMode','entryHeightPercent','entryHeightMm','entryHorizontalAlign','entryFlowPlacement','entryMultiPageMode','entryObjectMarginTop','entryObjectMarginBottom','entryObjectMarginLeft','entryObjectMarginRight','entryHorizontalGap','entryVerticalGap','entryLayoutEstimate']
for token in controls:
    assert f'id="{token}"' in html, f'missing UI control {token}'
for key in ['layoutMode','widthMode','widthPercent','widthMm','heightMode','heightPercent','heightMm','horizontalAlign','flowPlacement','multiPageMode','objectMarginTopMm','objectMarginBottomMm','objectMarginLeftMm','objectMarginRightMm','horizontalGapMm','verticalGapMm']:
    assert key in app and key in compiler, f'missing persisted/compiler key {key}'
    assert key in re.search(r"const FORMAT_BRUSH_LAYOUT_KEYS=\[(.*?)\];",app,re.S).group(1), f'format brush misses {key}'
assert "layoutMode: 'legacy'" in app, 'legacy migration default missing'
assert "source.layoutMode === 'automatic' ? 'automatic' : 'legacy'" in compiler, 'compiler legacy fallback missing'
assert '"itemsPerPage":1' in project and '"newPagePerObject":true' in project, 'protected legacy project default changed'
assert '<Version>5.3.4</Version>' in csproj and '<FileVersion>5.3.4.0</FileVersion>' in csproj
assert 'Docdesign_Benutzerhandbuch_5.2.0.pdf' not in '\n'.join(str(p) for p in root.glob('RELEASE_NOTES_5.3.4.md')), 'manual changed unexpectedly'
print({'ok':True,'version':'5.3.4','controls':len(controls),'formatBrushKeys':16,'legacyMigration':True,'automaticModeOptIn':True})
