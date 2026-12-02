'use strict';
const fs=require('fs');const path=require('path');const vm=require('vm');const cp=require('child_process');const crypto=require('crypto');
const root=path.resolve(__dirname,'..');global.window=global;global.DOMMatrix=class{};global.ImageData=class{};global.Path2D=class{};global.PDFLib=require(path.join(root,'Docdesign5/ui/pdf-lib.min.js'));
global.fetch=async url=>{const bytes=fs.readFileSync(path.join(root,'Docdesign5/ui',String(url)));return{ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}};
for(const file of ['office_profiles.js','project_contacts.js','outline_numbering.js','rich_text.js','browser_compiler.js'])vm.runInThisContext(fs.readFileSync(path.join(root,'Docdesign5/ui',file),'utf8'),{filename:file});
const {PDFDocument,StandardFonts}=PDFLib;
(async()=>{
  window.DocdesignSourceNavigation=await import(path.join(root,'Docdesign5/ui/source_navigation.mjs'));
  const source=await PDFDocument.create(),font=await source.embedFont(StandardFonts.Helvetica);
  for(let page=1;page<=2;page++)source.addPage([420,500]).drawText(`SOURCE-MARKER-${page}`,{x:26,y:455,size:12,font});
  const sourceBytes=await source.save();
  const outDir=path.join(root,'test-output','object-header-footer-508');fs.mkdirSync(outDir,{recursive:true});
  const base={project:{title:'Header footer acceptance',projectName:'Project',date:'17.11.2026'},projectContacts:{rows:[],columns:{}},cover:{enabled:false,mode:'none'},layoutDefaults:{paperSize:'A4',orientation:'portrait',itemsPerPage:1,marginMm:12,gapMm:6,newPagePerObject:true},entries:[{id:'doc',type:'file',title:'Source',sourcePath:'source.pdf',fileType:'pdf',include:true,showTitle:false,toc:false,level:1,layout:{scaleMode:'original',originalOverflow:'expand'}}],output:{filename:'result.pdf',tableOfContents:false,bookmarks:false,pageNumbers:true,countCoverPage:true,maxTocDepth:5},headerFooter:{enabled:true,position:'footer',showDocumentName:true,showProject:true,showDate:true,header:{enabled:true,left:'HEADER-GLOBAL',center:'',right:'',fontSize:8,color:'#000000',marginMm:4,lineEnabled:false},footer:{enabled:true,left:'FOOTER-GLOBAL',center:'',right:'Seite {Seite} von {SeitenGesamt}',fontSize:8,color:'#000000',marginMm:4,lineEnabled:false}},revision:{active:'0',revisions:[]}};
  const outputs=[];
  async function compile(name,override,preview=true){
    const config=structuredClone(base);if(override===null)delete config.entries[0].headerFooterOverride;else config.entries[0].headerFooterOverride=override;
    const outputPath=path.join(outDir,name);
    const result=await BrowserCompiler.compileReport({config,preview,api:{fileBytes:async()=>sourceBytes,progress:()=>{},writeOutput:async bytes=>{fs.writeFileSync(outputPath,Buffer.from(bytes));return{outputPath,outputFilename:name}}}});
    const text=cp.execFileSync('pdftotext',[outputPath,'-'],{encoding:'utf8'});
    const info=cp.execFileSync('pdfinfo',[outputPath],{encoding:'utf8'});
    const count=token=>(text.match(new RegExp(token,'g'))||[]).length;
    const item={name,result,text,info,header:count('HEADER-GLOBAL'),footer:count('FOOTER-GLOBAL'),source:count('SOURCE-MARKER')};outputs.push(item);return item;
  }
  const inherited=await compile('01-inherit.pdf',null);
  const both=await compile('02-both.pdf',{mode:'individual',headerEnabled:true,footerEnabled:true});
  const header=await compile('03-header-only.pdf',{mode:'individual',headerEnabled:true,footerEnabled:false});
  const footer=await compile('04-footer-only.pdf',{mode:'individual',headerEnabled:false,footerEnabled:true});
  const neither=await compile('05-neither-preview.pdf',{mode:'individual',headerEnabled:false,footerEnabled:false},true);
  const neitherFinal=await compile('06-neither-final.pdf',{mode:'individual',headerEnabled:false,footerEnabled:false},false);
  const expect=(value,expected,label)=>{if(value!==expected)throw new Error(`${label}: expected ${expected}, got ${value}`)};
  for(const item of outputs){expect(item.result.pageCount,2,`${item.name} page count`);expect(item.source,2,`${item.name} source pages`);for(const region of item.result.pageMap){if(Math.abs(region.width-1)>.0001||Math.abs(region.height-1)>.0001)throw new Error(`${item.name}: original source was scaled or space was deducted`);}}
  expect(inherited.header,2,'inherit header');expect(inherited.footer,2,'inherit footer');
  expect(both.header,2,'both header');expect(both.footer,2,'both footer');
  expect(header.header,2,'header-only header');expect(header.footer,0,'header-only footer');
  expect(footer.header,0,'footer-only header');expect(footer.footer,2,'footer-only footer');
  expect(neither.header,0,'neither header');expect(neither.footer,0,'neither footer');
  expect(neitherFinal.header,0,'final neither header');expect(neitherFinal.footer,0,'final neither footer');
  if(neither.text!==neitherFinal.text)throw new Error('Preview and final PDF text differ for the same object override');
  if(neither.result.pageMap.map(({x,y,width,height})=>({x,y,width,height})).some((region,index)=>JSON.stringify(region)!==JSON.stringify(neitherFinal.result.pageMap.map(({x,y,width,height})=>({x,y,width,height}))[index])))throw new Error('Preview and final PDF placement differ');
  const rendered=[];for(const item of [neither,neitherFinal]){const prefix=path.join(outDir,path.basename(item.name,'.pdf'));cp.execFileSync('pdftoppm',['-f','1','-singlefile','-png','-r','96',item.name,prefix],{cwd:outDir,stdio:'ignore'});rendered.push(crypto.createHash('sha256').update(fs.readFileSync(prefix+'.png')).digest('hex'));}
  if(rendered[0]!==rendered[1])throw new Error('Preview and final PDF render differ');
  console.log(JSON.stringify({ok:true,cases:outputs.map(item=>({name:item.name,header:item.header,footer:item.footer,pages:item.result.pageCount,source:item.source})),previewFinalRenderSha256:rendered[0]},null,2));
})().catch(error=>{console.error(error.stack||error);process.exit(1)});
