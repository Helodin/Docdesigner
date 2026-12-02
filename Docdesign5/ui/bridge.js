'use strict';
(() => {
  if (!window.chrome?.webview) { document.body.innerHTML='<main style="padding:40px;font:16px Arial"><h1>Docdesign 5</h1><p>Diese Oberfläche muss im nativen Windows-WebView2-Host ausgeführt werden.</p></main>'; return; }
  let nextId=1, progressCallback=()=>{}; const pending=new Map();
  window.chrome.webview.addEventListener('message',event=>{const response=event.data;if(!response?.id||!pending.has(response.id))return;const {resolve,reject}=pending.get(response.id);pending.delete(response.id);response.ok?resolve(response.result):reject(new Error(response.error||'Unbekannter nativer Hostfehler.'));});
  function call(method,args={}){const id=`host-${Date.now()}-${nextId++}`;return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});try{window.chrome.webview.postMessage({id,method,args});}catch(error){pending.delete(id);reject(error);}})}
  function fromBase64(value){const binary=atob(value||''),bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes;}
  function toBase64(value){const bytes=value instanceof Uint8Array?value:new Uint8Array(value);let result='';for(let i=0;i<bytes.length;i+=0x8000)result+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(result);}
  async function readFileBytes(path){const info=await call('fileInfo',{path}),chunks=[];let offset=0,total=0;while(offset<info.length){const part=await call('fileChunk',{path,offset,count:3*1024*1024}),bytes=fromBase64(part.base64);chunks.push(bytes);offset+=bytes.length;total+=bytes.length;if(part.eof)break;}const result=new Uint8Array(total);let at=0;for(const chunk of chunks){result.set(chunk,at);at+=chunk.length;}return result;}
  async function writeOutput(bytes,filename,preview,expectedPages=0){const data=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes),begin=await call('beginOutput',{filename,preview,expectedPages}),size=begin.chunkSize||3*1024*1024;for(let offset=0;offset<data.length;offset+=size)await call('appendOutputChunk',{transferId:begin.transferId,bytes:toBase64(data.subarray(offset,offset+size))});return call('finishOutput',{transferId:begin.transferId});}
  async function writeGeneratedAsset(bytes,filename,kind='pdf'){const data=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes),begin=await call('beginGeneratedAsset',{filename,kind}),size=begin.chunkSize||3*1024*1024;for(let offset=0;offset<data.length;offset+=size)await call('appendGeneratedAssetChunk',{transferId:begin.transferId,bytes:toBase64(data.subarray(offset,offset+size))});return call('finishGeneratedAsset',{transferId:begin.transferId});}
  const api={
    fileBytes:readFileBytes, imagePngBytes:async path=>fromBase64((await call('imagePngBytes',{path})).base64),
    convertWord:sourcePath=>call('convertWord',{sourcePath}), updateCachedPdf:(pdfPath,bytes)=>call('updateCachedPdf',{pdfPath,bytes:toBase64(bytes)}),
    renderLatex:async payload=>{const result=await call('renderLatex',payload);return{...result,bytes:fromBase64(result.base64)};},
    writeOutput, trace:()=>Promise.resolve({ok:true}), progress:message=>progressCallback(message)
  };
  window.statik={
    loadProject:()=>call('loadProject'), selectProjectFolder:()=>call('selectProjectFolder'), selectCustomCover:()=>call('selectCustomCover'), selectProjectImage:()=>call('selectProjectImage'), selectCoverLogo:()=>call('importImageFile'),
    importClipboardImage:name=>call('importClipboardImage',{name}), importImageFile:()=>call('importImageFile'), imageInfo:path=>call('imageInfo',{path}), imagePngBytes:async path=>fromBase64((await call('imagePngBytes',{path})).base64), writeGeneratedAsset,
    createImageWordDocument:payload=>call('createImageWordDocument',payload), diagnoseWord:sourcePath=>call('diagnoseWord',{sourcePath}), freezeRevision:payload=>call('freezeRevision',payload), thawRevision:payload=>call('thawRevision',payload),
    nextRevision:config=>call('nextRevision',{config}), selectReplacement:documentId=>call('selectReplacement',{documentId}), importOneNote:payload=>call('importOneNote',payload), setProjectFolder:projectRoot=>call('setProjectFolder',{projectRoot}),
    listRecentProjects:()=>call('listRecentProjects'), openRecentProject:projectRoot=>call('openRecentProject',{projectRoot}), removeRecentProject:projectRoot=>call('removeRecentProject',{projectRoot}), selectProjectLibraryRoot:()=>call('selectProjectLibraryRoot'), scanProjectLibrary:()=>call('scanProjectLibrary'),
    saveProject:config=>call('saveProject',{config}), rescanProject:config=>call('rescanProject',{config}), readProjectFile:readFileBytes, projectFileInfo:path=>call('fileInfo',{path}), compileReport:({config,preview})=>window.BrowserCompiler.compileReport({config,preview,api}),
    getLatexCapabilities:(runTests=false)=>call('getLatexCapabilities',{runTests}), renderLatex:async payload=>{const result=await call('renderLatex',payload);return{...result,bytes:fromBase64(result.base64)};}, listFonts:()=>call('listFonts'),
    openPath:path=>call('openPath',{path}), openSource:path=>call('openSource',{path}), revealSource:path=>call('revealSource',{path}), relinkSource:(documentId,currentPath)=>call('relinkSource',{documentId,currentPath}), openOutputFolder:()=>call('openOutputFolder'), openProjectFolder:()=>call('openProjectFolder'), backendHealth:()=>Promise.resolve({ok:true,product:'Docdesign',version:'5.3.4',architecture:'.NET 10 WebView2 direct host'}),
    beginCompileTrace:()=>{}, compileTrace:()=>Promise.resolve({ok:true}), showError:payload=>call('showError',payload), showNotice:payload=>call('showNotice',payload), onProgress:callback=>{progressCallback=callback;return()=>{progressCallback=()=>{};};}
  };
})();
