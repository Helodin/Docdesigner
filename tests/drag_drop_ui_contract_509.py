#!/usr/bin/env python3
from pathlib import Path
root=Path(__file__).resolve().parents[1]
app=(root/'Docdesign5/ui/app.js').read_text(encoding='utf-8')
css=(root/'Docdesign5/ui/styles.css').read_text(encoding='utf-8')
html=(root/'Docdesign5/ui/index.html').read_text(encoding='utf-8')
checks={
 'native HTML drag deliberately disabled':'row.draggable = false' in app,
 'pointer event sequence':all(token in app for token in ["'pointerdown'","'pointermove'","'pointerup'","'pointercancel'"]),
 'pointer capture used':'setPointerCapture' in app,
 'three explicit drop modes':all(token in app for token in ["'before'", "'after'", "'inside'"]),
 'heading subtree movement':'entrySubtreeEnd' in app and 'moveEntriesForDrop' in app,
 'multi-selection captured and expanded':'entryIdsForMove(config.entries,selectedIds,state.entry.id)' in app,
 'fixed frontmatter blocked':'if(entry.fixed||event.button!==0||pointerSortState)return' in app,
 'visible drag handle':'class="drag-handle' in app and "'⠿'" in app,
 'activation threshold':'Math.hypot(event.clientX-state.startX,event.clientY-state.startY)<5' in app,
 'automatic scrolling':'scrollTop+=' in app and 'pointerAutoScroll' in app,
 'simple click separated from double-click':"row.addEventListener('dblclick'" in app and 'event.detail > 1' in app,
 'checkbox only stops click bubbling':"toggle.addEventListener('click', event => event.stopPropagation())" in app,
 'no checkbox pointer/mousedown cancellation':"toggle.addEventListener('pointerdown'" not in app and "toggle.addEventListener('mousedown'" not in app,
 'before marker':'.entry.drag-before' in css,
 'after marker':'.entry.drag-after' in css,
 'inside marker':'.entry.drag-inside' in css,
 'user guidance mentions drag':'Ziehen = Auswahl verschieben' in html,
 '5.0.8 controls retained':'entryHeaderFooterMode' in app and 'headerFooterOverride' in app and 'entryHeaderFooterGroup' in html,
}
failed=[name for name,ok in checks.items() if not ok]
if failed: raise SystemExit('FAIL: '+', '.join(failed))
print(f"PASS drag/drop UI contract: {len(checks)} markers")
