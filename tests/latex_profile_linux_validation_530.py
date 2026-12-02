from pathlib import Path
import shutil,subprocess,tempfile,re,json
root=Path(__file__).resolve().parents[1]
engine=shutil.which('pdflatex') or shutil.which('lualatex')
if not engine:
    print(json.dumps({'ok':True,'engine':'not-found','status':'not-tested'}));raise SystemExit(0)
packages=['amsmath','amssymb','mathtools','physics','siunitx','xcolor','graphicx','tikz','pgfplots']
status={p:('available' if subprocess.run(['kpsewhich',p+'.sty'],capture_output=True,text=True).stdout.strip() else 'not-available') for p in packages}
available=[p for p in ['amsmath','amssymb','xcolor','graphicx'] if status[p]=='available']
preamble='\n'.join('\\usepackage{%s}'%p for p in available)
body=r'''\[
  \frac{a_1+b^2}{\sqrt{c}} + \int_0^L x^2\,dx
  = \sum_{i=1}^{n} i^2,\qquad
  A=\begin{bmatrix}1&2\\3&4\end{bmatrix},\qquad
  \alpha+\beta\leq\Omega
\]
\textcolor{blue}{profile test}
'''
tex='\\documentclass{article}\n'+preamble+'\n\\pagestyle{empty}\n\\begin{document}\n'+body+'\n\\end{document}\n'
with tempfile.TemporaryDirectory() as td:
    td=Path(td);(td/'input.tex').write_text(tex,encoding='utf-8')
    run=subprocess.run([engine,'-interaction=nonstopmode','-halt-on-error','-file-line-error','-no-shell-escape','input.tex'],cwd=td,capture_output=True,text=True,timeout=60)
    assert run.returncode==0 and (td/'input.pdf').read_bytes().startswith(b'%PDF-')
    assert (td/'input.pdf').stat().st_size>1000
    (td/'error.tex').write_text('\\documentclass{article}\n\\begin{document}\n\\undefinedDocdesignCommand\n\\end{document}\n',encoding='utf-8')
    bad=subprocess.run([engine,'-interaction=nonstopmode','-halt-on-error','-file-line-error','-no-shell-escape','error.tex'],cwd=td,capture_output=True,text=True,timeout=60)
    assert bad.returncode!=0 and ('Undefined control sequence' in bad.stdout or 'Undefined control sequence' in bad.stderr)
print(json.dumps({'ok':True,'engine':Path(engine).name,'formulaPdf':True,'errorDiagnostic':True,'packages':status},ensure_ascii=False))
