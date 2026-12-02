from pathlib import Path
root=Path(__file__).resolve().parents[1]
app=(root/'Docdesign5/ui/app.js').read_text(encoding='utf-8')
html=(root/'Docdesign5/ui/index.html').read_text(encoding='utf-8')
css=(root/'Docdesign5/ui/styles.css').read_text(encoding='utf-8')
for token in ['revisionModeBanner','revisionWorkspaceNote','returnWorkspaceBtn']:
    assert token in html,token
assert 'Arbeitsstand für Revision' in app
for token in ['isEditableRevisionWorkspace','createEditableRevisionWorkspace','historicalRevisionSnapshot','activateNextRevisionWorkspace','showHistoricalRevision','returnToEditableWorkspace','workspaceBaseRecord','changesReviewed']:
    assert token in app,token
assert "document.body.classList.toggle('revision-frozen',readOnly)" in app
assert "$('detectChangesBtn').disabled = !workspace||history" in app
assert "$('freezeRevisionBtn').disabled = readOnly||(workspace&&!revision.workspace.changesReviewed)" in app
assert 'window.statik.nextRevision(state.candidateConfig)' not in app
assert 'workspace=createEditableRevisionWorkspace(config,latest?.id||frozenCode)' in app
assert "if(revisionViewMode==='history'&&editableWorkspaceBeforeHistory)return returnToEditableWorkspace();" in app
assert '.revision-mode-banner.workspace' in css and '.revision-mode-banner.history' in css
# The historical-view path must not write the historical snapshot to project storage.
start=app.index('async function showHistoricalRevision');end=app.index('function returnToEditableWorkspace',start);history=app[start:end]
assert 'saveProject(config)' in history # persists workspace before leaving it
assert history.index('saveProject(config)') < history.index('config=historicalRevisionSnapshot')
assert 'saveProject(config)' not in history[history.index('config=historicalRevisionSnapshot'):]
# Thaw remains visibly/semantically exceptional.
assert 'Dieser Sonderbefehl öffnet genau diese Revision in einem getrennten Korrektur-Arbeitsstand' in app
assert "if(revisionViewMode==='history'||config.revision?.viewingRevision)" in app
assert "for(const id of ['saveBtn','rescanBtn','previewBtn','buildBtn'])" in app
print({'ok':True,'workspaceBanner':True,'historicalReadonly':True,'workspaceEditable':True,'diffAgainstFrozenBase':True,'freezeOnlyAfterReview':True,'historyNotPersisted':True,'historicalSaveCompileBlocked':True,'thawExceptionalOnly':True})
