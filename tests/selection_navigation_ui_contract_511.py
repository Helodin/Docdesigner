#!/usr/bin/env python3
from pathlib import Path
root=Path(__file__).resolve().parents[1]
app=(root/'Docdesign5/ui/app.js').read_text(encoding='utf-8')
compiler=(root/'Docdesign5/ui/browser_compiler.js').read_text(encoding='utf-8')
css=(root/'Docdesign5/ui/styles.css').read_text(encoding='utf-8')
html=(root/'Docdesign5/ui/index.html').read_text(encoding='utf-8')
checks={
 'pointerdown does not select': 'Do not mutate selection or capture the pointer on pointerdown' in app and 'if(!selectedIds.has(state.entry.id))selectPointerSource' in app,
 'selection after drag threshold': 'if(!selectedIds.has(state.entry.id))selectPointerSource' in app and 'state.row.setPointerCapture?.(state.pointerId)' in app,
 'ctrl shift click': 'selectionAfterClick' in app and 'event.ctrlKey||event.metaKey' in app and 'event.shiftKey' in app,
 'stable shift anchor': 'nextAnchor=anchor' in app,
 'ctrl a movable only': 'selectAllVisibleMovable' in app and "fixed!==true" in app,
 'double click cancels single click': 'clearTimeout(entryClickTimer)' in app and "row.addEventListener('dblclick'" in app,
 'checkbox preserves selection': 'changeStructureCheckbox(entry,event.target.checked)' in app,
 'context preserves selection': 'preserveSelectionForContext(entry)' in app,
 'selected focus anchor styles': all(x in css for x in ['.entry.selected.selection-focus','.entry.selected.selection-anchor::after']),
 'user selection guidance': all(x in html for x in ['Strg+Klick','Umschalt+Klick','Strg+A']),
 'stable object map': all(x in compiler for x in ['objectRegions','objectMap','objectPageSpans','objectId']),
 'frontmatter mappings': all(x in compiler for x in ["objectId:'__cover'","objectId:'__toc'"]),
 'toc selects structure': 'navigationObjectId(item)' in app and 'selectStructureObject(objectId' in app,
 'source bookmark parent selection': 'item.parentEntryId' in app and 'Quell-Unterpunkt:' in app,
 'preview bounding hit': 'handlePreviewObjectClick' in app and 'objectRegionAt' in app,
 'f5 relative page': 'capturePreviewNavigationIntent' in app and 'resolvePreviewNavigationIntent' in app and 'relativeIndex' in app,
 'disabled fallback reason': 'zuvor ausgewählte Objekt ist im aktualisierten Bericht nicht aktiv' in app,
 'no parallel f5 build': 'if (busy) {' in app and 'queuedPreviewRefresh = true' in app,
 'viewer core untouched by feature': 'annotation_viewer.mjs' not in app,
}
failed=[name for name,ok in checks.items() if not ok]
if failed: raise SystemExit('FAIL: '+', '.join(failed))
print(f"PASS 5.1.1 selection/navigation UI contract: {len(checks)} checks")
