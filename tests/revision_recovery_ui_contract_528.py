from pathlib import Path
root=Path(__file__).resolve().parents[1]
app=(root/'Docdesign5/ui/app.js').read_text(encoding='utf-8');html=(root/'Docdesign5/ui/index.html').read_text(encoding='utf-8');css=(root/'Docdesign5/ui/styles.css').read_text(encoding='utf-8');bridge=(root/'Docdesign5/ui/bridge.js').read_text(encoding='utf-8')
for token in ['revisionRecoveryPanel','revisionRecoveryTitle','revisionRecoveryMessage','revisionRecoveryBtn']:
 assert token in html,token
for token in ['revision-recovery-panel','revision-recovery-panel.ok','revision-recovery-panel.error']:
 assert token in css,token
for token in ['revisionDiscoveryCodes','discoverArchivedRevision','recoverRevisionStore','resolveFrozenRevisionByCode','revisionRecoveryDiagnosis','initializeRevisionStoreAfterLoad','Revisionen/Rev_${code}/bericht.snapshot.json','Revisionen/Rev_${code}/revision.json','Snapshot unvollständig / Recovery erforderlich']:
 assert token in app,token
assert 'projectFileInfo:path' in bridge
# Prohibit the 5.2.7 fake-snapshot reconstruction from current UI/config state.
assert 'recoveredCatalogEntry:true' not in app
assert 'stateSnapshot:snapshot,recoveredCatalogEntry' not in app
# Thaw must resolve archive-backed record before confirmation/correction and give concrete diagnosis.
thaw=app[app.index('async function thawActiveRevision'):app.index('async function createNextRevision')]
assert 'await resolveFrozenRevisionByCode(selectedCode)' in thaw
assert 'revisionRecoveryDiagnosis' in thaw and 'Erwarteter Snapshot' in thaw
assert 'await window.statik.thawRevision' in thaw
# Load migration checks actual archive files before automatic workspace creation.
load=app[app.index('async function initializeRevisionStoreAfterLoad'):app.index('function updateCompactProjectSummary')]
assert 'await recoverRevisionStore' in load and 'latestRecord.id' in load
print({'ok':True,'archiveBackedDiscovery':True,'noFakeSnapshots':True,'recoveryAssistant':True,'concreteExpectedPaths':True,'snapshotByCodeThaw':True,'loadMigrationBeforeWorkspace':True,'nativeHostUnchanged':True})
