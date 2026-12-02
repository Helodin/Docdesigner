'use strict';
const fs=require('fs');const path=require('path');const vm=require('vm');
const root=path.resolve(__dirname,'..');
global.window=global;global.DOMMatrix=class DOMMatrix{};global.ImageData=class ImageData{};global.Path2D=class Path2D{};
global.PDFLib=require(path.join(root,'Docdesign5/ui/pdf-lib.min.js'));
global.fetch=async url=>{const file=path.join(root,'Docdesign5/ui',String(url));const bytes=fs.readFileSync(file);return{ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}};
for(const file of ['office_profiles.js','project_contacts.js','outline_numbering.js','rich_text.js','browser_compiler.js'])vm.runInThisContext(fs.readFileSync(path.join(root,'Docdesign5/ui',file),'utf8'),{filename:file});
const {PDFDocument,PDFName,PDFHexString,PDFString}=PDFLib;

function linkSiblings(context,nodes,parentRef){
  nodes.forEach((node,index)=>{node.dict.set(PDFName.of('Parent'),parentRef);if(index)node.dict.set(PDFName.of('Prev'),nodes[index-1].ref);if(index<nodes.length-1)node.dict.set(PDFName.of('Next'),nodes[index+1].ref);});
  return nodes.length;
}

(async()=>{
  window.DocdesignSourceNavigation=await import(path.join(root,'Docdesign5/ui/source_navigation.mjs'));
  const source=await PDFDocument.create();const font=await source.embedFont(PDFLib.StandardFonts.Helvetica);
  for(let index=0;index<24;index++){const page=source.addPage([595.28,841.89]);page.drawText(`Source page ${index+1}`,{x:50,y:780,size:18,font});}
  const context=source.context,pages=source.getPages();
  const legacyDests=context.obj({});const nameTreePairs=context.obj([]);source.catalog.set(PDFName.of('Dests'),legacyDests);
  source.catalog.set(PDFName.of('Names'),context.obj({Dests:context.obj({Names:nameTreePairs})}));
  let ordinal=0;
  function destinationFor(pageIndex,mode){
    const page=pages[pageIndex];
    if(mode===0)return {Dest:context.obj([page.ref,PDFName.of('Fit')])};
    if(mode===1)return {A:context.obj({S:PDFName.of('GoTo'),D:context.obj([page.ref,PDFName.of('XYZ'),null,760,null])})};
    const name=`dest${ordinal}`;const array=context.obj([page.ref,PDFName.of(mode===2?'FitH':'Fit'),mode===2?720:null]);
    if(mode===2){legacyDests.set(PDFName.of(name),array);return {Dest:PDFName.of(name)};}
    nameTreePairs.push(PDFString.of(name));nameTreePairs.push(array);return {A:context.obj({S:PDFName.of('GoTo'),D:PDFString.of(name)})};
  }
  function makeItem(title,level,pageIndex,children=[],structural=false){
    ordinal++;const payload=structural?{}:destinationFor(pageIndex,ordinal%4);const dict=context.obj({Title:PDFHexString.fromText(title),...payload});const ref=context.register(dict);const node={dict,ref,title,level,pageIndex,children};
    if(children.length){linkSiblings(context,children,ref);dict.set(PDFName.of('First'),children[0].ref);dict.set(PDFName.of('Last'),children.at(-1).ref);dict.set(PDFName.of('Count'),context.obj(children.reduce((sum,child)=>sum+1+child.children.length,0)));}
    return node;
  }
  const roots=[];
  const rootTitles=['Deckblatt','Inhalt','Dokument-Hauptknoten','A Revisionsübersicht','B Vorbemerkungen','1 Basisobjekte','2 Spezielle Objekte'];
  for(let r=0;r<7;r++){
    const children=[];
    for(let c=0;c<4;c++){
      let childTitle=`${rootTitles[r]} - Abschnitt ${c+1}`;
      if(rootTitles[r]==='1 Basisobjekte'&&c===0)childTitle='1.1 Materialien';
      if(rootTitles[r]==='1 Basisobjekte'&&c===1)childTitle='1.2 Querschnitte';
      const grandchildren=[];
      for(let g=0;g<3;g++){const target=(r*17+c*4+g)%24;grandchildren.push(makeItem(`${childTitle}.${g+1}`,3,target));}
      children.push(makeItem(childTitle,2,(r*17+c*4)%24,grandchildren,c===2));
    }
    roots.push(makeItem(rootTitles[r],1,(r*17)%24,children,r===2));
  }
  if(ordinal!==119)throw new Error(`Fixture must contain exactly 119 outline items, got ${ordinal}`);
  const outlineRoot=context.obj({Type:PDFName.of('Outlines')}),outlineRootRef=context.register(outlineRoot);linkSiblings(context,roots,outlineRootRef);outlineRoot.set(PDFName.of('First'),roots[0].ref);outlineRoot.set(PDFName.of('Last'),roots.at(-1).ref);outlineRoot.set(PDFName.of('Count'),context.obj(119));source.catalog.set(PDFName.of('Outlines'),outlineRootRef);source.catalog.set(PDFName.of('PageMode'),PDFName.of('UseOutlines'));
  // Three internal links exercise early, middle and late targets.
  for(const [sourcePage,targetPage,y] of [[0,1,700],[11,12,620],[23,22,540]]){
    const annot=context.obj({Type:PDFName.of('Annot'),Subtype:PDFName.of('Link'),Rect:context.obj([50,y,250,y+24]),Border:context.obj([0,0,0]),A:context.obj({S:PDFName.of('GoTo'),D:context.obj([pages[targetPage].ref,PDFName.of('XYZ'),null,700,null])})});
    const ref=context.register(annot),key=PDFName.of('Annots');let annots=pages[sourcePage].node.get(key);annots=annots?context.lookup(annots):context.obj([]);if(!pages[sourcePage].node.get(key))pages[sourcePage].node.set(key,annots);annots.push(ref);
  }
  const sourceBytes=await source.save({useObjectStreams:false});
  const outDir=path.join(root,'test-output','outline-119');fs.mkdirSync(outDir,{recursive:true});fs.writeFileSync(path.join(outDir,'source-119.pdf'),Buffer.from(sourceBytes));
  const inactiveEntries=Array.from({length:9},(_,index)=>({id:`inactive-${index+1}`,type:'file',title:`Deaktivierte Quelle ${index+1}`,sourcePath:`inactive-${index+1}.pdf`,fileType:'pdf',include:false,level:1,showTitle:false,toc:true,importSourceBookmarks:true,showSourceBookmarksInToc:true,sourceBookmarkDepth:0,importSourceLinks:true,importExternalLinks:true}));
  const config={project:{title:'119 bookmark acceptance',projectName:'Outline acceptance',date:'17.11.2026'},cover:{enabled:false,mode:'none'},layoutDefaults:{paperSize:'original',orientation:'original',itemsPerPage:1,marginMm:0,gapMm:0,newPagePerObject:true,frameEnabled:false},entries:[{id:'document-119',type:'file',title:'NBGK_1396_-GBD-EG_TD24214_LP4_RST_027_A_Lastabtrag Sozialtrakt H96',sourcePath:'source-119.pdf',fileType:'pdf',include:true,level:1,showTitle:false,toc:true,importSourceBookmarks:true,showSourceBookmarksInToc:true,sourceTocDepth:0,sourceBookmarkDepth:0,importSourceLinks:true,importExternalLinks:true},...inactiveEntries],output:{filename:'compiled-119.pdf',tableOfContents:true,bookmarks:true,pageNumbers:true,countCoverPage:true,maxTocDepth:5},headerFooter:{enabled:false},revision:{revisions:[]}};
  const outputPath=path.join(outDir,'compiled-119.pdf');const api={fileBytes:async()=>sourceBytes,progress:()=>{},writeOutput:async bytes=>{fs.writeFileSync(outputPath,Buffer.from(bytes));return{outputPath,outputFilename:'compiled-119.pdf'}}};
  const result=await BrowserCompiler.compileReport({config,preview:false,api});
  if(result.pageCount!==24+result.tocPageCount)throw new Error(`Inactive sources or outline rows changed physical page count: ${result.pageCount}`);
  if(result.finalPageModel.total!==result.pageCount||result.finalPageModel.pages.some(page=>page.visibleNumber>result.finalPageModel.total))throw new Error('Final page model allows Seite > SeitenGesamt');
  if((result.navigation||[]).some(item=>String(item.id).startsWith('inactive-')))throw new Error('Inactive source leaked into navigation');
  const finalBytes=new Uint8Array(fs.readFileSync(outputPath));const navigationModule=await import(path.join(root,'Docdesign5/ui/source_navigation.mjs'));
  const sourceNavigation=await navigationModule.inspectPdfNavigation(sourceBytes),finalNavigation=await navigationModule.inspectPdfNavigation(finalBytes);
  const importedUi=(result.navigation||[]).filter(item=>item.sourceBookmark);
  const finalImported=finalNavigation.outline.filter(item=>item.level>=2&&item.title!=='Inhaltsverzeichnis');
  const tocPages=Number(result.tocPageCount||0);if(tocPages<2)throw new Error(`Expected a multi-page TOC, got ${tocPages} page(s)`);
  if(Number(result.tocIterationCount||0)<2)throw new Error('TOC page count was not stabilized iteratively');
  const sourceTocItems=(result.tocVisibleItems||[]).filter(item=>item.sourceBookmark);if(sourceTocItems.length!==119)throw new Error(`Visible TOC contains ${sourceTocItems.length} source rows, expected 119`);
  if(sourceNavigation.outline.length!==119)throw new Error(`Source outline count ${sourceNavigation.outline.length}, expected 119`);
  if(importedUi.length!==119)throw new Error(`Docdesign contents imported ${importedUi.length}, expected 119`);
  if(finalImported.length!==119)throw new Error(`Final PDF imported outline count ${finalImported.length}, expected 119`);
  for(let index=0;index<119;index++){
    const sourceItem=sourceNavigation.outline[index],finalItem=finalImported[index];
    if(finalItem.title!==sourceItem.title)throw new Error(`Title/order mismatch at ${index}: ${sourceItem.title} / ${finalItem.title}`);
    if(finalItem.level!==sourceItem.level+1)throw new Error(`Hierarchy mismatch for ${sourceItem.title}: ${sourceItem.level} / ${finalItem.level}`);
    if(finalItem.pageIndex!==sourceItem.pageIndex+tocPages)throw new Error(`Physical target mismatch for ${sourceItem.title}: ${sourceItem.pageIndex+1} / ${finalItem.pageIndex+1}`);
    if(sourceTocItems[index].pageLabel!==String(sourceItem.pageIndex+tocPages+1))throw new Error(`Visible/logical page label mismatch for ${sourceItem.title}: ${sourceTocItems[index].pageLabel}`);
  }
  const expectedTitles=['Deckblatt','A Revisionsübersicht','B Vorbemerkungen','1 Basisobjekte','1.1 Materialien','1.2 Querschnitte','2 Spezielle Objekte'];
  for(const title of expectedTitles)if(!finalNavigation.outline.some(item=>item.title===title))throw new Error(`Missing final outline title: ${title}`);
  const samples=[sourceNavigation.outline[0],sourceNavigation.outline[59],sourceNavigation.outline[118]];
  for(const sample of samples){const final=finalNavigation.outline.find(item=>item.title===sample.title);if(!final)throw new Error(`Missing sample ${sample.title}`);const expectedPage=tocPages+sample.pageIndex;if(final.pageIndex!==expectedPage)throw new Error(`Wrong target for ${sample.title}: ${final.pageIndex+1}, expected ${expectedPage+1}`);}
  const internalFinal=finalNavigation.links.filter(link=>link.kind==='internal');if(internalFinal.length!==123)throw new Error(`Expected 120 clickable TOC rows plus 3 imported internal links, got ${internalFinal.length}`);
  const tocLinks=internalFinal.filter(link=>link.sourcePageIndex<tocPages);if(tocLinks.length!==120)throw new Error(`Expected 120 TOC links, got ${tocLinks.length}`);
  if(tocLinks[0].targetPageIndex!==tocPages)throw new Error('Document TOC row does not target the first physical content page');
  for(let index=0;index<119;index++)if(tocLinks[index+1].targetPageIndex!==sourceNavigation.outline[index].pageIndex+tocPages)throw new Error(`TOC click target mismatch at source bookmark ${index+1}`);
  if((result.sourceLinkStates||[]).length!==3)throw new Error(`Expected 3 imported source-link states, got ${(result.sourceLinkStates||[]).length}`);
  const expectedLinkTargets=[1,12,22].map(index=>index+tocPages);
  for(const target of expectedLinkTargets)if(!internalFinal.some(link=>link.targetPageIndex===target))throw new Error(`Missing remapped link target physical page ${target+1}`);

  const withoutToc=structuredClone(config);withoutToc.output.tableOfContents=false;withoutToc.output.filename='compiled-no-toc.pdf';
  const outputApi=name=>({...api,writeOutput:async bytes=>{const p=path.join(outDir,name);fs.writeFileSync(p,Buffer.from(bytes));return{outputPath:p,outputFilename:path.basename(p)};}});
  const noTocResult=await BrowserCompiler.compileReport({config:withoutToc,preview:true,api:outputApi('compiled-no-toc.pdf')});
  if(noTocResult.pageCount!==24||noTocResult.finalPageModel.total!==24||noTocResult.tocPageCount!==0)throw new Error(`TOC off must produce exactly 24 active source pages, got ${noTocResult.pageCount}`);

  const withCover=structuredClone(withoutToc);withCover.cover={enabled:true,mode:'automatic'};withCover.output.countCoverPage=false;withCover.output.filename='compiled-cover-not-counted.pdf';
  const coverResult=await BrowserCompiler.compileReport({config:withCover,preview:true,api:outputApi('compiled-cover-not-counted.pdf')});
  if(coverResult.pageCount!==25||coverResult.finalPageModel.total!==24||coverResult.finalPageModel.pages[0].counted!==false)throw new Error('Disabled cover counting is inconsistent with the final page model');

  const twoActive=structuredClone(config);twoActive.entries[1]={...twoActive.entries[1],include:true,sourcePath:'source-second.pdf',showSourceBookmarksInToc:false,importSourceBookmarks:false,importSourceLinks:false};twoActive.output.filename='compiled-two-active.pdf';
  const twoActiveResult=await BrowserCompiler.compileReport({config:twoActive,preview:true,api:outputApi('compiled-two-active.pdf')});
  if(twoActiveResult.pageCount!==48+twoActiveResult.tocPageCount||twoActiveResult.finalPageModel.pages.some(page=>page.visibleNumber>twoActiveResult.finalPageModel.total))throw new Error('Activating a second document did not rebuild one consistent final page model');
  console.log(JSON.stringify({ok:true,sourceOutlineCount:sourceNavigation.outline.length,finalOutlineCount:finalNavigation.outline.length,importedOutlineCount:finalImported.length,visibleTocSourceRows:sourceTocItems.length,tocPages,tocIterations:result.tocIterationCount,docdesignContentsImported:importedUi.length,internalLinks:internalFinal.length,samples:samples.map(sample=>({title:sample.title,sourcePage:sample.pageIndex+1,finalPage:finalNavigation.outline.find(item=>item.title===sample.title).pageIndex+1})),outputPath},null,2));
})().catch(error=>{console.error(error.stack||error);process.exit(1);});
