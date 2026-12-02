'use strict';
const fs=require('fs');const path=require('path');const vm=require('vm');
const root=path.resolve(__dirname,'..');global.window=global;global.__DOCDESIGN_TEST__=true;
global.localStorage={getItem:()=>null,setItem:()=>{}};global.sessionStorage={getItem:()=>null,setItem:()=>{}};global.document={getElementById:()=>null};
global.DocdesignOfficeProfiles={'gbd-gfe-bozen':{}};global.DocdesignResolveOfficeProfile=()=>({});
for(const file of ['project_contacts.js','app.js'])vm.runInThisContext(fs.readFileSync(path.join(root,'Docdesign5/ui',file),'utf8'),{filename:file});
const hooks=window.Docdesign508TestHooks;
const entries=[{id:'a',type:'file'},{id:'b',type:'file'},{id:'c',type:'comment'}];
const config={project:{},projectContacts:{rows:[],columns:{}},documentNaming:{components:{}},revision:{},cover:{},headerFooter:{header:{enabled:true},footer:{enabled:false}},layoutDefaults:{},output:{},entries};
hooks.setConfig(config);hooks.ensureConfigShape();
for(const entry of entries)if(hooks.entryHeaderFooterMode(entry)!=='inherit')throw new Error('New entries must inherit global report settings');
if(hooks.entryHeaderFooterEnabled(entries[0],'header')!==true||hooks.entryHeaderFooterEnabled(entries[0],'footer')!==false)throw new Error('Inherited flags do not reflect the global report settings');
hooks.applyEntryHeaderFooterMode(entries,'individual');
for(const entry of entries){if(entry.headerFooterOverride.mode!=='individual'||entry.headerFooterOverride.headerEnabled!==true||entry.headerFooterOverride.footerEnabled!==false)throw new Error('Batch switch to individual did not initialize every selected object');}
hooks.applyEntryHeaderFooterEnabled(entries,'header',false);hooks.applyEntryHeaderFooterEnabled(entries,'footer',true);
for(const entry of entries){if(entry.headerFooterOverride.headerEnabled!==false||entry.headerFooterOverride.footerEnabled!==true)throw new Error('Batch header/footer flags were not applied to every selected object');}
const roundTrip=JSON.parse(JSON.stringify(config));hooks.setConfig(roundTrip);hooks.ensureConfigShape();
for(const entry of roundTrip.entries){if(entry.headerFooterOverride.mode!=='individual'||entry.headerFooterOverride.headerEnabled!==false||entry.headerFooterOverride.footerEnabled!==true)throw new Error('Persistent round-trip lost object override');}
hooks.applyEntryHeaderFooterMode(roundTrip.entries,'inherit');
for(const entry of roundTrip.entries)if('headerFooterOverride' in entry)throw new Error('Returning to global settings must remove the object override');
console.log(JSON.stringify({ok:true,batchObjects:entries.length,states:['inherit','both on','header only','footer only','both off'],persistentRoundTrip:true},null,2));
