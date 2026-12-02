'use strict';
const fs=require('fs');
const path=require('path');
const vm=require('vm');
const cp=require('child_process');
const root=path.resolve(__dirname,'..');
global.window=global;
global.DOMMatrix=class DOMMatrix{};global.ImageData=class ImageData{};global.Path2D=class Path2D{};
global.PDFLib=require(path.join(root,'Docdesign5/ui/pdf-lib.min.js'));
global.fetch=async url=>{const bytes=fs.readFileSync(path.join(root,'Docdesign5/ui',String(url)));return{ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}};
for(const file of ['office_profiles.js','project_contacts.js','outline_numbering.js','rich_text.js','browser_compiler.js'])vm.runInThisContext(fs.readFileSync(path.join(root,'Docdesign5/ui',file),'utf8'),{filename:file});
(async()=>{
  window.DocdesignSourceNavigation=await import(path.join(root,'Docdesign5/ui/source_navigation.mjs'));
  const source=await PDFLib.PDFDocument.create();source.addPage([595.28,841.89]);const sourceBytes=await source.save({useObjectStreams:false});
  const customLogo=fs.readFileSync(path.join(root,'Docdesign5/ui/assets/gbd-construction-bg.png'));
  const outDir=path.join(root,'test-output','cover-visibility-logo-532');fs.mkdirSync(outDir,{recursive:true});
  const allHidden={logo:false,projectFields:false,divider:false,contacts:false,footerLine:false,footerClaim:false,footerWeb:false};
  const base={
    project:{title:'HIDDEN TITLE',projectName:'HIDDEN PROJECT',projectNumber:'HIDDEN-NUMBER',date:'18.11.2026'},
    projectFieldSettings:{enabled:{title:true,projectName:true,projectNumber:true,date:true},order:['title','projectName','projectNumber','date']},
    projectContacts:{columns:{company:true},rows:[{id:'owner',role:'HIDDEN CONTACT',projectKey:'owner',enabled:true,fields:{company:true},company:'HIDDEN COMPANY'}]},
    documentClassification:{enabled:false,components:{}},
    officeProfile:{profileId:'gbd-gfe-bozen',coverBlockEnabled:false,fields:{}},
    cover:{enabled:true,mode:'automatic',logoPath:'.Docdesign/cover/Deckblatt_Logo.png',objects:allHidden,watermark:false},
    layoutDefaults:{paperSize:'A4',orientation:'portrait',itemsPerPage:1,arrangement:'vertical',marginMm:12,gapMm:6,newPagePerObject:true,frameEnabled:false},
    entries:[{id:'content',type:'file',title:'Inhalt',sourcePath:'source.pdf',fileType:'pdf',include:true,showTitle:false,toc:false,level:1}],
    output:{filename:'test.pdf',tableOfContents:false,revisionOverview:false,bookmarks:false,pageNumbers:false,countCoverPage:true},
    headerFooter:{enabled:false},revision:{active:'0',revisions:[]}
  };
  let logoReads=0;
  async function compile(config,name,preview=true,imageReader=async requested=>{if(requested!==config.cover.logoPath)throw new Error('unexpected logo path');logoReads++;return customLogo;}){
    const target=path.join(outDir,name);
    const result=await BrowserCompiler.compileReport({config,preview,api:{fileBytes:async()=>sourceBytes,imagePngBytes:imageReader,progress:()=>{},writeOutput:async bytes=>{fs.writeFileSync(target,Buffer.from(bytes));return{outputPath:target}}}});
    return{target,result,text:cp.execFileSync('pdftotext',[target,'-'],{encoding:'utf8'})};
  }
  const hidden=await compile(structuredClone(base),'all-hidden-preview.pdf');
  for(const token of ['HIDDEN TITLE','HIDDEN PROJECT','HIDDEN-NUMBER','HIDDEN CONTACT','HIDDEN COMPANY','constructive thinking','www.gbd.group'])if(hidden.text.includes(token))throw new Error(`hidden cover object leaked: ${token}`);
  if(logoReads!==0)throw new Error('disabled logo was read');
  const visible=structuredClone(base);visible.cover.objects={...allHidden,logo:true,projectFields:true,divider:true,contacts:true,footerLine:true,footerClaim:true,footerWeb:true};
  const preview=await compile(visible,'visible-preview.pdf',true);
  const final=await compile(visible,'visible-final.pdf',false);
  for(const token of ['HIDDEN TITLE','HIDDEN PROJECT','HIDDEN-NUMBER','HIDDEN CONTACT','HIDDEN COMPANY','constructive thinking','www.gbd.group'])if(!preview.text.includes(token)||!final.text.includes(token))throw new Error(`visible cover object missing in preview/final: ${token}`);
  if(logoReads!==2)throw new Error(`custom project logo should be read once per compile, got ${logoReads}`);
  const fallback=structuredClone(base);fallback.cover.objects.logo=true;
  await compile(fallback,'missing-logo-fallback.pdf',true,async()=>{throw new Error('simulated moved original and missing project asset')});
  const html=fs.readFileSync(path.join(root,'Docdesign5/ui/index.html'),'utf8');
  const app=fs.readFileSync(path.join(root,'Docdesign5/ui/app.js'),'utf8');
  const bridge=fs.readFileSync(path.join(root,'Docdesign5/ui/bridge.js'),'utf8');
  const host=fs.readFileSync(path.join(root,'Docdesign5/Services/NativeHostService.cs'),'utf8');
  for(const id of ['coverObjectLogo','coverObjectProjectFields','coverObjectDivider','coverObjectContacts','coverObjectFooterLine','coverObjectFooterClaim','coverObjectFooterWeb','coverLogoName','selectCoverLogoBtn','resetCoverLogoBtn'])if(!html.includes(`id="${id}"`))throw new Error(`missing cover UI control ${id}`);
  if(!bridge.includes("selectCoverLogo:()=>call('importImageFile')"))throw new Error('bridge logo picker must reuse the protected project-image import host path');
  if(!host.includes('private JsonObject ImportImageFile()')||!host.includes('project.ResolveProjectPath(".Docdesign/assets", false)'))throw new Error('project-local logo asset copy missing');
  if(!app.includes("config.cover = { ...config.cover, mode: 'custom'"))throw new Error('custom-cover selection would discard cover object/logo settings');
  if(hidden.result.pageCount!==2||preview.result.pageCount!==2||final.result.pageCount!==2)throw new Error('cover feature changed report page count');
  console.log(JSON.stringify({ok:true,version:'5.3.2',previewFinalSameControls:true,projectLocalLogo:true,defaultLogoFallback:true,pageCounts:[hidden.result.pageCount,preview.result.pageCount,final.result.pageCount],outputs:[hidden.target,preview.target,final.target]},null,2));
})().catch(error=>{console.error(error.stack||error);process.exit(1)});
