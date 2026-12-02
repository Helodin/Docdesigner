#!/usr/bin/env python3
from pathlib import Path
root=Path(__file__).resolve().parents[1]
app=(root/'Docdesign5/ui/app.js').read_text(encoding='utf-8')
html=(root/'Docdesign5/ui/index.html').read_text(encoding='utf-8')
compiler=(root/'Docdesign5/ui/browser_compiler.js').read_text(encoding='utf-8')
checks={
 'source annotation default enabled': 'entry.importSourceAnnotations = true' in app,
 'three explicit modes': all(x in html for x in ['value="preserve"','value="preview"','value="none"']),
 'labels match specification': all(x in html for x in ['Anmerkungen anzeigen und in PDF erhalten','Nur anzeigen','Nicht übernehmen']),
 'supported subtypes': all(x in compiler for x in ['Text','FreeText','Highlight','Underline','StrikeOut','Squiggly','Square','Circle','Line','Ink','Stamp','Popup']),
 'appearance stream copier': 'PDFObjectCopier' in compiler and "dict.get(PDFName.of('AP'))" in compiler,
 'missing appearance fallback': 'drawMissingAppearanceFallback' in compiler,
 'popup/comment relations': all(x in compiler for x in ["PDFName.of('Parent')","PDFName.of('Popup')","PDFName.of('IRT')"]),
 'link pipeline remains separate': 'Link annotations stay exclusively in the established link pipeline' in compiler,
 'final vs preview behavior': "finalOutput&&mode!=='preserve'" in compiler,
 'source annotation result states': 'sourceAnnotationStates' in compiler and 'sourceAnnotationSummary' in app,
}
failed=[name for name,ok in checks.items() if not ok]
if failed: raise SystemExit('FAIL: '+', '.join(failed))
print(f"PASS PDF source annotation UI/compiler contract: {len(checks)} checks")
