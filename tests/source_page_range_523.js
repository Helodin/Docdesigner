'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.resolve(__dirname,'..');
global.window=global;global.DOMMatrix=class{};global.ImageData=class{};global.Path2D=class{};
global.PDFLib=require(path.join(root,'Docdesign5/ui/pdf-lib.min.js'));
global.fetch=async url=>{const bytes=fs.readFileSync(path.join(root,'Docdesign5/ui',String(url)));return{ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}};
for(const file of ['office_profiles.js','project_contacts.js','outline_numbering.js','rich_text.js','revision_manager.js','browser_compiler.js'])vm.runInThisContext(fs.readFileSync(path.join(root,'Docdesign5/ui',file),'utf8'),{filename:file});
const {PDFDocument,PDFName,PDFHexString,PDFString,StandardFonts}=PDFLib;
const assert=(value,message)=>{if(!value)throw new Error(message)};
function addAnnotation(page,dict,context){const ref=context.register(context.obj(dict)),name=PDFName.of('Annots');let annots=page.node.get(name);annots=annots?context.lookup(annots):context.obj([]);if(!page.node.get(name))page.node.set(name,annots);annots.push(ref);}
function linkSiblings(context,nodes,parentRef){nodes.forEach((node,index)=>{node.dict.set(PDFName.of('Parent'),parentRef);if(index)node.dict.set(PDFName.of('Prev'),nodes[index-1].ref);if(index<nodes.length-1)node.dict.set(PDFName.of('Next'),nodes[index+1].ref);});}
async function fixture(){
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica);
 for(let index=0;index<6;index++)pdf.addPage([300,420]).drawText(`Source page ${index+1}`,{x:30,y:370,size:16,font});
 const pages=pdf.getPages(),c=pdf.context,items=[];
 for(let index=0;index<120;index++){const pageIndex=index%6,dict=c.obj({Title:PDFHexString.fromText(`Bookmark ${String(index+1).padStart(3,'0')}`),Dest:c.obj([pages[pageIndex].ref,PDFName.of('Fit')])}),ref=c.register(dict);items.push({dict,ref,pageIndex});}
 const rootDict=c.obj({Type:PDFName.of('Outlines')}),rootRef=c.register(rootDict);linkSiblings(c,items,rootRef);rootDict.set(PDFName.of('First'),items[0].ref);rootDict.set(PDFName.of('Last'),items.at(-1).ref);rootDict.set(PDFName.of('Count'),c.obj(items.length));pdf.catalog.set(PDFName.of('Outlines'),rootRef);
 // 105 valid links on included source page 3 to included source page 4.
 for(let index=0;index<105;index++){const y=40+(index%30)*9;addAnnotation(pages[2],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Link'),Rect:c.obj([20+(index%3)*70,y,80+(index%3)*70,y+7]),Border:c.obj([0,0,0]),A:c.obj({S:PDFName.of('GoTo'),D:c.obj([pages[3].ref,PDFName.of('Fit')])})},c);}
 // Included source page 2 points to excluded page 5 and must be removed for range 2-4.
 addAnnotation(pages[1],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Link'),Rect:c.obj([20,320,180,340]),Border:c.obj([0,0,0]),A:c.obj({S:PDFName.of('GoTo'),D:c.obj([pages[4].ref,PDFName.of('Fit')])})},c);
 // Excluded source page 1 points into the range and must not appear.
 addAnnotation(pages[0],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Link'),Rect:c.obj([20,300,180,320]),Border:c.obj([0,0,0]),A:c.obj({S:PDFName.of('GoTo'),D:c.obj([pages[1].ref,PDFName.of('Fit')])})},c);
 addAnnotation(pages[3],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Link'),Rect:c.obj([20,280,180,300]),Border:c.obj([0,0,0]),A:c.obj({S:PDFName.of('URI'),URI:PDFString.of('https://example.com/range')})},c);
 addAnnotation(pages[2],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Text'),Rect:c.obj([40,250,62,272]),Contents:PDFString.of('Included annotation')},c);
 addAnnotation(pages[4],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Text'),Rect:c.obj([40,250,62,272]),Contents:PDFString.of('Excluded annotation')},c);
 return new Uint8Array(await pdf.save({useObjectStreams:false}));
}
function entry(overrides={}){return{id:'source',documentId:'doc-source',type:'file',title:'Range source',sourcePath:'source.pdf',fileType:'pdf',include:true,toc:true,level:1,showTitle:false,importSourceBookmarks:true,showSourceBookmarksInToc:true,sourceTocDepth:0,sourceBookmarkDepth:0,importSourceLinks:true,importExternalLinks:true,importSourceAnnotations:true,sourceAnnotationMode:'preserve',pageSelection:{mode:'range',from:2,to:4},...overrides};}
function config(sourceEntry,extra=[]){return{project:{title:'Page range 5.2.3'},projectContacts:{rows:[],columns:{}},officeProfile:{profileId:'gbd-gfe-bozen'},cover:{enabled:false,mode:'none'},layoutDefaults:{paperSize:'original',orientation:'original',itemsPerPage:1,marginMm:0,gapMm:0,newPagePerObject:true},entries:[sourceEntry,...extra],output:{filename:'range.pdf',tableOfContents:false,revisionOverview:false,bookmarks:true,pageNumbers:false,countCoverPage:true},headerFooter:{enabled:false,header:{enabled:false},footer:{enabled:false}},revision:{active:'0',revisions:[],capturePageFingerprints:true,pageLabelsByDocument:{},reservedPageLabels:[]}};}
async function compile(bytes,cfg){let output;const result=await BrowserCompiler.compileReport({config:cfg,preview:false,api:{fileBytes:async()=>bytes,convertWord:async()=>({pdfPath:'source.pdf',cached:true}),updateCachedPdf:async()=>{},progress:()=>{},writeOutput:async data=>{output=data;return{outputPath:'memory.pdf',outputFilename:'range.pdf'}}}});return{result,pdf:await PDFDocument.load(output)};}
async function mustReject(bytes,pageSelection,fragment){let failed=false;try{await compile(bytes,config(entry({pageSelection})));}catch(error){failed=String(error.message).includes(fragment);}assert(failed,`Expected validation error containing ${fragment}`);}
(async()=>{
 window.DocdesignSourceNavigation=await import(path.join(root,'Docdesign5/ui/source_navigation.mjs'));
 const bytes=await fixture();
 const ranged=await compile(bytes,config(entry()));
 assert(ranged.result.pageCount===3,`2-4 must emit 3 pages, got ${ranged.result.pageCount}`);
 assert(JSON.stringify(ranged.result.pageMap.map(item=>item.sourcePage))===JSON.stringify([2,3,4]),'Source-to-final mapping is not 2,3,4');
 const state=ranged.result.sourcePageStates[0];assert(state.totalPages===6&&state.from===2&&state.to===4&&state.selectedPages.join(',')==='2,3,4','Source page state is wrong');
 assert(ranged.result.sourceBookmarkStates.length===60,'Out-of-range bookmarks were not hidden');
 assert(ranged.result.sourceLinkStates.length===106,'Links from/to excluded pages were not safely filtered');
 assert(ranged.result.sourceLinkStates.filter(item=>item.kind==='internal').every(item=>item.targetSourcePageIndex===3),'An excluded internal target was remapped');
 assert(ranged.result.sourceAnnotationStates.reduce((sum,item)=>sum+item.copied,0)===1,'Only the included annotation should be copied');
 assert(ranged.result.documentPageStates[0].pages.map(item=>item.sourceIndex).join(',')==='1,2,3','Revision page state did not retain original source indices');
 const finalAnnotations=DocdesignPdfImportTest.extractSourceAnnotations(ranged.pdf);assert(finalAnnotations.length===1&&finalAnnotations[0].contents==='Included annotation','Excluded annotation leaked into final PDF');
 const all=await compile(bytes,config(entry({pageSelection:{mode:'all',from:2,to:4}})));assert(all.result.pageCount===6&&all.result.sourceBookmarkStates.length===120&&all.result.sourceLinkStates.length===108,'Switching back to all pages did not restore the full source');
 const single=await compile(bytes,config(entry({pageSelection:{mode:'range',from:3,to:3}})));assert(single.result.pageCount===1&&single.result.pageMap[0].sourcePage===3&&single.result.sourceBookmarkStates.length===20&&single.result.sourceLinkStates.length===0,'Single page 3-3 is wrong');
 const first=await compile(bytes,config(entry({pageSelection:{mode:'range',from:1,to:1}})));assert(first.result.pageCount===1&&first.result.pageMap[0].sourcePage===1,'First-page selection failed');
 const last=await compile(bytes,config(entry({pageSelection:{mode:'range',from:6,to:6}})));assert(last.result.pageCount===1&&last.result.pageMap[0].sourcePage===6,'Last-page selection failed');
 const word=await compile(bytes,config(entry({fileType:'docx',sourcePath:'source.docx',pageSelection:{mode:'range',from:5,to:6}})));assert(word.result.pageCount===2&&word.result.pageMap.map(item=>item.sourcePage).join(',')==='5,6','DOCX post-conversion range failed');
 const disabled={...entry({id:'disabled',documentId:'doc-disabled',include:false,pageSelection:{mode:'range',from:9,to:1}})};const withDisabled=await compile(bytes,config(entry({pageSelection:{mode:'range',from:2,to:4}}),[disabled]));assert(withDisabled.result.pageCount===3&&!withDisabled.result.sourcePageStates.some(item=>item.entryId==='disabled'),'Disabled object affected range compilation');
 await mustReject(bytes,{mode:'range',from:0,to:2},'mindestens 1');await mustReject(bytes,{mode:'range',from:2,to:7},'Gesamtseitenzahl 6');await mustReject(bytes,{mode:'range',from:5,to:2},'darf nicht größer');
 console.log(JSON.stringify({ok:true,totalSourcePages:state.totalPages,rangePages:state.selectedPages,physicalPages:ranged.result.pageCount,bookmarksIncluded:ranged.result.sourceBookmarkStates.length,linksIncluded:ranged.result.sourceLinkStates.length,annotationsIncluded:1,wordPages:word.result.pageMap.map(item=>item.sourcePage),allPagesRestored:all.result.pageCount,invalidRangesRejected:3},null,2));
})().catch(error=>{console.error(error.stack||error);process.exit(1)});
