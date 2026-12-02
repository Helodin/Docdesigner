from pathlib import Path
import json,subprocess,time,urllib.request,base64
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];port=8898
server=subprocess.Popen(['python3','-m','http.server',str(port),'--bind','127.0.0.1','--directory',str(root/'Docdesign5'/'ui')],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
for _ in range(40):
 try:urllib.request.urlopen(f'http://127.0.0.1:{port}/index.html',timeout=.2);break
 except Exception:time.sleep(.1)

def record(code):return {'id':code,'date':'17.11.2026','description':'Erstausgabe' if code=='0' else code,'frozen':True,'pdfPath':f'Revisionen/Rev_{code}/rev{code}.pdf','baselineManifest':{'schema':3,'revision':code,'structureHash':code,'structure':[],'documents':[]},'changes':[]}
def snapshot(code,records):
 return {'project':{'title':'Recovery','date':'17.11.2026'},'entries':[{'id':'doc','documentId':'doc-main','type':'file','title':f'Main {code}','sourcePath':'main.pdf','fileType':'pdf','include':True,'level':1}], 'output':{'filename':f'rev{code}.pdf','tableOfContents':False,'revisionOverview':True},'cover':{'enabled':False,'mode':'none'},'layoutDefaults':{},'headerFooter':{},'documentNaming':{'enabled':False,'components':{}},'revision':{'active':code,'frozen':True,'description':'Erstausgabe' if code=='0' else code,'revisions':records,'events':[],'pendingChanges':[],'pageLabelsByDocument':{},'reservedPageLabels':[]}}
def base_config(records=None,workspace=False):
 events=[]
 for code in ['0','A','B','C']:
  events += [{'timestampUtc':'2026-11-17T10:00:00Z','revision':code,'type':'freeze','message':f'freeze {code}'},{'timestampUtc':'2026-11-17T10:01:00Z','revision':code,'type':'workspace-created','message':'workspace'},{'timestampUtc':'2026-11-17T10:02:00Z','revision':code,'type':'revision-prepared','message':'prepared'}]
 cfg=snapshot('0',records or []);cfg['revision']['events']=events
 if workspace:cfg=snapshot('D',records or []);cfg['revision'].update({'active':'D','frozen':False,'workspace':{'baseRevision':'C','targetRevision':'D','changesReviewed':False},'events':events})
 return cfg
def archive_files():
 files={};records=[]
 for code in ['0','A','B','C']:
  rec=record(code);records.append(rec);snap=snapshot(code,json.loads(json.dumps(records)));snap['revision']['revisions'][-1].update(rec)
  files[f'Revisionen/Rev_{code}/bericht.snapshot.json']=json.dumps(snap).encode();files[f'Revisionen/Rev_{code}/revision.json']=json.dumps(rec).encode();files[f'Revisionen/Rev_{code}/rev{code}.pdf']=b'%PDF-1.7\narchive-'+code.encode()
 return files

def init_script(config,files):
 encoded={k:base64.b64encode(v).decode() for k,v in files.items()}
 return f"""
 window.__calls=[];window.__notices=[];window.__errors=[];window.__files={json.dumps(encoded)};
 window.confirm=()=>true;window.prompt=()=> 'Recovery Korrektur';
 window.chrome={{webview:(()=>{{const listeners=[];let current={json.dumps(config)};return{{addEventListener:(n,cb)=>{{if(n==='message')listeners.push(cb)}},postMessage:(req)=>{{window.__calls.push({{method:req.method,args:req.args}});let ok=true,result={{ok:true}},error='';try{{
  if(req.method==='loadProject')result={{config:current,created:false,warnings:[],projectRoot:'C:/Projects/Recovery'}};
  else if(req.method==='listRecentProjects')result={{projectRoot:'C:/Projects/Recovery',projectLibraryRoot:'C:/Projects',projects:[]}};
  else if(req.method==='saveProject'||req.method==='thawRevision'){{current=structuredClone(req.args.config);result={{config:current}};}}
  else if(req.method==='fileInfo'){{const b=window.__files[req.args.path];if(!b)throw new Error('Datei fehlt: '+req.args.path);result={{length:atob(b).length}};}}
  else if(req.method==='fileChunk'){{const b=window.__files[req.args.path];if(!b)throw new Error('Datei fehlt: '+req.args.path);result={{base64:b,eof:true}};}}
  else if(req.method==='beginGeneratedAsset')result={{transferId:'x',chunkSize:999999}};
  else if(req.method==='appendGeneratedAssetChunk')result={{ok:true}};
  else if(req.method==='finishGeneratedAsset')result={{sourcePath:'.Docdesign/generated/pdf/recovery.pdf',fileType:'pdf'}};
  else if(req.method==='showNotice'){{window.__notices.push(req.args);result={{ok:true}};}}
  else if(req.method==='showError'){{window.__errors.push(req.args);result={{ok:true}};}}
 }}catch(e){{ok=false;error=e.message}}setTimeout(()=>listeners.forEach(cb=>cb({{data:{{id:req.id,ok,result,error}}}})),0)}}}}}})()}};
 """
def open_page(browser,config,files):
 page=browser.new_page(viewport={'width':1500,'height':950});page.add_init_script(init_script(config,files));page.goto(f'http://127.0.0.1:{port}/index.html',wait_until='networkidle');page.wait_for_selector('#entryList .entry');return page
try:
 with sync_playwright() as p:
  browser=p.chromium.launch(headless=True,executable_path='/opt/pw-browsers/chromium_headless_shell-1228/chrome-headless-shell-linux64/chrome-headless-shell',args=['--no-sandbox'])
  # A: inconsistent metadata, real archives available -> recover 0/A/B/C and thaw 0.
  page=open_page(browser,base_config([]),archive_files());page.wait_for_function("() => Docdesign528TestHooks.getConfig().revision.revisions.filter(x=>x.frozen).length===4");page.click('#revisionBtn');page.wait_for_selector('#revisionModal:not(.hidden)');assert page.locator('#revisionList .revision-row').count()==4
  page.locator('.thaw-revision-state[data-revision-id="0"]').click();page.wait_for_function("() => window.__calls.some(x=>x.method==='thawRevision')");state=page.evaluate("() => ({active:Docdesign528TestHooks.getConfig().revision.active,correction:Docdesign528TestHooks.getConfig().revision.correction,errors:window.__errors,revisions:Docdesign528TestHooks.getConfig().revision.revisions})");assert state['active']=='0' and state['correction'] and not state['errors'];assert all(next(x for x in state['revisions'] if x['id']==c).get('requiresReviewDueToCorrection') for c in ['A','B','C']);page.close()
  # B: no archives -> no fake snapshots, explicit Recovery diagnosis, no mutation/thaw.
  page=open_page(browser,base_config([]),{});page.wait_for_function("() => Docdesign528TestHooks.getConfig().revision.recovery?.status==='required'");page.click('#revisionBtn');page.wait_for_selector('#revisionModal:not(.hidden)');assert page.locator('#revisionList').inner_text().find('Noch keine eingefrorene Revision')>=0;assert 'Snapshot unvollständig' in page.locator('#revisionRecoveryPanel').inner_text();page.click('#thawRevisionBtn');page.wait_for_function("() => window.__errors.length>0");missing=page.evaluate("() => ({errors:window.__errors,calls:window.__calls,revisions:Docdesign528TestHooks.getConfig().revision.revisions,recovery:Docdesign528TestHooks.getConfig().revision.recovery})");assert 'Revisionen/Rev_0/bericht.snapshot.json' in missing['errors'][-1]['message'];assert not any(x['method']=='thawRevision' for x in missing['calls']);assert missing['revisions']==[];page.click('#revisionRecoveryBtn');page.wait_for_function("() => window.__notices.length>0");page.close()
  # C: fresh 0/A/B/C records + archives, restart -> complete list and every snapshot resolvable/read-only capable.
  records=[record(c) for c in ['0','A','B','C']];page=open_page(browser,base_config(records,workspace=True),archive_files());page.wait_for_function("() => Docdesign528TestHooks.getConfig().revision.recovery?.status==='ok'");page.click('#revisionBtn');page.wait_for_selector('#revisionModal:not(.hidden)');assert page.locator('#revisionList .revision-row').count()==4;resolved=page.evaluate("async () => {const out=[];for(const c of ['0','A','B','C']){const r=await Docdesign528TestHooks.resolveFrozenRevisionByCode(c);out.push([c,!!r,!!r?.stateSnapshot,!!r?.pdfPath]);}return out}");assert all(all(row[1:]) for row in resolved);assert page.locator('.thaw-revision-state').count()==4;page.close();browser.close()
finally:
 server.terminate();server.wait(timeout=5)
print(json.dumps({'ok':True,'archivePresentRecovered':['0','A','B','C'],'thaw0Works':True,'archiveMissingRecoveryRequired':True,'noFakeSnapshot':True,'diagnosticPath':'Revisionen/Rev_0/bericht.snapshot.json','freshRestartFrozenList':['0','A','B','C'],'allSnapshotsResolvable':True},indent=2))
