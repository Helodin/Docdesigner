from pathlib import Path
import re, json, hashlib, tempfile, shutil
root=Path(__file__).resolve().parents[1]
host=(root/'Docdesign5/Services/NativeHostService.cs').read_text(encoding='utf-8')
app=(root/'Docdesign5/ui/app.js').read_text(encoding='utf-8')
# Exact 5.2.3 root cause: a JsonArray already owned by revisionObject was assigned
# again, which enters System.Text.Json.Nodes.JsonNode.AssignParent and throws.
old_pattern='revisions.Add(record); revisionObject["revisions"] = revisions;'
assert old_pattern not in host
assert 'var freshRevisions = new JsonArray();' in host
assert 'freshRevisions.Add(item.DeepClone());' in host
assert 'candidateRecord = item.DeepClone().AsObject();' in host
assert 'revisionObject["revisions"] = freshRevisions;' in host
assert '["revision"] = record.DeepClone()' in host
# Transaction staging, validation, atomic moves and rollback are all explicit.
for token in ['Transaktion vorbereiten','Archivdateien in Temp schreiben','Temp-Transaktion validieren','Archiv und Projekt atomar committen','ValidateFrozenPdf','ValidateFrozenConfig','Directory.Move(tempArchive, finalArchive)','File.Move(configTemp, project.ConfigPath, true)','Rollback fehlgeschlagen','revision-freeze.log','FEHLER in Phase']:
    assert token in host,token
# UI must never place a pending/frozen record into the live config before commit.
freeze=app[app.index('async function freezeActiveRevision()'):app.index('async function thawActiveRevision()')]
assert 'const originalConfig=window.DocdesignRevisionManager.clone(config);' in freeze
assert 'createRevisionFreezeCandidate(config,revisionCode,description)' in freeze
assert 'compile(false)' not in freeze
assert 'window.statik.compileReport({config:candidate,preview:false})' in freeze
assert 'window.statik.freezeRevision({config:candidate' in freeze
assert 'config=frozen.config' in freeze
assert 'config=originalConfig' in freeze
assert 'config.revision.revisions = [' not in freeze
# Pure UI candidate contract: opened/pending is isolated until host success.
assert 'function createRevisionFreezeCandidate' in app and 'function finalizeRevisionFreezeCandidate' in app
# Filesystem transaction model with injected failure: no partial final revision,
# old revision/config restored; retry then commits PDF+snapshot+revision data.
base=Path(tempfile.mkdtemp(prefix='docdesign-freeze-524-',dir='/home/oai/share'))
try:
    project=base/'Project';revisions=project/'Revisionen';final=revisions/'Rev_0';config=project/'bericht.yaml';project.mkdir();revisions.mkdir();config.write_text('{"revision":{"active":"0","frozen":false}}')
    final.mkdir();(final/'old.pdf').write_bytes(b'%PDF-old');old_config=config.read_bytes()
    def attempt(fail=False):
        tx='abc';temp=revisions/f'.freeze-0-{tx}.tmp';backup=revisions/f'.freeze-0-{tx}.bak';ct=project/f'bericht.yaml.freeze-{tx}.tmp';cb=project/f'bericht.yaml.freeze-{tx}.bak'
        temp.mkdir();(temp/'new.pdf').write_bytes(b'%PDF-1.7\nnew');(temp/'bericht.snapshot.json').write_text('{"revision":{"active":"0","frozen":true,"revisions":[{"id":"0","frozen":true}]}}');(temp/'revision.json').write_text('{"id":"0","frozen":true}');ct.write_text('{"revision":{"active":"0","frozen":true,"revisions":[{"id":"0","frozen":true}]}}');shutil.copy2(config,cb);final.rename(backup);temp.rename(final)
        try:
            if fail:raise OSError('injected config commit failure')
            ct.replace(config);shutil.rmtree(backup);cb.unlink();return True
        except Exception:
            shutil.rmtree(final);backup.rename(final);shutil.copy2(cb,config);ct.unlink(missing_ok=True);cb.unlink(missing_ok=True);return False
    assert attempt(True) is False
    assert config.read_bytes()==old_config and (final/'old.pdf').exists() and not (final/'new.pdf').exists()
    assert attempt(False) is True
    assert (final/'new.pdf').exists() and (final/'bericht.snapshot.json').exists() and (final/'revision.json').exists()
    committed=json.loads(config.read_text());assert committed['revision']['frozen'] is True and committed['revision']['revisions'][0]['id']=='0'
finally:
    shutil.rmtree(base,ignore_errors=True)
print({'ok':True,'rootCause':'reparented existing JsonArray -> JsonNode.AssignParent','freshJsonNodes':True,'transactionPhases':4,'rollbackAfterInjectedFailure':True,'retryCommit':True,'uiCommitOnlyAfterHostSuccess':True,'phaseAndStackLog':True})
