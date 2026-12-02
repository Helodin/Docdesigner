DOCDESIGN 5.3.2 – LOKALE LATEX-LAUFZEIT

Docdesign enthält einen modularen Offline-Adapter, aber keine ungeprüfte TeX-Distribution.
Erkannt werden in dieser Reihenfolge:

1. DOCDESIGN_LATEX_ENGINE (vollständiger Pfad zu pdflatex.exe oder lualatex.exe)
2. runtime\latex\bin\windows\pdflatex.exe bzw. lualatex.exe
3. lokale MiKTeX-Installation unter %LOCALAPPDATA%\Programs\MiKTeX
4. TeX Live unter C:\texlive\<Jahr>\bin\windows
5. pdflatex.exe bzw. lualatex.exe im PATH

Für eine bewusst mitgelieferte portable Laufzeit kann deren vollständiger, lizenzkonformer
und bereits getesteter Inhalt unter runtime\latex abgelegt werden. Docdesign lädt während
des Renderns keine Pakete nach, startet keine Shell-Kommandos und markiert Pakete erst
nach einem echten lokalen Kompilierungstest als „Vollständig“.

Empfohlenes Zielprofil: TeX Live oder MiKTeX mit amsmath, amssymb, mathtools, physics,
siunitx, xcolor, graphicx und TikZ. PGFPlots wird nur nach bestandenem Test aktiviert.
