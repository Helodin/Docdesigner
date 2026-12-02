from pathlib import Path
import re
root=Path(__file__).resolve().parents[1]
app=(root/'Docdesign5/ui/app.js').read_text(encoding='utf-8')
html=(root/'Docdesign5/ui/index.html').read_text(encoding='utf-8')
bridge=(root/'Docdesign5/ui/bridge.js').read_text(encoding='utf-8')
host=(root/'Docdesign5/Services/NativeHostService.cs').read_text(encoding='utf-8')
checks={
 'double-click dispatch': ("event.detail>=2" in app or "row.addEventListener('dblclick'" in app) and "handleEntryDoubleClick(entry)" in app,
 'simple click remains selection': ("selectEntry(entry.id, event)" in app or "selectEntry(entry.id,event)" in app),
 'heading toggles only': "if(entry.type==='heading'){if(headingHasChildren(entry))toggleHeadingCollapsed(entry.id);return;}" in app,
 'file opens source': "if(entry.type==='file')openSourceEntry(entry)" in app,
 'context menu labels': all(x in html for x in ['Quelldatei öffnen','Im Explorer anzeigen','Quelle neu zuordnen …']),
 'context menu handlers': all(x in app for x in ['contextOpenSourceBtn','contextRevealSourceBtn','contextRelinkSourceBtn']),
 'bridge methods': all(x in bridge for x in ["call('openSource'","call('revealSource'","call('relinkSource'"]),
 'host dispatch': all(f'"{x}" =>' in host for x in ['openSource','revealSource','relinkSource']),
 'original shell open': 'private JsonObject OpenSource' in host and 'ShellOpen(path);' in host,
 'no PDF cache copy in open source': 'private JsonObject OpenSource' in host and 'File.Copy(path, copy' not in host[host.index('private JsonObject OpenSource'):host.index('private JsonObject RevealSource')],
 'explorer select': 'ProcessStartInfo("explorer.exe", $"/select,' in host,
 'missing source path': 'Gespeicherter Pfad:' in host and 'Gespeicherter Pfad: ${entry.sourcePath}' in app,
 'relink action': 'Verschobene Quelldatei neu zuordnen' in host and 'entry.sourcePath=result.sourcePath' in app,
 'word original': 'function openSelectedWordSource()' in app and 'openSourceEntry(entry);' in app,
 'clipboard persistent PNG': ("sourcePath: result.sourcePath" in app or "sourcePath:asset.sourcePath" in app) and ("clipboardAsset: true" in app or "asset.clipboardAsset=true" in app),
 'nonblocking shell association': 'UseShellExecute = true' in host and 'FileStream(path' not in host[host.index('private JsonObject OpenSource'):host.index('private JsonObject RevealSource')],
}
failed=[name for name,ok in checks.items() if not ok]
if failed: raise SystemExit('FAIL: '+', '.join(failed))
if 'File.Copy(path, copy, true); ShellOpen(copy);' not in host: raise SystemExit('Expected legacy output openPath behavior marker missing; test cannot distinguish source behavior')
print(f"PASS source opening: {len(checks)} acceptance markers")
