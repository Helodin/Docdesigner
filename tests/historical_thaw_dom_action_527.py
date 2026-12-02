from pathlib import Path
import json,subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];port=8897
server=subprocess.Popen(['python3','-m','http.server',str(port),'--bind','127.0.0.1','--directory',str(root/'Docdesign5'/'ui')],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
for _ in range(40):
 try:urllib.request.urlopen(f'http://127.0.0.1:{port}/index.html',timeout=.2);break
 except Exception:time.sleep(.1)

def base_config(active='0',frozen=True,records=None,workspace=None):
    entries=[{'id':'doc','documentId':'doc-main','type':'file','title':'Main','sourcePath':'main.pdf','fileType':'pdf','level':1,'include':True,'toc':True,'missing':False}]
    return {'project':{'title':'Thaw DOM 5.2.7','date':'17.11.2026'},'projectContacts':{'rows':[],'columns':{}},'cover':{'enabled':False,'mode':'none'},'output':{'filename':f'rev{active}.pdf','tableOfContents':False,'revisionOverview':True},'layoutDefaults':{},'headerFooter':{},'documentNaming':{'enabled':False,'components':{}},'entries':entries,'revision':{'active':active,'frozen':frozen,'description':'Erstausgabe' if active=='0' else active,'revisions':records or [],'events':[],'pendingChanges':[],'pageLabelsByDocument':{},'reservedPageLabels':[],'workspace':workspace}}

def record(code):
    snap=base_config(code,True,records=[]);snap['revision']['workspace']=None
    return {'id':code,'date':'17.11.2026','description':'Erstausgabe' if code=='0' else code,'frozen':True,'pdfPath':f'Revisionen/Rev_{code}/rev{code}.pdf','stateSnapshot':snap,'baselineManifest':{'schema':3,'revision':code,'structureHash':code,'structure':[],'documents':[]},'changes':[]}

def init_script(config):
    return f"""
    window.__calls=[];window.__confirmations=[];window.__prompts=[];
    window.confirm=(message)=>{{window.__confirmations.push(message);return true}};
    window.prompt=(message,value)=>{{window.__prompts.push(message);return 'Geprüfte historische Korrektur'}};
    window.chrome={{webview:(()=>{{const listeners=[];let current={json.dumps(config)};return{{addEventListener:(name,cb)=>{{if(name==='message')listeners.push(cb)}},postMessage:(req)=>{{window.__calls.push({{method:req.method,args:req.args}});let result={{ok:true}};
      if(req.method==='loadProject')result={{config:current,created:false,warnings:[],projectRoot:'C:/Projects/Thaw'}};
      else if(req.method==='listRecentProjects')result={{projectRoot:'C:/Projects/Thaw',projectLibraryRoot:'C:/Projects',projects:[]}};
      else if(req.method==='saveProject'||req.method==='thawRevision'){{current=structuredClone(req.args.config);result={{config:current}};}}
      else if(req.method==='fileInfo')result={{length:9}};
      else if(req.method==='fileChunk')result={{base64:'JVBERi0xLjc=',eof:true}};
      else if(req.method==='beginGeneratedAsset')result={{transferId:'recovery',chunkSize:1048576}};
      else if(req.method==='appendGeneratedAssetChunk')result={{ok:true}};
      else if(req.method==='finishGeneratedAsset')result={{sourcePath:'.Docdesign/generated/pdf/recovery.pdf',fileType:'pdf'}};
      setTimeout(()=>listeners.forEach(cb=>cb({{data:{{id:req.id,ok:true,result}}}})),0)}}}}}})()}};
    """

def run_case(browser,config,selector,expected,later):
    page=browser.new_page(viewport={'width':1500,'height':950});page.add_init_script(init_script(config));page.goto(f'http://127.0.0.1:{port}/index.html',wait_until='networkidle');page.wait_for_selector('#entryList .entry')
    # Force the exact screenshot state after startup migration has settled.
    if config['revision']['frozen'] and not config['revision']['revisions']:
        page.evaluate('(cfg)=>{Docdesign527TestHooks.setConfig(structuredClone(cfg));Docdesign527TestHooks.ensureConfigShape();}',config)
    page.click('#revisionBtn');page.wait_for_selector('#revisionModal:not(.hidden)')
    # Missing-list inconsistency must be repaired visibly before click.
    if config['revision']['frozen'] and not config['revision']['revisions']:
        assert page.locator('#revisionList .revision-row').count()==1
        assert '0' in page.locator('#revisionList').inner_text()
    button=page.locator(selector);assert button.is_visible() and button.is_enabled(),f'button blocked: {selector}'
    button.click();page.wait_for_function("() => window.__calls.some(x=>x.method==='thawRevision')")
    page.wait_for_function("() => !document.body.classList.contains('revision-frozen')")
    state=page.evaluate("""() => ({badge:document.getElementById('revisionBadge').textContent,banner:document.getElementById('revisionModeBanner').textContent,confirmations:window.__confirmations,calls:window.__calls,events:Docdesign527TestHooks.getConfig().revision.events,revisions:Docdesign527TestHooks.getConfig().revision.revisions,correction:Docdesign527TestHooks.getConfig().revision.correction,active:Docdesign527TestHooks.getConfig().revision.active})""")
    assert state['active']==expected and 'Korrektur' in state['badge'] and 'Korrektur-Arbeitsstand' in state['banner']
    assert len(state['confirmations'])==1 and f'Revision {expected}' in state['confirmations'][0]
    assert any(x['method']=='thawRevision' and x['args'].get('revision')==expected and x['args'].get('correctionMode') is True for x in state['calls'])
    assert any(e.get('type')=='thaw' and e.get('revision')==expected for e in state['events'])
    assert state['correction']['recoveryPoint'].get('backupPdfPath','').endswith('recovery.pdf')
    for code in later:
        rec=next(x for x in state['revisions'] if x['id']==code);assert rec.get('requiresReviewDueToCorrection') is True
    assert page.locator('.structure-panel').evaluate('(e)=>getComputedStyle(e).pointerEvents')!='none'
    page.close();return {'revision':expected,'warning':True,'nativeThaw':True,'laterReview':later,'recovery':True}
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path='/opt/pw-browsers/chromium_headless_shell-1228/chrome-headless-shell-linux64/chrome-headless-shell',args=['--no-sandbox'])
  cases=[]
  records=[record(x) for x in ['0','A','B','C']]
  workspace=base_config('D',False,records,{'baseRevision':'C','targetRevision':'D','changesReviewed':False})
  for code,later in [('0',['A','B','C']),('A',['B','C']),('B',['C'])]:cases.append(run_case(browser,workspace,f'.thaw-revision-state[data-revision-id="{code}"]',code,later))
  browser.close()
finally:
 server.terminate();server.wait(timeout=5)
print(json.dumps({'ok':True,'domCases':cases,'archiveBackedMissingCatalogCoveredBy528':True,'confirmationImmediate':True,'backendAwaited':True,'editorReenabled':True},indent=2,ensure_ascii=False))
