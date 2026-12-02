'use strict';
import * as pdfjsLib from './pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs', import.meta.url).href;

function safeExternalUri(value) {
  const uri=String(value||'').trim();
  if(!uri||uri.length>2048||/[\u0000-\u001f\u007f]/.test(uri))return '';
  return /^(https?:\/\/|mailto:)/i.test(uri)?uri:'';
}

async function resolveDestination(document, rawDestination) {
  let destination=rawDestination;
  if(typeof destination==='string')destination=await document.getDestination(destination);
  if(!Array.isArray(destination)||destination.length<1)return null;
  const first=destination[0];
  let pageIndex=null;
  if(Number.isInteger(first))pageIndex=first;
  else if(first&&Number.isInteger(first.num)){
    try{pageIndex=await document.getPageIndex(first);}catch{return null;}
  }
  if(!Number.isInteger(pageIndex)||pageIndex<0||pageIndex>=document.numPages)return null;
  const mode=destination[1]?.name||String(destination[1]||'').replace(/^\//,'');
  let targetY=null;
  const yIndex=mode==='XYZ'?3:(mode==='FitH'||mode==='FitBH'?2:(mode==='FitR'?5:-1));
  if(yIndex>=0&&Number.isFinite(Number(destination[yIndex])))targetY=Number(destination[yIndex]);
  return {pageIndex,targetY,mode:mode||'Fit'};
}

async function flattenOutline(document, sourceItems) {
  const results=[];
  let sequence=0;
  async function visit(item,level,parentId) {
    const id=`outline-${++sequence}`;
    const children=Array.isArray(item?.items)?item.items:[];
    let destination=null;
    try{destination=await resolveDestination(document,item?.dest);}catch{destination=null;}
    const record={id,parentId,title:String(item?.title||'').trim()||`Lesezeichen ${sequence}`,level,pageIndex:destination?.pageIndex??null,targetY:destination?.targetY??null,destinationMode:destination?.mode||'',bold:Boolean(item?.bold),italic:Boolean(item?.italic),color:Array.isArray(item?.color)?item.color:null};
    results.push(record);
    for(const child of children)await visit(child,level+1,id);
  }
  for(const item of sourceItems||[])await visit(item,1,null);
  // A structural parent is allowed to have no own destination. Keep it and use
  // the first descendant destination, or page 1 only if the whole branch has none.
  for(let index=results.length-1;index>=0;index--){
    const record=results[index];if(Number.isInteger(record.pageIndex))continue;
    const descendant=results.slice(index+1).find(candidate=>candidate.parentId===record.id&&Number.isInteger(candidate.pageIndex));
    if(descendant){record.pageIndex=descendant.pageIndex;record.targetY=descendant.targetY;record.destinationMode=descendant.destinationMode;record.destinationInherited=true;}
  }
  const byId=new Map(results.map(item=>[item.id,item]));
  function inherited(item){if(Number.isInteger(item.pageIndex))return item.pageIndex;const parent=byId.get(item.parentId);return parent?inherited(parent):0;}
  for(const record of results)if(!Number.isInteger(record.pageIndex)){record.pageIndex=inherited(record);record.destinationInherited=true;record.destinationMode='Fit';}
  return results;
}

export async function inspectPdfNavigation(bytes) {
  const data=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
  const loadingTask=pdfjsLib.getDocument({data:data.slice(),disableAutoFetch:false,disableStream:false});
  const document=await loadingTask.promise;
  try{
    const outline=await flattenOutline(document,await document.getOutline());
    const links=[];let sequence=0;
    for(let pageNumber=1;pageNumber<=document.numPages;pageNumber++){
      const page=await document.getPage(pageNumber);
      const annotations=await page.getAnnotations({intent:'display'});
      for(const annotation of annotations||[]){
        if(annotation?.subtype!=='Link'||!Array.isArray(annotation.rect)||annotation.rect.length<4)continue;
        const rect={x1:Math.min(annotation.rect[0],annotation.rect[2]),y1:Math.min(annotation.rect[1],annotation.rect[3]),x2:Math.max(annotation.rect[0],annotation.rect[2]),y2:Math.max(annotation.rect[1],annotation.rect[3])};
        if(rect.x2-rect.x1<.1||rect.y2-rect.y1<.1)continue;
        let destination=null;
        try{destination=await resolveDestination(document,annotation.dest);}catch{destination=null;}
        if(destination){links.push({id:`link-${++sequence}`,sourcePageIndex:pageNumber-1,kind:'internal',targetPageIndex:destination.pageIndex,targetY:destination.targetY,destinationMode:destination.mode,rect});continue;}
        const uri=safeExternalUri(annotation.url||annotation.unsafeUrl);
        if(uri)links.push({id:`link-${++sequence}`,sourcePageIndex:pageNumber-1,kind:'external',uri,rect});
      }
    }
    return {pageCount:document.numPages,outline,links,engine:`PDF.js ${pdfjsLib.version||''}`.trim()};
  }finally{
    await document.destroy();
    await loadingTask.destroy().catch(()=>{});
  }
}

export {safeExternalUri,resolveDestination};
