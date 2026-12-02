'use strict';
const fs=require('fs');const path=require('path');const vm=require('vm');const cp=require('child_process');
const root=path.resolve(__dirname,'..');global.window=global;global.DOMMatrix=class{};global.ImageData=class{};global.Path2D=class{};global.PDFLib=require(path.join(root,'Docdesign5/ui/pdf-lib.min.js'));
global.fetch=async url=>{const bytes=fs.readFileSync(path.join(root,'Docdesign5/ui',String(url)));return{ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}};
for(const file of ['office_profiles.js','project_contacts.js','outline_numbering.js','rich_text.js','browser_compiler.js'])vm.runInThisContext(fs.readFileSync(path.join(root,'Docdesign5/ui',file),'utf8'),{filename:file});
const {PDFDocument,StandardFonts}=PDFLib;
(async()=>{
 const source=await PDFDocument.create(),font=await source.embedFont(StandardFonts.Helvetica);source.addPage([300,400]).drawText('CONTENT',{x:40,y:350,size:12,font});const sourceBytes=await source.save();
 const outDir=path.join(root,'test-output','cover-classification-507');fs.mkdirSync(outDir,{recursive:true});
 const base={project:{title:'Standberechnung',projectName:'Projekt',projectNumber:'TD24214',phase:'LP4',discipline:'STR',documentType:'INF',documentNumber:'002',date:'17.11.2026'},projectContacts:{rows:[],columns:{}},documentClassification:{enabled:true,components:{discipline:true,documentType:true,documentNumber:true,phase:true,revision:true}},cover:{enabled:true,mode:'automatic'},layoutDefaults:{paperSize:'A4',orientation:'portrait',itemsPerPage:1,marginMm:12,gapMm:6,newPagePerObject:true},entries:[{id:'doc',type:'file',title:'Quelle',sourcePath:'source.pdf',fileType:'pdf',include:true,showTitle:false,toc:false,level:1}],output:{filename:'classification.pdf',tableOfContents:false,bookmarks:false,pageNumbers:false,countCoverPage:true},headerFooter:{enabled:false},revision:{active:'0',revisions:[]}};
 async function compile(config,name){const pdf=path.join(outDir,name);const result=await BrowserCompiler.compileReport({config,preview:true,api:{fileBytes:async()=>sourceBytes,progress:()=>{},writeOutput:async bytes=>{fs.writeFileSync(pdf,Buffer.from(bytes));return{outputPath:pdf,outputFilename:name}}}});const text=cp.execFileSync('pdftotext',[pdf,'-'],{encoding:'utf8'});return{result,text,pdf};}
 const first=await compile(structuredClone(base),'classification-central-1.pdf');
 for(const token of ['FB','STR','DOC TYP','INF','DOC #','002','LP','LP4','REV'])if(!first.text.includes(token))throw new Error(`Cover classification missing ${token}`);
 const changed=structuredClone(base);Object.assign(changed.project,{discipline:'RST',documentType:'CAL',documentNumber:'007',phase:'LP5'});changed.revision.active='B';
 const second=await compile(changed,'classification-central-2.pdf');
 for(const token of ['RST','CAL','007','LP5','B'])if(!second.text.includes(token))throw new Error(`Changed central value not reflected on cover: ${token}`);
 for(const stale of ['STR','INF','002','LP4'])if(second.text.includes(stale))throw new Error(`Cover retained stale duplicate value: ${stale}`);
 if(first.result.pageCount!==2||second.result.pageCount!==2)throw new Error('Classification block must not add a page');
 console.log(JSON.stringify({ok:true,first:first.pdf,second:second.pdf,firstTokens:['FB STR','DOC TYP INF','DOC # 002','LP LP4','REV 0'],secondTokens:['RST','CAL','007','LP5','B']},null,2));
})().catch(error=>{console.error(error.stack||error);process.exit(1)});
