'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.resolve(__dirname,'..');
global.window=global;global.__DOCDESIGN_TEST__=true;global.localStorage={getItem:()=>null,setItem:()=>{}};global.sessionStorage={getItem:()=>null,setItem:()=>{}};global.requestAnimationFrame=()=>0;global.cancelAnimationFrame=()=>{};global.CSS={escape:value=>String(value)};global.DOMMatrix=class{};global.ImageData=class{};global.Path2D=class{};
global.document={body:{classList:{add(){},remove(){}}},activeElement:{tagName:'BODY'},getElementById:()=>null,createElement:()=>({}),addEventListener(){},querySelectorAll:()=>[]};
global.DocdesignOfficeProfiles={'gbd-gfe-bozen':{}};global.DocdesignResolveOfficeProfile=()=>({});
global.PDFLib=require(path.join(root,'Docdesign5/ui/pdf-lib.min.js'));
global.fetch=async url=>{const bytes=fs.readFileSync(path.join(root,'Docdesign5/ui',String(url)));return{ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}};
for(const file of ['project_contacts.js','app.js','office_profiles.js','outline_numbering.js','rich_text.js','browser_compiler.js'])vm.runInThisContext(fs.readFileSync(path.join(root,'Docdesign5/ui',file),'utf8'),{filename:file});
(async()=>{
 window.DocdesignSourceNavigation=await import(path.join(root,'Docdesign5/ui/source_navigation.mjs'));
 const sourcePdf=await PDFLib.PDFDocument.create();sourcePdf.addPage([595.28,841.89]);const sourceBytes=await sourcePdf.save({useObjectStreams:false});
 const source={id:'source',type:'file',fileType:'pdf',sourcePath:'source.pdf',title:'Source',include:true,showTitle:false,toc:false,layout:{paperSize:'A3',orientation:'landscape',newPage:'always',fit:'contain',marginMm:9,gapMm:4,frameEnabled:true,frameThicknessMm:1,frameColor:'#B10508'}};
 const target={id:'target',type:'file',fileType:'pdf',sourcePath:'target.pdf',title:'Target',include:true,showTitle:false,toc:false,layout:{paperSize:'A4',orientation:'portrait',newPage:'always'}};
 const config={project:{},projectContacts:{rows:[],columns:{}},officeProfile:{profileId:'gbd-gfe-bozen',coverBlockEnabled:false},documentClassification:{enabled:false},cover:{enabled:false,mode:'none'},layoutDefaults:{paperSize:'A4',orientation:'portrait',itemsPerPage:1,arrangement:'vertical',marginMm:12,gapMm:6,newPagePerObject:true,frameEnabled:false},entries:[source,target],output:{filename:'brush.pdf',tableOfContents:false,revisionOverview:false,bookmarks:false,pageNumbers:false,countCoverPage:true},headerFooter:{enabled:false},revision:{active:'0',revisions:[]}};
 const hooks=window.Docdesign532TestHooks;hooks.setConfig(config);const payload=hooks.captureFormatBrushPayload(source,new Set(['layout','frame']));const applied=hooks.applyFormatBrushPayload(payload,[target]);if(applied.changed.length!==1)throw new Error('brush model apply failed');
 const outDir=path.join(root,'test-output','format-brush-compile-532');fs.mkdirSync(outDir,{recursive:true});
 async function compile(preview,name){const targetPath=path.join(outDir,name);const result=await BrowserCompiler.compileReport({config,preview,api:{fileBytes:async()=>sourceBytes,progress:()=>{},writeOutput:async bytes=>{fs.writeFileSync(targetPath,Buffer.from(bytes));return{outputPath:targetPath}}}});const doc=await PDFLib.PDFDocument.load(fs.readFileSync(targetPath));return{result,doc,targetPath};}
 const preview=await compile(true,'preview.pdf'),final=await compile(false,'final.pdf');
 if(preview.result.pageCount!==2||final.result.pageCount!==2)throw new Error('brush changed page count');
 for(const compiled of [preview,final]){const sizes=compiled.doc.getPages().map(page=>page.getSize());for(const size of sizes)if(!(size.width>size.height&&Math.abs(size.width-1190.55)<2&&Math.abs(size.height-841.89)<2))throw new Error(`copied A3 landscape layout missing in ${compiled.targetPath}: ${JSON.stringify(size)}`);}
 console.log(JSON.stringify({ok:true,preview:preview.targetPath,final:final.targetPath,pageCount:2,targetLayout:target.layout},null,2));
})().catch(error=>{console.error(error.stack||error);process.exit(1)});
