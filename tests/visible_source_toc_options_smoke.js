'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');const root=path.resolve(__dirname,'..');
global.window=global;global.DOMMatrix=class DOMMatrix{};global.ImageData=class ImageData{};global.Path2D=class Path2D{};global.PDFLib=require(path.join(root,'Docdesign5/ui/pdf-lib.min.js'));global.fetch=async url=>{const b=fs.readFileSync(path.join(root,'Docdesign5/ui',String(url)));return{ok:true,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}};for(const f of ['office_profiles.js','project_contacts.js','outline_numbering.js','rich_text.js','browser_compiler.js'])vm.runInThisContext(fs.readFileSync(path.join(root,'Docdesign5/ui',f),'utf8'),{filename:f});
(async()=>{
 window.DocdesignSourceNavigation=await import(path.join(root,'Docdesign5/ui/source_navigation.mjs'));
 const sourceBytes=new Uint8Array(fs.readFileSync(path.join(root,'tests/acceptance/Source_119_nested_bookmarks.pdf'))),sourceNavigation=await window.DocdesignSourceNavigation.inspectPdfNavigation(sourceBytes);
 const excluded=[sourceNavigation.outline[0].id,sourceNavigation.outline[1].id];
 const outDir=path.join(root,'test-output','visible-source-toc-options');fs.mkdirSync(outDir,{recursive:true});
 const makeConfig=()=>({project:{title:'Visible source TOC options'},cover:{enabled:false,mode:'none'},layoutDefaults:{paperSize:'original',orientation:'original',itemsPerPage:1,marginMm:0,gapMm:0,newPagePerObject:true,frameEnabled:false},entries:[{id:'doc',type:'file',title:'Document parent',sourcePath:'source.pdf',fileType:'pdf',include:true,level:1,showTitle:false,toc:true,importSourceBookmarks:true,sourceBookmarkDepth:0,showSourceBookmarksInToc:true,sourceTocDepth:2,excludedSourceTocBookmarkIds:excluded,importSourceLinks:true,importExternalLinks:true}],output:{filename:'visible-source-toc.pdf',tableOfContents:true,bookmarks:true,pageNumbers:false,countCoverPage:true,maxTocDepth:5},headerFooter:{enabled:false},revision:{revisions:[]}});
 async function compile(preview){const file=path.join(outDir,preview?'preview.pdf':'final.pdf');const api={fileBytes:async()=>sourceBytes,progress:()=>{},writeOutput:async bytes=>{fs.writeFileSync(file,Buffer.from(bytes));return{outputPath:file,outputFilename:path.basename(file)}}};return {result:await BrowserCompiler.compileReport({config:makeConfig(),preview,api}),file};}
 const preview=await compile(true),final=await compile(false);
 for(const item of [preview,final]){
  const sourceRows=item.result.tocVisibleItems.filter(row=>row.sourceBookmark);
  if(sourceRows.length!==33)throw new Error(`Depth-2/exclusion filter expected 33 source rows, got ${sourceRows.length}`);
  if(sourceRows.some(row=>excluded.some(id=>row.entryId.endsWith(`:${id}`))))throw new Error('Individually excluded source TOC item remained visible');
  if(item.result.pageCount!==24+item.result.tocPageCount)throw new Error('TOC rows generated visible report-heading pages');
  if(item.result.sourceBookmarkStates.length!==119)throw new Error('TOC filtering changed imported PDF outlines');
  if(item.result.tocPageCount<1)throw new Error('Visible TOC missing');
 }
 for(const key of ['pageCount','tocPageCount'])if(preview.result[key]!==final.result[key])throw new Error(`Preview/final ${key} mismatch`);
 if(JSON.stringify(preview.result.tocVisibleItems)!==JSON.stringify(final.result.tocVisibleItems))throw new Error('Preview/final visible TOC model mismatch');
 const previewNav=await window.DocdesignSourceNavigation.inspectPdfNavigation(new Uint8Array(fs.readFileSync(preview.file))),finalNav=await window.DocdesignSourceNavigation.inspectPdfNavigation(new Uint8Array(fs.readFileSync(final.file)));
 if(previewNav.outline.length!==121||finalNav.outline.length!==121)throw new Error('Visible TOC options changed final PDF outline hierarchy');
 if(previewNav.links.filter(x=>x.kind==='internal').length!==37||finalNav.links.filter(x=>x.kind==='internal').length!==37)throw new Error('Expected 34 clickable TOC rows plus 3 source links');
 console.log(JSON.stringify({ok:true,sourceOutlineItems:119,visibleSourceRows:33,depth:2,excluded:2,tocPages:final.result.tocPageCount,finalPages:final.result.pageCount,previewFinalParity:true,internalLinks:37,files:{preview:preview.file,final:final.file}},null,2));
})().catch(error=>{console.error(error.stack||error);process.exit(1)});
