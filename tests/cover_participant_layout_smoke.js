'use strict';
const fs=require('fs');
const path=require('path');
const vm=require('vm');
const root=path.resolve(__dirname,'..');
global.window=global;
global.DOMMatrix=class DOMMatrix{};global.ImageData=class ImageData{};global.Path2D=class Path2D{};
global.PDFLib=require(path.join(root,'Docdesign5/ui/pdf-lib.min.js'));
global.fetch=async url=>{
  const file=path.join(root,'Docdesign5/ui',String(url));
  const bytes=fs.readFileSync(file);
  return {ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)};
};
for(const file of ['office_profiles.js','project_contacts.js','outline_numbering.js','rich_text.js','browser_compiler.js']){
  vm.runInThisContext(fs.readFileSync(path.join(root,'Docdesign5/ui',file),'utf8'),{filename:file});
}
(async()=>{
  window.DocdesignSourceNavigation=await import(path.join(root,'Docdesign5/ui/source_navigation.mjs'));
  const source=await PDFLib.PDFDocument.create();
  source.addPage([595.28,841.89]);
  const sourceBytes=await source.save({useObjectStreams:false});
  const out=path.join(root,'test-output','cover-5.0.3-smoke.pdf');
  fs.mkdirSync(path.dirname(out),{recursive:true});
  const contacts=[
    {id:'owner',role:'Bauherr',projectKey:'owner',enabled:true,fields:{company:true,contact:true,address:true,email:true,phone:true,website:true,note:true},contact:'',address:'',email:'',phone:'',website:'',note:''},
    {id:'client',role:'Auftraggeber',projectKey:'client',enabled:true,fields:{company:true,contact:true,address:true,email:true,phone:true,website:true,note:true},contact:'',address:'',email:'',phone:'',website:'',note:''},
    {id:'architect',role:'Architekt',projectKey:'architect',enabled:true,fields:{company:true,contact:true,address:true,email:true,phone:true,website:true,note:true},contact:'',address:'',email:'',phone:'',website:'',note:''},
    {id:'structuralEngineer',role:'Statiker / Tragwerksplaner',projectKey:'structuralEngineer',enabled:true,fields:{company:true,contact:true,address:true,email:true,phone:true,website:true,note:true},contact:'',address:'',email:'',phone:'',website:'',note:''},
    {id:'reviewer',role:'Prüfingenieur / Prüfer',projectKey:'reviewer',enabled:true,fields:{company:true,contact:true,address:true,email:true,phone:true,website:true,note:true},contact:'',address:'',email:'',phone:'',website:'',note:''}
  ];
  const config={
    project:{title:'Statische Berechnung',projectName:'Beispielprojekt',projectNumber:'TD-503',constructionObject:'Industriehalle',owner:'Siemens Energy',client:'MPS Archonic',architect:'MPS Archonic',structuralEngineer:'GBD ZT GmbH',reviewer:'Ohnike & Herbert',author:'',location:'',reportDocumentNumber:'001',documentNumber:'001',phase:'',date:'17.11.2026',additionalInfo:''},
    projectFields:{enabled:{title:true,projectName:true,projectNumber:true,constructionObject:true,owner:true,client:true,architect:true,structuralEngineer:true,author:true,reviewer:true,location:true,documentNumber:true,phase:true,date:true,additionalInfo:true},order:['title','projectName','projectNumber','constructionObject','owner','client','architect','structuralEngineer','author','reviewer','location','documentNumber','phase','date','additionalInfo']},
    projectContacts:{columns:{company:true,contact:true,address:true,email:true,phone:true,website:false,note:false},rows:contacts},
    officeProfile:{profileId:'gfe-bozen',coverBlockEnabled:false,fields:{}},
    cover:{enabled:true,mode:'automatic',sourcePath:'',watermark:false},
    layoutDefaults:{paperSize:'A4',orientation:'portrait',itemsPerPage:1,arrangement:'vertical',marginMm:12,gapMm:6,newPagePerObject:true,frameEnabled:false},
    entries:[{id:'content-1',type:'file',title:'Inhalt',sourcePath:'smoke-source.pdf',include:true,ignored:false,missing:false,level:1,showInToc:false,showHeading:false}],
    output:{filename:'cover-5.0.3-smoke.pdf',tableOfContents:false,bookmarks:false,pageNumbers:false,countCoverPage:true,maxTocDepth:5},
    headerFooter:{enabled:false},revisions:[]
  };
  const api={
    fileBytes:async()=>sourceBytes,
    convertWord:async()=>{throw new Error('unexpected Word conversion');},
    updateCachedPdf:async()=>{},
    progress:()=>{},
    writeOutput:async(bytes)=>{fs.writeFileSync(out,Buffer.from(bytes));return {outputPath:out};}
  };
  const result=await BrowserCompiler.compileReport({config,preview:true,api});
  const bytes=fs.readFileSync(out);
  const loaded=await PDFLib.PDFDocument.load(bytes);
  if(result.pageCount!==2||loaded.getPageCount()!==2)throw new Error(`expected 2 pages, got ${result.pageCount}/${loaded.getPageCount()}`);
  const compiler=fs.readFileSync(path.join(root,'Docdesign5/ui/browser_compiler.js'),'utf8');
  if(/drawText\(column\.label/.test(compiler)||/height:headerHeight/.test(compiler))throw new Error('participant table header drawing remains');
  if(!compiler.includes("y-=sectionLabelSize+7"))throw new Error('explicit participant-title spacing missing');
  console.log(JSON.stringify({ok:true,out,pageCount:loaded.getPageCount(),bytes:bytes.length}));
})().catch(error=>{console.error(error.stack||error);process.exit(1);});
