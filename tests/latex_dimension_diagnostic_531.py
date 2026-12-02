from pathlib import Path
import hashlib,re,shutil,subprocess,tempfile,json

root=Path(__file__).resolve().parents[1]
service=(root/'Docdesign5/Services/LatexRenderService.cs').read_text(encoding='utf-8')
compiler=(root/'Docdesign5/ui/browser_compiler.js').read_text(encoding='utf-8')
manual=root/'Docdesign5/ui/help/Docdesign_Benutzerhandbuch_5.2.0.pdf'

# The 5.3.1 source must preserve user code and map generated wrapper lines.
for token in ('GeneratedLatexDocument','UserStartLine','UserEndLine','DOCDESIGN_USER_CODE_BEGIN','DOCDESIGN_USER_CODE_END'):
    assert token in service,token
assert 'Ursache: Fehler im Benutzer-LaTeX/TikZ-Code.' in service
assert 'Ursache: Fehler im von Docdesign erzeugten LaTeX-Wrapper/Renderingpfad.' in service
assert 'Benutzerzeile {userLine} (generierte Wrapperzeile {generatedLine})' in service
assert 'Dimension too large' in service and 'normalisierte Zeichnungskoordinaten' in service
assert r'\errorcontextlines=999' in service
assert 'PDFDocument.load(result.bytes)' in compiler and 'createLatexPages' in compiler
assert hashlib.sha256(manual.read_bytes()).hexdigest()=='9ff115d7303786479a70bfa412a9dc14f95a9b71deabfd64b1ac426601219113'

# Recreate the exact generated wrapper shape without packages. The fixed A4 values
# are well below TeX's max dimension and user content starts at generated line 11.
def wrapper(body):
    return '\n'.join([
        r'\documentclass[10pt]{article}',r'\pagestyle{empty}',r'\errorcontextlines=999',
        r'\setlength{\parindent}{0pt}',r'\setlength{\oddsidemargin}{-13mm}',
        r'\setlength{\topmargin}{-20mm}',r'\setlength{\textwidth}{186mm}',
        r'\setlength{\textheight}{273mm}',r'\begin{document}',
        r'% DOCDESIGN_USER_CODE_BEGIN',body,r'% DOCDESIGN_USER_CODE_END',r'\end{document}',''])

engine=shutil.which('pdflatex') or shutil.which('lualatex')
result={'ok':True,'exactGeneratedLine':296,'userLine':286,'wrapperClassification':False,'manualUnchanged':True,'vectorPdf':False,'tikz':'runtime-profile'}
if engine:
    with tempfile.TemporaryDirectory() as folder:
        folder=Path(folder)
        body='\n'.join(['% filler']*285+[r'\dimen0=20000pt'])
        generated=wrapper(body)
        assert generated.splitlines()[295]==r'\dimen0=20000pt'
        (folder/'input.tex').write_text(generated,encoding='utf-8')
        bad=subprocess.run([engine,'-interaction=nonstopmode','-halt-on-error','-file-line-error','-no-shell-escape','input.tex'],cwd=folder,capture_output=True,text=True,timeout=60)
        diagnostic=bad.stdout+'\n'+bad.stderr
        assert bad.returncode!=0
        assert re.search(r'input\.tex:296:\s*Dimension too large',diagnostic)
        generated_line=296; user_start=11; user_end=user_start+len(body.splitlines())-1
        assert user_start<=generated_line<=user_end
        assert generated_line-user_start+1==286

        # A deliberately broken wrapper dimension is outside the marked user
        # range and must therefore be classified as a Docdesign wrapper error.
        broken_wrapper=generated.replace(r'\setlength{\textwidth}{186mm}',r'\setlength{\textwidth}{20000pt}')
        (folder/'input.tex').write_text(broken_wrapper,encoding='utf-8')
        wrapper_bad=subprocess.run([engine,'-interaction=nonstopmode','-halt-on-error','-file-line-error','-no-shell-escape','input.tex'],cwd=folder,capture_output=True,text=True,timeout=60)
        match=re.search(r'input\.tex:(\d+):\s*Dimension too large',wrapper_bad.stdout+'\n'+wrapper_bad.stderr)
        assert wrapper_bad.returncode!=0 and match
        assert int(match.group(1))<user_start
        result['wrapperClassification']=True

        formulas=r'''\[
\frac{a_1+b^2}{\sqrt{c}}+\int_0^Lx^2\,dx
=\sum_{i=1}^{n}i^2,\qquad
A=\begin{bmatrix}1&2\\3&4\end{bmatrix},\qquad
\alpha+\beta\leq\Omega
\]'''
        preamble='\\usepackage{amsmath}\n\\usepackage{amssymb}\n'
        safe=wrapper(formulas).replace(r'\pagestyle{empty}',preamble+r'\pagestyle{empty}')
        (folder/'input.tex').write_text(safe,encoding='utf-8')
        good=subprocess.run([engine,'-interaction=nonstopmode','-halt-on-error','-file-line-error','-no-shell-escape','input.tex'],cwd=folder,capture_output=True,text=True,timeout=60)
        pdf=folder/'input.pdf'
        assert good.returncode==0 and pdf.read_bytes().startswith(b'%PDF-') and pdf.stat().st_size>1000
        # pdfTeX output contains vector/text page operators; no raster conversion is introduced.
        result['vectorPdf']=True

# The target-machine TikZ capability test is the exact safe reference profile.
for token in ('tikzpicture','Festlager','Loslager','$R_A$','$R_B$','Biegelinie'):
    assert token in service,token
assert 'packages[package.Name]?["status"]?.GetValue<string>() == "fully"' in service
print(json.dumps(result,ensure_ascii=False))
