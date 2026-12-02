'use strict';
(() => {
  const text = value => String(value ?? '').trim();
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const enc = new TextEncoder();

  function normalizeCode(value) {
    const code=text(value).toUpperCase();
    if(code==='0'||/^[A-Z]{1,2}$/.test(code))return code;
    throw new Error('Ungültige Revision. Zulässig sind 0, A-Z und AA-ZZ.');
  }
  function codeOrdinal(value) {
    const code=normalizeCode(value); if(code==='0')return 0;
    if(code.length===1)return code.charCodeAt(0)-64;
    return 26+(code.charCodeAt(0)-65)*26+(code.charCodeAt(1)-64);
  }
  function compareCodes(a,b){return codeOrdinal(a)-codeOrdinal(b);}
  function nextCode(value){const n=codeOrdinal(value);if(n>=702)throw new Error('Auf Revision ZZ folgt keine weitere Standardrevision.');if(n===0)return'A';if(n<=25)return String.fromCharCode(65+n);const z=n-26;return String.fromCharCode(65+Math.floor(z/26))+String.fromCharCode(65+(z%26));}

  async function sha256Hex(bytes) {
    const data=bytes instanceof Uint8Array?bytes:enc.encode(String(bytes??''));
    const digest=await crypto.subtle.digest('SHA-256',data);
    return [...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,'0')).join('');
  }
  function cleanSnapshot(config) {
    const snapshot=clone(config);
    const revision=snapshot.revision||{};
    revision.revisions=(revision.revisions||[]).map(item=>{
      const copy={...item};delete copy.stateSnapshot;delete copy.baselineManifest;delete copy.thawRecoveryPoints;return copy;
    });
    revision.events=(revision.events||[]).slice(-500);
    delete revision.workingSnapshot;
    snapshot.revision=revision;
    return snapshot;
  }

  async function manifest(config, readFileBytes, documentPageStates=[]) {
    const pageByDocument=new Map((documentPageStates||[]).map(state=>[state.documentId||state.entryId,state]));
    const effectiveIncluded=new Map(),headingStack=[];
    for(const entry of config.entries||[]){const level=Math.max(1,Number(entry.level)||1);while(headingStack.length&&headingStack.at(-1).level>=level)headingStack.pop();const own=entry.include!==false&&entry.ignored!==true,ancestors=headingStack.every(item=>item.active),active=own&&ancestors;effectiveIncluded.set(entry.id,active);if(entry.type==='heading')headingStack.push({level,active});}
    const documents=[];
    for(const [structureIndex,entry] of (config.entries||[]).filter(item=>item.type==='file'||item.type==='comment').entries()){
      let bytes=new Uint8Array(),hash='',error='';
      if(entry.type==='comment'){
        const payload={text:String(entry.text||''),textMode:entry.textMode||'text',textUseGbdStyle:entry.textUseGbdStyle!==false,textTypography:entry.textTypography||null};
        bytes=enc.encode(JSON.stringify(payload));hash=await sha256Hex(bytes);
      }else if(entry.missing)error='Datei fehlt';
      else try{bytes=await readFileBytes(entry.sourcePath);hash=await sha256Hex(bytes);}catch(e){error=e?.message||String(e);}
      const pageState=pageByDocument.get(entry.documentId||entry.id)||{};
      const pages=(pageState.pages||[]).map((page,index)=>({index,fingerprint:text(page.fingerprint),label:text(page.label||entry.logicalPages?.[index]),slot:text(page.slot||page.label||entry.logicalPages?.[index]||String(index+1))}));
       documents.push({documentId:entry.documentId||entry.id,entryId:entry.id,kind:entry.type,title:text(entry.title||entry.sourcePath||'Textobjekt'),sourcePath:text(entry.sourcePath||'bericht.yaml'),fileType:text(entry.fileType||entry.textMode||'text'),included:effectiveIncluded.get(entry.id)===true,missing:Boolean(entry.type==='file'&&(entry.missing||error)),structureIndex,level:Number(entry.level)||1,pageSelection:clone(entry.pageSelection||{mode:'all'}),byteLength:bytes.length,sha256:hash,error,pages});
    }
    documents.sort((a,b)=>a.documentId.localeCompare(b.documentId));
    const structure=(config.entries||[]).map((entry,index)=>{const ownIncluded=entry.include!==false&&entry.ignored!==true,preface=entry.prefaceEnabled===true&&String(entry.prefaceText||'').trim()?String(entry.prefaceText):undefined;return{id:entry.id,documentId:entry.documentId||'',type:entry.type,title:text(entry.title),level:Number(entry.level)||1,include:entry.include!==false,ignored:entry.ignored===true,index,pageSelection:clone(entry.pageSelection||null),textMode:entry.type==='comment'?(entry.textMode||'text'):undefined,textTypography:entry.type==='comment'?clone(entry.textTypography||null):undefined,preface,effectiveIncluded:effectiveIncluded.get(entry.id)!==ownIncluded?effectiveIncluded.get(entry.id):undefined};});
    const structureHash=await sha256Hex(enc.encode(JSON.stringify(structure)));
    return {schema:3,createdAtUtc:new Date().toISOString(),revision:normalizeCode(config.revision?.active||'0'),structureHash,structure,documents};
  }

  function diffManifests(previous,current) {
    const before=new Map((previous?.documents||[]).map(item=>[item.documentId,item]));
    const after=new Map((current?.documents||[]).map(item=>[item.documentId,item]));
    const changes=[];
    for(const [id,item] of after){
      const old=before.get(id);
      if(!old){if(item.included&&!item.missing)changes.push(change('new',item,null));}
      else if(old.included&&!old.missing&&(!item.included||item.missing))changes.push(change('removed',null,old));
      else if(old.sha256!==item.sha256||old.missing!==item.missing||old.included!==item.included||old.sourcePath!==item.sourcePath||old.title!==item.title||Number(old.structureIndex)!==Number(item.structureIndex)||Number(old.level)!==Number(item.level)||JSON.stringify(old.pageSelection||{mode:'all'})!==JSON.stringify(item.pageSelection||{mode:'all'}))changes.push(change('changed',item,old));
    }
    for(const [id,item] of before)if(!after.has(id))changes.push(change('removed',null,item));
    if(previous?.structureHash&&current?.structureHash&&previous.structureHash!==current.structureHash)changes.push({changeId:'changed:__structure',status:'changed',documentId:'__structure',entryId:'',title:'Berichtsstruktur und Kapitel',sourcePath:'bericht.yaml',previousPath:'bericht.yaml',previousHash:previous.structureHash,currentHash:current.structureHash,description:'',notRequired:false,affectedPages:[]});
    return changes.sort((a,b)=>(a.title||'').localeCompare(b.title||'')||a.documentId.localeCompare(b.documentId));
  }
  function change(status,current,previous){
    const item=current||previous||{};
    return{changeId:`${status}:${item.documentId}`,status,documentId:item.documentId,entryId:current?.entryId||previous?.entryId||'',title:item.title||item.sourcePath||item.documentId,sourcePath:current?.sourcePath||previous?.sourcePath||'',previousPath:previous?.sourcePath||'',previousHash:previous?.sha256||'',currentHash:current?.sha256||'',description:'',notRequired:false,affectedPages:[]};
  }

  function lcsMatches(oldPages,newPages){
    const n=oldPages.length,m=newPages.length,dp=Array.from({length:n+1},()=>new Uint16Array(m+1));
    for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)dp[i][j]=oldPages[i].fingerprint&&oldPages[i].fingerprint===newPages[j].fingerprint?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
    const matches=[];let i=0,j=0;
    while(i<n&&j<m){if(oldPages[i].fingerprint&&oldPages[i].fingerprint===newPages[j].fingerprint){matches.push([i,j]);i++;j++;}else if(dp[i+1][j]>=dp[i][j+1])i++;else j++;}
    return matches;
  }
  function slotStem(page,index){return text(page?.slot||page?.label||String(index+1)).replace(/([A-Z]{1,2})$/,'')||String(index+1);}
  function uniqueInsertedSlot(anchor,reserved,counters){
    const base=text(anchor)||'1';let n=(counters.get(base)||0)+1,slot;
    do{slot=`${base}.${n++}`;}while(reserved.has(slot));
    counters.set(base,n-1);reserved.add(slot);return slot;
  }

  function mapRevisionPages(previousPages,currentPages,revisionCode,reservedLabels=[]) {
    const code=normalizeCode(revisionCode),oldPages=(previousPages||[]).map((p,i)=>({...p,index:i,slot:slotStem(p,i)})),newPages=(currentPages||[]).map((p,i)=>({...p,index:i}));
    if(code==='0')return{pages:newPages.map((p,i)=>({index:i,fingerprint:p.fingerprint,slot:slotStem(p,i),label:text(p.label||slotStem(p,i)),status:'initial',previousIndex:null})),removed:[],ambiguous:[]};
    const matches=lcsMatches(oldPages,newPages),pages=new Array(newPages.length),removed=[],ambiguous=[];
    const reserved=new Set([...reservedLabels.map(text),...oldPages.map(p=>p.slot)]),insertCounters=new Map();
    const anchors=[[-1,-1],...matches,[oldPages.length,newPages.length]];
    for(let k=0;k<anchors.length-1;k++){
      const [oi,nj]=anchors[k],[on,nn]=anchors[k+1];
      if(on<oldPages.length&&nn<newPages.length){const old=oldPages[on],cur=newPages[nn];pages[nn]={index:nn,fingerprint:cur.fingerprint,slot:old.slot,label:text(old.label||old.slot),status:'unchanged',previousIndex:on};}
      const oldSegment=[];for(let a=oi+1;a<on;a++)oldSegment.push(a);
      const newSegment=[];for(let b=nj+1;b<nn;b++)newSegment.push(b);
      const paired=Math.min(oldSegment.length,newSegment.length);
      for(let x=0;x<paired;x++){
        const oldIndex=oldSegment[x],newIndex=newSegment[x],slot=oldPages[oldIndex].slot;
        pages[newIndex]={index:newIndex,fingerprint:newPages[newIndex].fingerprint,slot,label:`${slot}${code}`,status:'changed',previousIndex:oldIndex};
        ambiguous.push({previousIndex:oldIndex,currentIndex:newIndex,reason:'Seiteninhalt geändert - Annotationen prüfen'});
      }
      for(const oldIndex of oldSegment.slice(paired))removed.push({previousIndex:oldIndex,slot:oldPages[oldIndex].slot,label:oldPages[oldIndex].label||oldPages[oldIndex].slot});
      let anchor=paired?oldPages[oldSegment[paired-1]]?.slot:(oi>=0?oldPages[oi]?.slot:(on<oldPages.length?oldPages[on]?.slot:'1'));
      for(const newIndex of newSegment.slice(paired)){
        const slot=uniqueInsertedSlot(anchor,reserved,insertCounters);
        pages[newIndex]={index:newIndex,fingerprint:newPages[newIndex].fingerprint,slot,label:`${slot}${code}`,status:'inserted',previousIndex:null};anchor=slot;
      }
    }
    return{pages,removed,ambiguous};
  }

  function buildRevisionPageMaps(previousManifest,currentPageStates,revisionCode,reservedLabels=[]){
    const oldById=new Map((previousManifest?.documents||[]).map(doc=>[doc.documentId,doc]));
    const maps={},removed=[];
    for(const state of currentPageStates||[]){const id=state.documentId||state.entryId,old=oldById.get(id);if(!old){const pages=(state.pages||[]).map((p,i)=>({index:i,fingerprint:p.fingerprint,slot:text(p.slot||p.label||String(i+1)),label:`${text(p.slot||p.label||String(i+1))}${revisionCode}`,status:'new',previousIndex:null}));maps[id]={documentId:id,pages,removed:[],ambiguous:[]};continue;}const mapped=mapRevisionPages(old.pages||[],state.pages||[],revisionCode,reservedLabels);maps[id]={documentId:id,...mapped};removed.push(...mapped.removed.map(item=>({...item,documentId:id})));}
    for(const old of previousManifest?.documents||[])if(!(currentPageStates||[]).some(state=>(state.documentId||state.entryId)===old.documentId))removed.push(...(old.pages||[]).map((page,index)=>({documentId:old.documentId,previousIndex:index,slot:slotStem(page,index),label:page.label||slotStem(page,index)})));
    return{maps,removed,reservedLabels:[...new Set([...reservedLabels,...removed.map(item=>item.slot)])]};
  }

  function remapAnnotations(config,pageMaps){
    const findings=[];
    for(const entry of config.entries||[]){const map=pageMaps?.[entry.documentId||entry.id];if(!map)continue;const oldLabels=new Map();for(const page of map.pages||[])if(page.previousIndex!=null)oldLabels.set(page.previousIndex,page);
      for(const annotation of entry.annotations||[]){let oldIndex=-1;if(annotation.logicalPage){const previous=(entry.logicalPages||[]).indexOf(annotation.logicalPage);if(previous>=0)oldIndex=previous;}if(oldIndex<0&&Number(annotation.sourcePage)>0)oldIndex=Number(annotation.sourcePage)-1;const target=oldLabels.get(oldIndex);if(!target){annotation.reviewRequired=true;annotation.orphan=true;findings.push({entryId:entry.id,annotationId:annotation.id,status:'review',reason:'Keine eindeutige Zielseite in der neuen Revision'});continue;}annotation.logicalPage=target.label;annotation.sourcePage=target.index+1;annotation.reviewRequired=target.status==='changed';annotation.orphan=false;if(annotation.reviewRequired)findings.push({entryId:entry.id,annotationId:annotation.id,status:'review',reason:'Zielseite wurde geändert'});}
      entry.logicalPages=(map.pages||[]).map(page=>page.label);
    }
    return findings;
  }

  function validateDescriptions(overall,changes){
    if(!text(overall))throw new Error('Für die Revision ist eine übergeordnete Gesamtbeschreibung erforderlich.');
    const missing=(changes||[]).filter(item=>!item.notRequired&&!text(item.description));
    if(missing.length)throw new Error(`Für ${missing.length} Änderung(en) fehlt eine Einzelbeschreibung oder die bewusste Markierung „nicht erforderlich“.`);
    return true;
  }

  function revisionsForSelection(revisions,selectedCode){const limit=codeOrdinal(selectedCode);return(revisions||[]).filter(item=>{try{return codeOrdinal(item.id)<=limit;}catch{return false;}}).sort((a,b)=>compareCodes(a.id,b.id));}

  window.DocdesignRevisionManager={normalizeCode,codeOrdinal,compareCodes,nextCode,sha256Hex,cleanSnapshot,manifest,diffManifests,mapRevisionPages,buildRevisionPageMaps,remapAnnotations,validateDescriptions,revisionsForSelection,clone};
})();
