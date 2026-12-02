@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Docdesign 5.3.4 - .NET 10 Windows Portable Build

set "EXITCODE=0"
set "PAUSE_AT_END=1"
if /I "%~1"=="/nopause" set "PAUSE_AT_END=0"
if /I "%~1"=="--no-pause" set "PAUSE_AT_END=0"

pushd "%~dp0" >nul 2>&1
if errorlevel 1 (
  echo [FEHLER] Der BuildKit-Ordner konnte nicht geoeffnet werden.
  set "EXITCODE=1"
  goto :finish_no_popd
)

set "ROOT=%CD%"
set "PROJECT=%ROOT%\Docdesign5\Docdesign5.csproj"
set "GLOBALJSON=%ROOT%\global.json"
set "REQUIRED_SDK=10.0.404"
set "DOTNET_PROGRAMFILES=%ProgramFiles%"
if defined ProgramW6432 set "DOTNET_PROGRAMFILES=%ProgramW6432%"
set "DOTNET_EXE=%DOTNET_PROGRAMFILES%\dotnet\dotnet.exe"
set "SDK_FOLDER=%DOTNET_PROGRAMFILES%\dotnet\sdk\%REQUIRED_SDK%"
set "PUBLISH=%ROOT%\publish\win-x64"
set "OUT=%ROOT%\Fertig_Docdesign_5.3.4"
set "COPY_LOG=%ROOT%\Build_Docdesign_5.3.4_Copy.log"
set "COPY_RESULT="
set "VALIDATION_RESULT="

set "DOTNET_ROOT=%DOTNET_PROGRAMFILES%\dotnet"
set "DOTNET_CLI_TELEMETRY_OPTOUT=1"
set "DOTNET_NOLOGO=1"
set "DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1"

echo ============================================================
echo  Docdesign 5.3.4 - .NET 10 self-contained Windows x64 Build
echo ============================================================
echo.
echo BuildKit: "%ROOT%"
echo SDK:      %REQUIRED_SDK%
echo Ziel:     "%OUT%"
echo.

if /I not "%OS%"=="Windows_NT" goto :need_windows
if /I "%PROCESSOR_ARCHITECTURE%"=="AMD64" goto :architecture_ok
if /I "%PROCESSOR_ARCHITEW6432%"=="AMD64" goto :architecture_ok
goto :need_x64

:architecture_ok
if not exist "%PROJECT%" goto :missing_project
if not exist "%GLOBALJSON%" goto :missing_globaljson
if not exist "%DOTNET_EXE%" goto :missing_dotnet
if not exist "%SDK_FOLDER%\Sdks" goto :missing_dotnet10

set "SDK_LIST_FILE=%TEMP%\Docdesign_SDK_List_%RANDOM%_%RANDOM%.txt"
"%DOTNET_EXE%" --list-sdks > "%SDK_LIST_FILE%" 2>nul
"%SystemRoot%\System32\findstr.exe" /L /B /C:"%REQUIRED_SDK% " "%SDK_LIST_FILE%" >nul
set "SDK_LIST_RESULT=%ERRORLEVEL%"
if exist "%SDK_LIST_FILE%" del /q "%SDK_LIST_FILE%" >nul 2>&1
if not "%SDK_LIST_RESULT%"=="0" goto :missing_dotnet10

set "ACTIVE_SDK="
set "SDK_VERSION_FILE=%TEMP%\Docdesign_SDK_Version_%RANDOM%_%RANDOM%.txt"
"%DOTNET_EXE%" --version > "%SDK_VERSION_FILE%" 2>nul
if exist "%SDK_VERSION_FILE%" set /p "ACTIVE_SDK="<"%SDK_VERSION_FILE%"
if exist "%SDK_VERSION_FILE%" del /q "%SDK_VERSION_FILE%" >nul 2>&1
if /I not "%ACTIVE_SDK%"=="%REQUIRED_SDK%" goto :wrong_active_sdk

echo [OK] Windows x64
echo [OK] .NET SDK %ACTIVE_SDK%: "%SDK_FOLDER%"
echo [INFO] Visual Studio und Visual Studio Code werden nicht benoetigt.
echo.
echo Alte Projekt-Zwischendateien werden entfernt ...
if exist "%ROOT%\Docdesign5\obj" rmdir /s /q "%ROOT%\Docdesign5\obj"
if exist "%ROOT%\Docdesign5\bin" rmdir /s /q "%ROOT%\Docdesign5\bin"
if exist "%ROOT%\Docdesign5\obj" goto :intermediate_clean_failed
if exist "%ROOT%\Docdesign5\bin" goto :intermediate_clean_failed
echo.
echo NuGet-Pakete werden wiederhergestellt ...
"%DOTNET_EXE%" restore "%PROJECT%" --runtime win-x64 --force-evaluate --nologo
if errorlevel 1 goto :restore_failed

echo.
echo Vorherige Publish- und Fertig-Ausgabe wird entfernt ...
if exist "%PUBLISH%" rmdir /s /q "%PUBLISH%"
if exist "%OUT%" rmdir /s /q "%OUT%"
if exist "%PUBLISH%" goto :clean_failed
if exist "%OUT%" goto :clean_failed
if not exist "%ROOT%\publish" mkdir "%ROOT%\publish"
if errorlevel 1 goto :clean_failed

echo.
echo Docdesign 5.3.4 wird als Release, win-x64 und self-contained veroeffentlicht ...
"%DOTNET_EXE%" publish "%PROJECT%" --configuration Release --runtime win-x64 --self-contained true --no-restore --output "%PUBLISH%" -p:PublishSingleFile=false -p:DebugType=None -p:DebugSymbols=false --nologo
if errorlevel 1 goto :publish_failed

echo.
echo Komplette portable Ausgabe wird nach "%OUT%" kopiert ...
if exist "%COPY_LOG%" del /q "%COPY_LOG%" >nul 2>&1

rem Das Ziel unmittelbar vor dem Kopieren nochmals definiert neu anlegen.
rem Fuer Robocopy ausschliesslich normale, vollstaendig gequotete Windows-Pfade
rem verwenden. Manuelle Extended-Length-Praefixe verursachen auf manchen
rem aktuellen Windows-/Robocopy-Versionen FEHLER 123.
if exist "%OUT%" rmdir /s /q "%OUT%" >nul 2>&1
if exist "%OUT%" (
  >"%COPY_LOG%" echo [FEHLER] Vorhandener Zielordner konnte nicht entfernt werden.
  >>"%COPY_LOG%" echo Quelle: "%PUBLISH%"
  >>"%COPY_LOG%" echo Ziel:   "%OUT%"
  set "COPY_RESULT=16"
  goto :copy_failed
)
mkdir "%OUT%" >nul 2>&1
if not exist "%OUT%" (
  >"%COPY_LOG%" echo [FEHLER] Zielordner konnte nicht angelegt werden: "%OUT%"
  >>"%COPY_LOG%" echo Quelle: "%PUBLISH%"
  >>"%COPY_LOG%" echo Ziel:   "%OUT%"
  set "COPY_RESULT=16"
  goto :copy_failed
)

>"%COPY_LOG%" echo Docdesign 5.3.4 portable copy
>>"%COPY_LOG%" echo Quelle: "%PUBLISH%"
>>"%COPY_LOG%" echo Ziel:   "%OUT%"
>>"%COPY_LOG%" echo.

rem /MIR kopiert rekursiv. Versteckte und Systemdateien sind eingeschlossen.
rem /FP, /V und /TS halten bei Fehlern den konkreten vollstaendigen Dateipfad fest.
robocopy "%PUBLISH%" "%OUT%" /MIR /COPY:DAT /DCOPY:DAT /R:2 /W:1 /XJ /FP /V /TS /NP /TEE /LOG+:"%COPY_LOG%"
set "COPY_RESULT=%ERRORLEVEL%"
>>"%COPY_LOG%" echo.
>>"%COPY_LOG%" echo Robocopy exit code: %COPY_RESULT%
echo Robocopy exit code: %COPY_RESULT% ^(0-7 = Erfolg, ab 8 = Fehler^)
if %COPY_RESULT% GEQ 8 goto :copy_failed

echo Publish- und Fertig-Ordner werden auf Vollstaendigkeit verglichen ...
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; try { $src=[IO.Path]::GetFullPath($env:PUBLISH); $dst=[IO.Path]::GetFullPath($env:OUT); $sf=@(Get-ChildItem -LiteralPath $src -Force -Recurse -File -ErrorAction Stop); $df=@(Get-ChildItem -LiteralPath $dst -Force -Recurse -File -ErrorAction Stop); [Int64]$sb=($sf | Measure-Object -Property Length -Sum).Sum; [Int64]$db=($df | Measure-Object -Property Length -Sum).Sum; $lines=@('',('Validierung Quelle: '+$src),('Validierung Ziel:   '+$dst),('Quelldateien: '+$sf.Count),('Zieldateien:   '+$df.Count),('Quellbytes:    '+$sb),('Zielbytes:     '+$db)); Add-Content -LiteralPath $env:COPY_LOG -Value $lines; Write-Host ('Dateien: '+$sf.Count+' Quelle / '+$df.Count+' Ziel'); Write-Host ('Bytes:   '+$sb+' Quelle / '+$db+' Ziel'); if (-not (Test-Path -LiteralPath (Join-Path $dst 'Docdesign.exe') -PathType Leaf)) { throw 'Docdesign.exe fehlt direkt im Fertig-Ordner.' }; if ($sf.Count -ne $df.Count) { throw ('Dateianzahl stimmt nicht ueberein: Quelle '+$sf.Count+', Ziel '+$df.Count+'.') }; if ($sb -ne $db) { throw ('Gesamtgroesse stimmt nicht ueberein: Quelle '+$sb+' Bytes, Ziel '+$db+' Bytes.') }; Add-Content -LiteralPath $env:COPY_LOG -Value 'Validierung erfolgreich.'; exit 0 } catch { $message=('VALIDIERUNGSFEHLER: '+$_.Exception.Message); Write-Host $message -ForegroundColor Red; Add-Content -LiteralPath $env:COPY_LOG -Value $message; exit 1 }"
set "VALIDATION_RESULT=%ERRORLEVEL%"
>>"%COPY_LOG%" echo Validierungs-Exitcode: %VALIDATION_RESULT%
if not "%VALIDATION_RESULT%"=="0" goto :copy_failed

echo.
echo Fertige Ausgabe wird geprueft ...
if not exist "%OUT%\Docdesign.exe" goto :verify_failed
if not exist "%OUT%\ui\index.html" goto :verify_failed
if not exist "%OUT%\ui\bridge.js" goto :verify_failed
if not exist "%OUT%\Microsoft.Web.WebView2.Core.dll" goto :verify_failed
if not exist "%OUT%\WebView2Loader.dll" goto :verify_failed
if not exist "%OUT%\coreclr.dll" goto :verify_failed
if not exist "%OUT%\hostfxr.dll" goto :verify_failed
if not exist "%OUT%\hostpolicy.dll" goto :verify_failed

> "%OUT%\BUILD_INFO.txt" echo Docdesign 5.3.4 Windows Portable
>>"%OUT%\BUILD_INFO.txt" echo Product version: 5.3.4
>>"%OUT%\BUILD_INFO.txt" echo Assembly/File version: 5.3.4.0
>>"%OUT%\BUILD_INFO.txt" echo Build target: net10.0-windows10.0.19041.0, win-x64, Release, self-contained
>>"%OUT%\BUILD_INFO.txt" echo Built: %DATE% %TIME%
>>"%OUT%\BUILD_INFO.txt" echo .NET SDK: %ACTIVE_SDK%
>>"%OUT%\BUILD_INFO.txt" echo SDK path: "%SDK_FOLDER%"

set "EXITCODE=0"
echo.
echo ============================================================
echo  [FERTIG] Docdesign 5.3.4 wurde erfolgreich gebaut.
echo ============================================================
echo.
echo Startdatei:
echo   "%OUT%\Docdesign.exe"
echo.
echo Der komplette portable Ordner ist:
echo   "%OUT%"
echo.
echo Diesen gesamten Ordner auf den Ziel-PC kopieren; nicht nur die EXE.
goto :finish

:need_windows
echo [FEHLER] Dieses Skript muss unter Windows 10/11 ausgefuehrt werden.
set "EXITCODE=10"
goto :finish

:need_x64
echo [FEHLER] Dieses BuildKit ist fuer Windows x64 vorgesehen.
echo Erkannte Architektur: %PROCESSOR_ARCHITECTURE%
set "EXITCODE=11"
goto :finish

:missing_project
echo [FEHLER] Docdesign5\Docdesign5.csproj fehlt.
echo Das ZIP bitte vollstaendig entpacken und das Skript im BuildKit-Hauptordner starten.
set "EXITCODE=12"
goto :finish

:missing_globaljson
echo [FEHLER] global.json fehlt. Das BuildKit ist unvollstaendig.
set "EXITCODE=13"
goto :finish

:missing_dotnet
echo [FEHLER] "%DOTNET_EXE%" wurde nicht gefunden.
echo Installiere das .NET SDK %REQUIRED_SDK% fuer Windows x64.
set "EXITCODE=14"
goto :finish

:missing_dotnet10
echo [FEHLER] Das erforderliche .NET SDK %REQUIRED_SDK% wurde nicht gefunden.
echo Erwarteter Ordner: "%SDK_FOLDER%"
echo.
echo Installierte SDKs:
if exist "%DOTNET_EXE%" "%DOTNET_EXE%" --list-sdks
set "EXITCODE=15"
goto :finish

:wrong_active_sdk
echo [FEHLER] global.json konnte .NET SDK %REQUIRED_SDK% nicht aktivieren.
echo Aktiv erkannt: "%ACTIVE_SDK%"
echo Pruefe global.json und "%SDK_FOLDER%".
set "EXITCODE=16"
goto :finish

:restore_failed
echo.
echo [FEHLER] NuGet-Wiederherstellung fehlgeschlagen.
echo Pruefe Internetzugang, Proxy/VPN, NuGet-Zugriff und die obigen Fehlermeldungen.
set "EXITCODE=20"
goto :finish

:intermediate_clean_failed
echo.
echo [FEHLER] Docdesign5\obj oder Docdesign5\bin konnte nicht bereinigt werden.
echo Schliesse laufende Build-Prozesse und versuche es erneut.
set "EXITCODE=18"
goto :finish

:clean_failed
echo.
echo [FEHLER] Der bisherige Fertig-Ordner konnte nicht geloescht oder neu angelegt werden.
echo Schliesse Docdesign und Explorer-Fenster im Zielordner und versuche es erneut.
set "EXITCODE=25"
goto :finish

:publish_failed
echo.
echo [FEHLER] dotnet publish ist fehlgeschlagen. Die Ausgabe oben enthaelt die Ursache.
set "EXITCODE=30"
goto :finish

:copy_failed
echo.
echo [FEHLER] Die portable Publish-Ausgabe konnte nicht vollstaendig nach
echo "%OUT%" kopiert werden.
if not defined COPY_RESULT set "COPY_RESULT=16"
echo Robocopy exit code: %COPY_RESULT%
if defined VALIDATION_RESULT echo Validierungs-Exitcode: %VALIDATION_RESULT%
echo Kopierprotokoll: "%COPY_LOG%"
echo.
echo Letzte Robocopy-Meldungen einschliesslich problematischer Datei:
if exist "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" (
  "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "$p=$env:COPY_LOG; if (Test-Path -LiteralPath $p) { Get-Content -LiteralPath $p -Tail 80 }"
) else if exist "%COPY_LOG%" (
  type "%COPY_LOG%"
)
set "EXITCODE=35"
goto :finish

:verify_failed
echo.
echo [FEHLER] Der Build lief durch, aber die portable Ausgabe ist unvollstaendig.
echo Erwartet wurden Docdesign.exe, UI, WebView2 und self-contained .NET-Dateien.
set "EXITCODE=40"
goto :finish

:finish
echo.
if not "%EXITCODE%"=="0" echo Build abgebrochen. Fehlercode: %EXITCODE%
popd >nul 2>&1

:finish_no_popd
if "%PAUSE_AT_END%"=="1" (
  echo.
  pause
)
endlocal & exit /b %EXITCODE%
