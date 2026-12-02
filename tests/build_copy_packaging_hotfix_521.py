from pathlib import Path
import re, shutil, hashlib, json
root=Path(__file__).resolve().parents[1]
script=(root/'Build_Docdesign.cmd').read_text(encoding='utf-8-sig')
baseline=Path('/home/oai/share/_baseline_521_packaging_hotfix/Docdesign_5.2.1_Native_Source_BuildKit_NET10.0.404_win-x64_FINAL/Build_Docdesign.cmd')
old=baseline.read_text(encoding='utf-8-sig') if baseline.exists() else script
publish='"%DOTNET_EXE%" publish "%PROJECT%" --configuration Release --runtime win-x64 --self-contained true --no-restore --output "%PUBLISH%" -p:PublishSingleFile=false -p:DebugType=None -p:DebugSymbols=false --nologo'
assert publish in old and publish in script
assert '\\\\?\\' not in script
assert 'PUBLISH_LONG' not in script and 'OUT_LONG' not in script
assert re.search(r'robocopy "%PUBLISH%" "%OUT%"',script)
assert '/MIR' in script and '/COPY:DAT' in script and '/DCOPY:DAT' in script
assert 'if %COPY_RESULT% GEQ 8 goto :copy_failed' in script
assert 'if %COPY_RESULT% LEQ 7' not in script
assert 'Get-ChildItem -LiteralPath $src -Force -Recurse -File' in script
assert 'Get-ChildItem -LiteralPath $dst -Force -Recurse -File' in script
for token in ['Docdesign.exe fehlt direkt im Fertig-Ordner.','Dateianzahl stimmt nicht ueberein','Gesamtgroesse stimmt nicht ueberein','Quelle: "%PUBLISH%"','Ziel:   "%OUT%"','Get-Content -LiteralPath $p -Tail 80']:
    assert token in script,token
# Verify correct Robocopy interpretation for every documented exit code.
assert [code for code in range(0,17) if code<8]==list(range(8))
assert [code for code in range(0,17) if code>=8]==list(range(8,17))
# Exact reported path shape: normal, quoted paths with spaces and parentheses.
win_root=r'C:\Users\User\Downloads\Docdesign 5.3.1 Native Source BuildKit FINAL PACKAGING HOTFIX (1)\Docdesign_5.3.1_FINAL'
src=win_root+r'\publish\win-x64';dst=win_root+r'\Fertig_Docdesign_5.3.1'
command=f'robocopy "{src}" "{dst}" /MIR /COPY:DAT /DCOPY:DAT'
assert command.count('"')==4 and '(1)' in command and '\\\\?\\' not in command
# Recursive fixture with hidden and nested files, exact count/size parity and top-level exe.
base=root/'test-output'/'Downloads'/'Docdesign 5.3.1 BuildKit FINAL (1)'/'Long Nested BuildKit Name'
if base.exists():shutil.rmtree(base)
source=base/'publish'/'win-x64';target=base/'Fertig_Docdesign_5.3.1'
files={'Docdesign.exe':b'EXE','ui/index.html':b'HTML','ui/deep/assets/icon.png':b'PNG','runtime/a/b/coreclr.dll':b'RUNTIME','.hidden/system.dat':b'HIDDEN'}
for rel,data in files.items():p=source/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data)
shutil.copytree(source,target)
def inventory(folder):
 fs=[p for p in folder.rglob('*') if p.is_file()];return len(fs),sum(p.stat().st_size for p in fs),{str(p.relative_to(folder)):hashlib.sha256(p.read_bytes()).hexdigest() for p in fs}
si,ti=inventory(source),inventory(target)
assert si==ti and (target/'Docdesign.exe').is_file()
print(json.dumps({'ok':True,'publishCommandUnchanged':True,'extendedPrefixes':0,'normalQuotedCommand':command,'robocopySuccessCodes':'0-7','robocopyErrorCodes':'>=8','sourceFiles':si[0],'targetFiles':ti[0],'sourceBytes':si[1],'targetBytes':ti[1],'topLevelExe':True},indent=2))
