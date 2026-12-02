from pathlib import Path
import hashlib,re

root=Path(__file__).resolve().parents[1]
html=(root/'Docdesign5/ui/index.html').read_text(encoding='utf-8')
app=(root/'Docdesign5/ui/app.js').read_text(encoding='utf-8')
bridge=(root/'Docdesign5/ui/bridge.js').read_text(encoding='utf-8')
compiler=(root/'Docdesign5/ui/browser_compiler.js').read_text(encoding='utf-8')
host=(root/'Docdesign5/Services/NativeHostService.cs').read_text(encoding='utf-8')
latex=(root/'Docdesign5/Services/LatexRenderService.cs').read_text(encoding='utf-8')
revision=(root/'Docdesign5/ui/revision_manager.js').read_text(encoding='utf-8')
project=(root/'Docdesign5/Docdesign5.csproj').read_text(encoding='utf-8')

assert 'Version 5.3.4' in html and "version:'5.3.4'" in bridge
assert '<Version>5.3.4</Version>' in project and '<FileVersion>5.3.4.0</FileVersion>' in project
assert html.index('id="commentTextWrap"') < html.index('data-inspector-section="identity"'), 'text input must be above normal properties'
for mode in ('text','markdown','html','latex'):
    assert f'data-text-mode="{mode}"' in html and f'<option value="{mode}"' in html
for control in ('updateTextPreviewBtn','openCompatibilityBtn','textRenderError','entryLatexPreview','copyAiPromptBtn','testLatexProfileBtn'):
    assert f'id="{control}"' in html
for method in ('getLatexCapabilities','renderLatex','listFonts'):
    assert f'"{method}"' in host and method in bridge
assert 'createLatexPages' in compiler and "(entry.textMode||'text')==='latex'" in compiler
assert 'PDFDocument.load(result.bytes)' in compiler, 'LaTeX must remain PDF/vector'
assert 'latex-cache' in latex and 'cacheKey' in latex
assert '-no-shell-escape' in latex and 'openin_any' in latex and 'openout_any' in latex
for forbidden in ('documentclass','usepackage','write18','openout','catcode'):
    assert forbidden in latex
assert 'assets/' in latex and 'IncludeGraphicsRegex' in latex
for package in ('amsmath','amssymb','mathtools','physics','siunitx','xcolor','graphicx','tikz','pgfplots'):
    assert f'("{package}"' in latex
assert 'entry.type===\'comment\'' in revision and 'textTypography' in revision
assert 'config.typography' in app and 'InstalledFontCollection' in latex
assert 'TECHNISCHE_KOMPATIBILITAETSREFERENZ_5.3.4.md' in (root/'README.md').read_text(encoding='utf-8')
beam=(root/'tests/fixtures/einfeldtraeger_tikz_530.texfrag').read_text(encoding='utf-8')
for token in ('Festlager','Loslager','q=25','R_A','R_B','Biegelinie','tikzpicture'):
    assert token in beam
manual=root/'Docdesign5/ui/help/Docdesign_Benutzerhandbuch_5.2.0.pdf'
assert hashlib.sha256(manual.read_bytes()).hexdigest()=='9ff115d7303786479a70bfa412a9dc14f95a9b71deabfd64b1ac426601219113'
print({'ok':True,'version':'5.3.4','modes':4,'latexPackages':9,'manualUnchanged':True,'vectorPipeline':True})
