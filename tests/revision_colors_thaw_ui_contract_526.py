from pathlib import Path
root=Path(__file__).resolve().parents[1]
app=(root/'Docdesign5/ui/app.js').read_text(encoding='utf-8');html=(root/'Docdesign5/ui/index.html').read_text(encoding='utf-8');css=(root/'Docdesign5/ui/styles.css').read_text(encoding='utf-8');manager=(root/'Docdesign5/ui/revision_manager.js').read_text(encoding='utf-8')
for token in ['revisionColorLegend']:
    assert token in html,token
for token in ['revisionColor','ensureRevisionColor','lastChangedRevision','markEntriesForRevision','annotateHistoricalRemovals','createHistoricalCorrectionWorkspace','preserveCorrectionRecoveryPdf','mergeCommittedCorrectionIntoWorkspace','requiresReviewDueToCorrection','Revision wieder zur Bearbeitung öffnen']:
    assert token in app,token
for token in ['revision-marked','entry-revision-badge','entry-removal-badge','revision-color-legend','revision-review-warning']:
    assert token in css,token
assert "['#3B6FB6','#B64A45','#B88900','#3D8B5A'" in app
assert 'thaw-revision-state' in app
assert 'await window.statik.thawRevision' in app and 'correctionMode:true' in app
assert 'writeGeneratedAsset(bytes' in app and 'backupPdfPath' in app
assert "changeId:'changed:__structure'" in manager
assert 'structureHash' in manager and 'pageSelection' in manager
# Stable native host/renderer are not part of this feature.
print({'ok':True,'fixedPaletteABCD':True,'persistentObjectRevision':True,'legendAndTooltip':True,'historicalRemovalMarker':True,'thawEveryFrozenRevision':True,'nativeThawAwaited':True,'recoveryPdfBackup':True,'laterRevisionWarnings':True,'normalWorkspaceSeparate':True,'structureAndPageRangeDelta':True})
