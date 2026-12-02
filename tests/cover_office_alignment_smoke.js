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
const formats=[
  {name:'a4',layout:{paperSize:'A4',orientation:'portrait'}},
  {name:'a3',layout:{paperSize:'A3',orientation:'portrait'}},
  {name:'custom',layout:{paperSize:'custom',customWidthMm:360,customHeightMm:240,orientation:'landscape'}}
];
const outputDir=path.join(root,'test-output','office-alignment');
fs.mkdirSync(outputDir,{recursive:true});
(async()=>{
  window.DocdesignSourceNavigation=await import(path.join(root,'Docdesign5/ui/source_navigation.mjs'));
  const source=await PDFLib.PDFDocument.create();source.addPage([595.28,841.89]);
  const sourceBytes=await source.save({useObjectStreams:false});
  const results=[];
  for(const format of formats){
    for(const preview of [true,false]){
      const mode=preview?'preview':'final';
      const out=path.join(outputDir,`${format.name}-${mode}.pdf`);
      const config={
        project:{title:'Statische Berechnung',projectName:'Aufstellerblock-Rastertest',projectNumber:'TD-503',constructionObject:'Testobjekt',owner:'',client:'',architect:'',structuralEngineer:'',reviewer:'',author:'Ilja Fischer',location:'',reportDocumentNumber:'001',documentNumber:'001',phase:'',date:'17.11.2026',additionalInfo:''},
        projectFields:{enabled:{title:true,projectName:true,projectNumber:true,constructionObject:true,owner:false,client:false,architect:false,structuralEngineer:false,author:false,reviewer:false,location:false,documentNumber:true,phase:false,date:true,additionalInfo:false},order:['title','projectName','projectNumber','constructionObject','documentNumber','date']},
        projectContacts:{columns:{company:true,contact:true,address:true,email:true,phone:true,website:false,note:false},rows:[]},
        officeProfile:{profileId:'gbd-gfe-bozen',coverBlockEnabled:true,useOverrides:true,fields:{name:true,descriptor:true,address:true,phone:true,email:true,web:true,companyRegister:false,vatId:false,activity:false,author:false},overrides:{email:'office.gfe+extremely-long-office-contact-for-hard-wrap-testing-without-any-space-and-with-extra-characters-0123456789@gbd.group'}},
        cover:{enabled:true,mode:'automatic',sourcePath:'',watermark:false},
        layoutDefaults:{...format.layout,itemsPerPage:1,arrangement:'vertical',marginMm:12,gapMm:6,newPagePerObject:true,frameEnabled:false},
        entries:[{id:'content-1',type:'file',title:'Inhalt',sourcePath:'smoke-source.pdf',include:true,ignored:false,missing:false,level:1,showInToc:false,showHeading:false}],
        output:{filename:`${format.name}-${mode}.pdf`,tableOfContents:false,bookmarks:false,pageNumbers:false,countCoverPage:true,maxTocDepth:5},
        headerFooter:{enabled:false},revisions:[]
      };
      const api={fileBytes:async()=>sourceBytes,convertWord:async()=>{throw new Error('unexpected Word conversion');},updateCachedPdf:async()=>{},progress:()=>{},writeOutput:async bytes=>{fs.writeFileSync(out,Buffer.from(bytes));return {outputPath:out};}};
      const result=await BrowserCompiler.compileReport({config,preview,api});
      const loaded=await PDFLib.PDFDocument.load(fs.readFileSync(out));
      const {width,height}=loaded.getPage(0).getSize();
      const expectedRight=width-Math.max(36,width*.085);
      if(result.pageCount!==2||loaded.getPageCount()!==2)throw new Error(`${format.name}/${mode}: expected 2 pages`);
      results.push({format:format.name,mode,out,width,height,expectedRight});
    }
  }
  const compiler=fs.readFileSync(path.join(root,'Docdesign5/ui/browser_compiler.js'),'utf8');
  for(const required of ['const officeRight=width-left','x:Math.max(officeLeft,officeRight-textWidth)','wrapTextHard(line.text,lineFont,fontSize,officeWidth)']){
    if(!compiler.includes(required))throw new Error(`missing office-alignment safeguard: ${required}`);
  }
  console.log(JSON.stringify({ok:true,results},null,2));
})().catch(error=>{console.error(error.stack||error);process.exit(1);});
