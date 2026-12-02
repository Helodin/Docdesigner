from pathlib import Path
import hashlib,re
root=Path(__file__).resolve().parents[1]
html=(root/'Docdesign5/ui/index.html').read_text(encoding='utf-8')
app=(root/'Docdesign5/ui/app.js').read_text(encoding='utf-8')
compiler=(root/'Docdesign5/ui/browser_compiler.js').read_text(encoding='utf-8')
bridge=(root/'Docdesign5/ui/bridge.js').read_text(encoding='utf-8')
css=(root/'Docdesign5/ui/styles.css').read_text(encoding='utf-8')
for token in ['outputRevisionOverview','detectChangesBtn','changeReviewModal','changeOverallDescription','changeReviewList','helpBtn','helpModal','helpFrame','revision_manager.js']:
    assert token in html, token
for token in ['prepareNextRevision','confirmChangeReview','validateDescriptions','baselineManifest','stateSnapshot','thawRecoveryPoints','readProjectFile','openHelp']:
    assert token in app, token
for token in ['createRevisionTable','pageLabelsByDocument','documentPageStates','fingerprintDocumentPages','visibleLabel']:
    assert token in compiler, token
assert "version:'5.3.4'" in bridge
assert '.change-review-row' in css and '.help-card' in css
manual=root/'Docdesign5/ui/help/Docdesign_Benutzerhandbuch_5.2.0.pdf'
assert manual.exists() and manual.read_bytes().startswith(b'%PDF-') and manual.stat().st_size>100_000
expected={
'Docdesign5/Program.cs':'8f187330cd6cba15ec46b82c153e706cf247286aeb1c94107439cd85ab4b1296',
'Docdesign5/MainForm.cs':'ad1c20e28ae965e629fd6710b7cb491f3eb5b5fb7002616ed82f82ea0132bc51',
'Docdesign5/Services/NativeHostService.cs':'82013368cb1bc22fbbb89bb1ea10593b39507a1c49b6eebbbb61b558a265c434',
'Docdesign5/Services/ProjectService.cs':'ea7c88cb39485048a3d453d0e9532d521aa864b135588ecff1adf106cd48032e',
'Docdesign5/Services/WordConversionService.cs':'60feb08fa585e3cc706e2d1a3de63e739719e8ce5c79afc4e325ec37dbc69f05',
'Docdesign5/Services/ImageDocumentService.cs':'e496ce835276be34bf062e0d780ffd7532c4b7580f23837c0b2a7b5cfa794019',
'Docdesign5/ui/revision_manager.js':'6fa69cee5e165f1ef9f8414248891d66fc671f3f99e9e0d3ef73bcb78745f629',
'Docdesign5/ui/pdf.min.mjs':'343b4166b06716a55a8f87175b83223cb1a9ab701eb8a96b2577509d47fbaf4a',
'Docdesign5/ui/pdf.worker.min.mjs':'dbcae78a691b3c501508f74b774c6066a57a14a76cefdc9e25ad86b651bb75d5',
'Docdesign5/ui/pdf-lib.min.js':'0f9a5cad07941f0826586c94e089d89b918c46e5c17cf2d5a3c6f666e3bc694f',
'Docdesign5/ui/source_navigation.mjs':'a3eba0da4943bbf783c7e45789b89d534288277d860cea62d2ea73ee2cb99f6c'}
for rel,want in expected.items():
    got=hashlib.sha256((root/rel).read_bytes()).hexdigest();assert got==want,(rel,got)
print({'ok':True,'revisionControls':8,'helpIntegrated':True,'manualBytes':manual.stat().st_size,'protectedCoreFiles':len(expected)})
