from pathlib import Path
import json, subprocess, time, urllib.request
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
out=root/'test-output'/'viewer-521';out.mkdir(parents=True,exist_ok=True)
pdf_path=out/'large-420.pdf';broken=out/'broken.pdf'
if not pdf_path.exists():
    c=canvas.Canvas(str(pdf_path),pagesize=A4,pageCompression=1)
    w,h=A4
    for page in range(1,421):
        c.setFont('Helvetica-Bold',13);c.drawString(36,h-34,f'Docdesign 5.2.1 viewer stress page {page}')
        c.setFont('Helvetica',6.5)
        for row in range(95):
            y=h-52-row*7.8;c.drawString(38,y,f'{page:03d}.{row:03d}  Rendering lifecycle stress content 0123456789 ABCDEFGHIJKLMNOPQRSTUVWXYZ')
            if row%4==0:c.line(36,y-1,w-36,y-1)
        c.rect(30,25,w-60,h-50);c.showPage()
    c.save()
broken.write_bytes(b'%PDF-1.7\n1 0 obj << /Type /Catalog /Pages 99 0 R >> endobj\nxref\nBROKEN')
port=8871
server=subprocess.Popen(['python3','-m','http.server',str(port),'--bind','127.0.0.1','--directory',str(root)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
for _ in range(50):
    try:urllib.request.urlopen(f'http://127.0.0.1:{port}/tests/viewer_harness_521.html',timeout=.2);break
    except Exception:time.sleep(.1)
else:raise RuntimeError('test server did not start')
console_errors=[];page_errors=[]
try:
  with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path='/opt/pw-browsers/chromium_headless_shell-1228/chrome-headless-shell-linux64/chrome-headless-shell',args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1500,'height':920},device_scale_factor=1)
    page.on('console',lambda msg: console_errors.append(msg.text) if msg.type=='error' else None)
    page.on('pageerror',lambda error: page_errors.append(str(error)))
    page.goto(f'http://127.0.0.1:{port}/tests/viewer_harness_521.html',wait_until='networkidle')
    page.wait_for_function('window.docdesignPreview && window.DocdesignPreview521TestHooks')
    classification=page.evaluate("""() => ({
      named:DocdesignPreview521TestHooks.isRenderCancellation({name:'RenderingCancelledException',message:'Rendering cancelled, page 84'}),
      message84:DocdesignPreview521TestHooks.isRenderCancellation(new Error('Rendering cancelled, page 84')),
      message109:DocdesignPreview521TestHooks.isRenderCancellation(new Error('Rendering canceled, page 109')),
      abort:DocdesignPreview521TestHooks.isRenderCancellation({name:'AbortException',message:'aborted'}),
      real:DocdesignPreview521TestHooks.isRenderCancellation(new Error('Image decoder failed on page 84'))
    })""")
    assert classification=={'named':True,'message84':True,'message109':True,'abort':True,'real':False},classification
    pdf_url=f'http://127.0.0.1:{port}/test-output/viewer-521/large-420.pdf'
    payload={'url':pdf_url,'page':1,'pageCount':420,'pageMap':[],'annotations':[],'viewMode':'continuous-single','coverSolo':True,'zoomMode':'page','zoomPercent':100}
    page.evaluate('(p)=>window.docdesignPreview.load(p)',payload)
    assert page.evaluate('window.docdesignPreview.getStats().pageCount')==420
    # Fast distant navigation explicitly exercises the reported pages and 400+ page lazy slots.
    for target in [84,109,330,12,401,84,109,419,2]:
        page.evaluate('(n)=>window.docdesignPreview.goToPage(n)',target)
    # Overlap zoom/mode/navigation requests. Older generations must cancel silently.
    page.evaluate("""async () => {
      const p=window.docdesignPreview;
      const jobs=[];
      jobs.push(p.goToPage(84));jobs.push(p.setZoom('custom',135,true));jobs.push(p.goToPage(109));
      jobs.push(p.setViewMode('continuous-double',true,true));jobs.push(p.setZoom('width',100,true));
      jobs.push(p.setViewMode('paged-double',true,true));jobs.push(p.goToPage(400));
      jobs.push(p.setViewMode('continuous-single',true,true));jobs.push(p.goToPage(109));
      await Promise.allSettled(jobs);
    }""")
    # F5/revision-like replacements: orderly unload/load, plus newer URL generations.
    for cycle in range(5):
        page.evaluate('()=>window.docdesignPreview.unload()')
        cycle_payload={**payload,'url':pdf_url+f'?revision={"A" if cycle%2 else "0"}&cycle={cycle}','page':84 if cycle%2 else 109,'viewMode':'continuous-double' if cycle%2 else 'continuous-single'}
        page.evaluate('(p)=>window.docdesignPreview.load(p)',cycle_payload)
        page.evaluate('(n)=>window.docdesignPreview.goToPage(n)',401-cycle)
    # Rapid same-page force rerenders via zoom and resize must never share a canvas.
    page.evaluate("""async () => {const p=window.docdesignPreview;for(let i=0;i<12;i++){p.resize();p.setZoom('custom',90+(i%5)*15,true);}await new Promise(r=>setTimeout(r,1200));}""")
    page.wait_for_timeout(1200)
    stats=page.evaluate('window.docdesignPreview.getStats()')
    errors=page.evaluate('window.previewErrors')
    bad_canvas_messages=[x for x in console_errors+page_errors if 'same canvas' in x.lower() or 'multiple render' in x.lower()]
    assert not errors,errors
    assert not bad_canvas_messages,bad_canvas_messages
    assert stats['pageCount']==420 and stats['renderedPages']<=12,stats
    canvas_state=page.evaluate("""() => {const s=window.docdesignPreview.getStats(),n=s.currentPage,c=document.querySelector(`canvas[data-page="${n}"]`);let inkSamples=0;if(c){const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let y=0;y<c.height;y+=12)for(let x=0;x<c.width;x+=12){const i=(y*c.width+x)*4;if(d[i]<245||d[i+1]<245||d[i+2]<245)inkSamples++;}}return{page:n,exists:!!c,connected:!!c?.isConnected,width:c?.width||0,height:c?.height||0,inkSamples}}""")
    assert canvas_state['exists'] and canvas_state['connected'] and canvas_state['width']>10 and canvas_state['height']>10 and canvas_state['inkSamples']>20,canvas_state
    # A truly malformed PDF must still emit a concrete non-cancellation preview error.
    page.evaluate('window.previewErrors=[]')
    broken_payload={**payload,'url':f'http://127.0.0.1:{port}/test-output/viewer-521/broken.pdf','pageCount':0}
    page.evaluate('(p)=>window.docdesignPreview.load(p).catch(()=>null)',broken_payload)
    page.wait_for_timeout(300)
    real_errors=page.evaluate('window.previewErrors')
    assert real_errors and all('cancel' not in str(e.get('message','')).lower() for e in real_errors),real_errors
    # Recovery after the true error must render normally again.
    page.evaluate('window.previewErrors=[]')
    page.evaluate('(p)=>window.docdesignPreview.load(p)',payload)
    page.evaluate('(n)=>window.docdesignPreview.goToPage(n)',109)
    page.wait_for_timeout(300)
    assert not page.evaluate('window.previewErrors')
    recovery=page.evaluate('window.docdesignPreview.getStats()')
    browser.close()
finally:
  server.terminate();server.wait(timeout=5)
print(json.dumps({'ok':True,'pages':420,'classification':classification,'stats':stats,'canvas':canvas_state,'expectedCancellationErrors':len(errors),'realPdfErrors':len(real_errors),'recoveryPage':recovery['currentPage'],'consoleCanvasConflicts':len(bad_canvas_messages)},indent=2))
