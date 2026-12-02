'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.resolve(__dirname,'..');global.window=global;global.DOMMatrix=class DOMMatrix{};global.ImageData=class ImageData{};global.Path2D=class Path2D{};
global.PDFLib=require(path.join(root,'Docdesign5/ui/pdf-lib.min.js'));
global.fetch=async url=>{const bytes=fs.readFileSync(path.join(root,'Docdesign5/ui',String(url)));return{ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}};
for(const file of ['office_profiles.js','project_contacts.js','outline_numbering.js','rich_text.js','browser_compiler.js'])vm.runInThisContext(fs.readFileSync(path.join(root,'Docdesign5/ui',file),'utf8'),{filename:file});
const {PDFDocument,PDFName,PDFString,degrees}=PDFLib;
function add(page,dict,context){const obj=context.obj(dict),ref=context.register(obj),name=PDFName.of('Annots');let annots=page.node.get(name);annots=annots?context.lookup(annots):context.obj([]);if(!page.node.get(name))page.node.set(name,annots);annots.push(ref);return{obj,ref};}
async function sourceFixture(){
 const pdf=await PDFDocument.create(),font=await pdf.embedFont(PDFLib.StandardFonts.Helvetica),pages=[pdf.addPage([300,420]),pdf.addPage([500,300]),pdf.addPage([260,520])];pages[1].setRotation(degrees(90));
 pages.forEach((page,i)=>page.drawText(`Annotation fixture page ${i+1}`,{x:20,y:page.getHeight()-30,font,size:13}));const c=pdf.context;
 const text=add(pages[0],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Text'),Rect:c.obj([25,330,48,353]),Contents:PDFString.of('Sticky parent comment'),T:PDFString.of('Reviewer'),F:4},c);
 const popup=add(pages[0],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Popup'),Rect:c.obj([55,270,210,350]),Contents:PDFString.of('Popup body survives'),Parent:text.ref,Open:true},c);text.obj.set(PDFName.of('Popup'),popup.ref);
 add(pages[0],{Type:PDFName.of('Annot'),Subtype:PDFName.of('FreeText'),Rect:c.obj([25,250,220,300]),Contents:PDFString.of('Textbox comment'),DA:PDFString.of('/Helv 10 Tf 0 g'),F:4},c);
 add(pages[0],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Highlight'),Rect:c.obj([25,205,220,226]),QuadPoints:c.obj([25,226,220,226,25,205,220,205]),Contents:PDFString.of('Highlight comment'),F:4},c);
 add(pages[0],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Underline'),Rect:c.obj([25,165,220,188]),QuadPoints:c.obj([25,188,220,188,25,165,220,165]),Contents:PDFString.of('Underline comment'),F:4},c);
 add(pages[1],{Type:PDFName.of('Annot'),Subtype:PDFName.of('StrikeOut'),Rect:c.obj([30,220,230,245]),QuadPoints:c.obj([30,245,230,245,30,220,230,220]),Contents:PDFString.of('Strike comment'),F:4},c);
 add(pages[1],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Squiggly'),Rect:c.obj([30,180,230,205]),QuadPoints:c.obj([30,205,230,205,30,180,230,180]),Contents:PDFString.of('Squiggly comment'),F:4},c);
 add(pages[1],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Square'),Rect:c.obj([280,180,360,250]),Contents:PDFString.of('Square comment'),F:4},c);
 add(pages[1],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Circle'),Rect:c.obj([380,180,460,250]),Contents:PDFString.of('Circle comment'),F:4},c);
 add(pages[1],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Line'),Rect:c.obj([280,80,460,150]),L:c.obj([280,80,460,150]),LE:c.obj([PDFName.of('None'),PDFName.of('OpenArrow')]),Contents:PDFString.of('Arrow comment'),F:4},c);
 add(pages[2],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Ink'),Rect:c.obj([25,320,220,410]),InkList:c.obj([c.obj([25,330,80,390,140,340,215,400])]),Contents:PDFString.of('Ink comment'),F:4},c);
 const ap=c.flateStream('q 0.8 0 0 rg 0 0 90 35 re f Q',{BBox:c.obj([0,0,90,35]),Resources:c.obj({}),Type:PDFName.of('XObject'),Subtype:PDFName.of('Form')}),apRef=c.register(ap);
 add(pages[2],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Stamp'),Rect:c.obj([70,180,190,230]),Name:PDFName.of('Approved'),Contents:PDFString.of('Approved stamp comment'),AP:c.obj({N:apRef}),F:4},c);
 add(pages[2],{Type:PDFName.of('Annot'),Subtype:PDFName.of('Link'),Rect:c.obj([20,80,120,105]),Border:c.obj([0,0,0]),A:c.obj({S:PDFName.of('URI'),URI:PDFString.of('https://example.com')})},c);
 return pdf.save({useObjectStreams:false});
}
function config(mode){return{project:{title:'Annotations'},cover:{enabled:false,mode:'none'},layoutDefaults:{paperSize:'original',orientation:'original',itemsPerPage:1,marginMm:0,gapMm:0,newPagePerObject:true,frameEnabled:false},entries:[{id:'source',type:'file',title:'Annotated source',sourcePath:'source.pdf',fileType:'pdf',include:true,level:1,showTitle:false,toc:true,importSourceBookmarks:false,importSourceLinks:true,importExternalLinks:true,importSourceAnnotations:mode!=='none',sourceAnnotationMode:mode}],output:{filename:'annotations.pdf',tableOfContents:false,bookmarks:false,pageNumbers:false,countCoverPage:true},headerFooter:{enabled:false},revision:{revisions:[]}};}
async function compile(bytes,mode,preview){let out;const result=await BrowserCompiler.compileReport({config:config(mode),preview,api:{fileBytes:async()=>bytes,progress:()=>{},writeOutput:async data=>{out=data;return{outputPath:'memory.pdf'}}}});return{result,pdf:await PDFDocument.load(out)}}
(async()=>{
 const bytes=await sourceFixture(),preserved=await compile(bytes,'preserve',false),previewOnlyFinal=await compile(bytes,'preview',false),previewOnlyPreview=await compile(bytes,'preview',true),nonePreview=await compile(bytes,'none',true);
 const types=DocdesignPdfImportTest.extractSourceAnnotations(preserved.pdf).map(a=>a.subtype),expected=['Text','Popup','FreeText','Highlight','Underline','StrikeOut','Squiggly','Square','Circle','Line','Ink','Stamp'];
 for(const type of expected)if(!types.includes(type))throw new Error(`Missing preserved annotation subtype ${type}: ${types.join(', ')}`);
 const contents=DocdesignPdfImportTest.extractSourceAnnotations(preserved.pdf).map(a=>a.contents);for(const text of ['Sticky parent comment','Popup body survives','Textbox comment','Approved stamp comment'])if(!contents.includes(text))throw new Error(`Missing comment text ${text}`);
 if(DocdesignPdfImportTest.extractSourceAnnotations(previewOnlyFinal.pdf).length!==0)throw new Error('Preview-only annotations leaked into final PDF');
 if(DocdesignPdfImportTest.extractSourceAnnotations(previewOnlyPreview.pdf).length!==expected.length)throw new Error('Preview-only annotations were not shown in preview');
 if(DocdesignPdfImportTest.extractSourceAnnotations(nonePreview.pdf).length!==0)throw new Error('Disabled source annotations appeared in preview');
 if(DocdesignPdfImportTest.extractSourceLinks(preserved.pdf).length!==1)throw new Error('Link annotations were duplicated or lost');
 if(!preserved.result.sourceAnnotationStates.length||!preserved.result.sourceAnnotationStates.some(s=>s.missingAppearance>0))throw new Error('Missing appearance fallback was not reported');
 const outputDir=path.join(root,'test-output','pdf-source-annotations');fs.mkdirSync(outputDir,{recursive:true});fs.writeFileSync(path.join(outputDir,'source.pdf'),Buffer.from(bytes));fs.writeFileSync(path.join(outputDir,'compiled-preserved.pdf'),Buffer.from(await preserved.pdf.save({useObjectStreams:false})));
 console.log(JSON.stringify({ok:true,pages:preserved.pdf.getPageCount(),subtypes:types,comments:contents.length,previewOnlyFinal:0,previewOnlyPreview:expected.length,missingAppearance:preserved.result.sourceAnnotationStates.reduce((n,s)=>n+s.missingAppearance,0),fixture:path.join(outputDir,'source.pdf')},null,2));
})().catch(e=>{console.error(e.stack||e);process.exit(1)});
