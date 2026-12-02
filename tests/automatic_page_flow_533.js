'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.resolve(__dirname,'..');
global.window=global;global.DOMMatrix=class{};global.ImageData=class{};global.Path2D=class{};
global.PDFLib=require(path.join(root,'Docdesign5/ui/pdf-lib.min.js'));
global.fetch=async url=>{const bytes=fs.readFileSync(path.join(root,'Docdesign5/ui',String(url)));return{ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}};
for(const file of ['office_profiles.js','project_contacts.js','outline_numbering.js','rich_text.js','browser_compiler.js'])vm.runInThisContext(fs.readFileSync(path.join(root,'Docdesign5/ui',file),'utf8'),{filename:file});
const {PDFDocument,StandardFonts}=PDFLib;
const assert=(value,message)=>{if(!value)throw new Error(message)};
async function sourcePdf(pageCount=1,size=[300,220]){const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica);for(let i=0;i<pageCount;i++)pdf.addPage(size).drawText(`Source ${i+1}`,{x:20,y:size[1]-30,size:12,font});return new Uint8Array(await pdf.save({useObjectStreams:false}));}
const sources={one:awaitPromise(sourcePdf(1)),multi:awaitPromise(sourcePdf(3))};
function awaitPromise(promise){return promise}
function file(id,layout={},extra={}){return{id,type:'file',documentId:`doc-${id}`,title:id,sourcePath:extra.sourcePath||'one.pdf',fileType:extra.fileType||'pdf',include:true,toc:false,showTitle:false,importSourceBookmarks:false,importSourceLinks:false,layout:{layoutMode:'automatic',widthMode:'percent',widthPercent:100,heightMode:'percent',heightPercent:20,...layout},...extra};}
function base(entries){return{project:{title:'Automatic flow 5.3.3'},projectContacts:{rows:[],columns:{}},officeProfile:{profileId:'gbd-gfe-bozen'},documentClassification:{enabled:false},cover:{enabled:false,mode:'none'},layoutDefaults:{layoutMode:'automatic',paperSize:'A4',orientation:'portrait',marginMm:10,gapMm:2,horizontalGapMm:2,verticalGapMm:2,objectMarginTopMm:0,objectMarginBottomMm:0,objectMarginLeftMm:0,objectMarginRightMm:0,widthMode:'percent',widthPercent:100,heightMode:'content',heightPercent:100,newPagePerObject:false,frameEnabled:false},entries,output:{filename:'flow.pdf',tableOfContents:false,revisionOverview:false,bookmarks:false,pageNumbers:false,countCoverPage:true},headerFooter:{enabled:false,header:{enabled:false},footer:{enabled:false}},revision:{active:'0',revisions:[]}};}
async function compile(config,preview=true){let output;const result=await BrowserCompiler.compileReport({config,preview,api:{fileBytes:async p=>p==='multi.pdf'?await sources.multi:await sources.one,imagePngBytes:async()=>new Uint8Array(fs.readFileSync(path.join(root,'Docdesign5/ui/assets/gbd-logo-red.png'))),progress:()=>{},writeOutput:async bytes=>{output=bytes;return{outputPath:'memory.pdf',outputFilename:'flow.pdf'}}}});return{result,output};}
(async()=>{
  window.DocdesignSourceNavigation=await import(path.join(root,'Docdesign5/ui/source_navigation.mjs'));
  window.DocdesignRichText.toBlocks=source=>({blocks:[{type:'paragraph',runs:[{text:String(source||'')}],style:{}}],gbdStyle:true});
  sources.one=await sources.one;sources.multi=await sources.multi;
  const full={x:0,y:0,width:1000,height:1000},gap=10;
  let state=BrowserCompiler.createAutomaticFlowState(full);
  const two=[];for(let i=0;i<2;i++)two.push(BrowserCompiler.placeAutomaticFlowItem(state,{width:BrowserCompiler.automaticColumnWidth(full.width,50,gap),height:200,horizontalGap:gap,verticalGap:gap}));
  assert(two.every(item=>!item.needsNewPage)&&two[0].outer.row===1&&two[1].outer.row===1,'2 x 50% did not share one row');
  state=BrowserCompiler.createAutomaticFlowState(full);const three=[];for(let i=0;i<3;i++)three.push(BrowserCompiler.placeAutomaticFlowItem(state,{width:BrowserCompiler.automaticColumnWidth(full.width,33,gap),height:200,horizontalGap:gap,verticalGap:gap}));
  assert(three.every(item=>!item.needsNewPage)&&three.every(item=>item.outer.row===1),'3 x 33% did not share one row');
  const tenEntries=Array.from({length:10},(_,i)=>file(`shot-${i+1}`,{widthPercent:20,heightPercent:20}));
  const ten=await compile(base(tenEntries));
  assert(ten.result.pageCount===1,`10 small screenshots expected one page, got ${ten.result.pageCount}`);
  assert(new Set(ten.result.objectMap.filter(r=>r.kind==='source').map(r=>r.row)).size===2,'10 screenshots did not form two automatic rows');
  const halves=await compile(base([file('half-a',{widthPercent:50,heightPercent:30}),file('half-b',{widthPercent:50,heightPercent:30})]));
  const halfRegions=halves.result.objectMap.filter(r=>r.kind==='source');assert(halves.result.pageCount===1&&halfRegions.every(r=>r.row===1),'compiled 2 x 50% layout failed');
  const thirds=await compile(base([file('third-a',{widthPercent:33,heightPercent:25}),file('third-b',{widthPercent:33,heightPercent:25}),file('third-c',{widthPercent:33,heightPercent:25})]));
  assert(thirds.result.pageCount===1&&thirds.result.objectMap.filter(r=>r.kind==='source').every(r=>r.row===1),'compiled 3 x 33% layout failed');
  const mixedEntries=[{id:'text',type:'comment',title:'Text',text:'Kurzer Text',textMode:'text',include:true,toc:false,showTitle:false,layout:{layoutMode:'automatic',widthMode:'percent',widthPercent:100,heightMode:'percent',heightPercent:15}},file('pdf',{widthPercent:100,heightPercent:50}),file('image',{widthPercent:100,heightPercent:25},{sourcePath:'image.png',fileType:'png'})];
  const mixed=await compile(base(mixedEntries));assert(mixed.result.pageCount===1,'Text 15% + PDF 50% + image 25% did not fit one page');
  const forcedRow=await compile(base([file('row-a',{widthPercent:33,heightPercent:20}),file('row-b',{widthPercent:33,heightPercent:20,flowPlacement:'new-row'})]));
  const forcedRegions=forcedRow.result.objectMap.filter(r=>r.kind==='source');assert(forcedRegions[0].row===1&&forcedRegions[1].row===2,'new-row placement was ignored');
  const forcedPage=await compile(base([file('page-a',{widthPercent:50,heightPercent:20}),file('page-b',{widthPercent:50,heightPercent:20,flowPlacement:'new-page'})]));assert(forcedPage.result.pageCount===2,'new-page placement was ignored');
  const remaining=await compile(base([file('remaining-a',{widthPercent:100,heightPercent:25}),file('remaining-b',{widthPercent:100,heightMode:'remaining'})]));assert(remaining.result.pageCount===1,'remaining-height item did not use the current page');
  const individual=await compile(base([file('multi-individual',{widthPercent:50,heightPercent:30,multiPageMode:'individual'},{sourcePath:'multi.pdf'})]));assert(individual.result.pageCount===1&&individual.result.pageMap.length===3,'multi-page individual flow did not mix source pages');
  const block=await compile(base([file('multi-block',{multiPageMode:'block'},{sourcePath:'multi.pdf'})]));assert(block.result.pageCount===3&&block.result.pageMap.every((r,i)=>r.finalPage===i+1),'multi-page block did not remain contiguous/full-page');
  const mixedPaper=await compile(base([file('a4',{flowPlacement:'new-page'}),file('a3',{paperSize:'A3',flowPlacement:'new-page'})]));assert(mixedPaper.result.pageCount===2,'mixed A4/A3 report did not produce two physical pages');
  const preview=await compile(base(tenEntries),true),final=await compile(base(tenEntries),false);const geometry=x=>x.result.objectMap.filter(r=>r.kind==='source').map(({objectId,finalPage,x:xp,y,width,height,row,column})=>({objectId,finalPage,x:xp,y,width,height,row,column}));assert(JSON.stringify(geometry(preview))===JSON.stringify(geometry(final)),'F5 preview geometry differs from final PDF geometry');
  const legacy=BrowserCompiler.layoutDefaults({layoutDefaults:{itemsPerPage:4,arrangement:'horizontal'}});assert(legacy.layoutMode==='legacy'&&legacy.itemsPerPage===4,'legacy project migration changed the 1/2/4 preset');
  const persisted=JSON.parse(JSON.stringify(base([file('persisted',{widthMode:'fixed',widthMm:87,heightMode:'fixed',heightMm:63,horizontalAlign:'right',flowPlacement:'new-row',multiPageMode:'block',objectMarginTopMm:3,objectMarginBottomMm:4,objectMarginLeftMm:5,objectMarginRightMm:6,horizontalGapMm:7,verticalGapMm:8})])));const persistedLayout=BrowserCompiler.resolveLayout(persisted.entries[0],1,persisted);assert(persistedLayout.widthMm===87&&persistedLayout.heightMm===63&&persistedLayout.horizontalAlign==='right'&&persistedLayout.flowPlacement==='new-row'&&persistedLayout.multiPageMode==='block'&&persistedLayout.objectMarginRightMm===6&&persistedLayout.verticalGapMm===8,'save/close/reopen JSON round-trip lost automatic-flow properties');
  console.log(JSON.stringify({ok:true,version:'5.3.3',cases:{tenScreenshots:ten.result.pageCount,twoBy50:halves.result.pageCount,threeBy33:thirds.result.pageCount,mixedObjects:mixed.result.pageCount,newRow:forcedRegions.map(r=>r.row),newPage:forcedPage.result.pageCount,remaining:remaining.result.pageCount,multiPageIndividual:individual.result.pageCount,multiPageBlock:block.result.pageCount,mixedPaper:mixedPaper.result.pageCount,previewFinalGeometry:true,legacyPreserved:true,saveCloseReopen:true}},null,2));
})().catch(error=>{console.error(error.stack||error);process.exit(1)});
