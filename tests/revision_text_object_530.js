'use strict';
const fs=require('fs'),vm=require('vm'),crypto=require('crypto');
const context={window:{},TextEncoder,Uint8Array,crypto:crypto.webcrypto,structuredClone,console};vm.createContext(context);
vm.runInContext(fs.readFileSync('Docdesign5/ui/revision_manager.js','utf8'),context);
const R=context.window.DocdesignRevisionManager;
(async()=>{
  const base={revision:{active:'0'},entries:[{id:'txt-1',type:'comment',title:'Nachweis',level:1,include:true,textMode:'text',text:'Ausgang',textUseGbdStyle:true}]};
  const changed=structuredClone(base);changed.revision.active='A';changed.entries[0].text='Geänderter Nachweis';changed.entries[0].textMode='latex';changed.entries[0].textTypography={fontSize:11};
  const read=async()=>{throw new Error('comment objects must not read files');};
  const before=await R.manifest(base,read,[]),after=await R.manifest(changed,read,[]),diff=R.diffManifests(before,after);
  if(before.documents.length!==1||before.documents[0].kind!=='comment')throw new Error('comment manifest missing');
  if(before.documents[0].sha256===after.documents[0].sha256)throw new Error('comment content hash unchanged');
  if(!diff.some(item=>item.documentId==='txt-1'&&item.status==='changed'))throw new Error('comment change not detected');
  console.log(JSON.stringify({ok:true,documents:before.documents.length,changes:diff.length,mode:after.documents[0].fileType}));
})().catch(error=>{console.error(error);process.exit(1);});
