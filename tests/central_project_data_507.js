'use strict';
const fs=require('fs');const path=require('path');const vm=require('vm');
const root=path.resolve(__dirname,'..');
global.window=global;global.__DOCDESIGN_TEST__=true;
global.localStorage={getItem:()=>null,setItem:()=>{}};global.sessionStorage={getItem:()=>null,setItem:()=>{}};
global.document={getElementById:()=>null};
global.DocdesignOfficeProfiles={'gbd-gfe-bozen':{}};global.DocdesignResolveOfficeProfile=()=>({});
for(const file of ['project_contacts.js','app.js'])vm.runInThisContext(fs.readFileSync(path.join(root,'Docdesign5/ui',file),'utf8'),{filename:file});
const hooks=window.Docdesign507TestHooks;
const rows=[
  {id:'owner',role:'Bauherr',projectKey:'owner',company:'Matrix Bauherr',fields:{}},
  {id:'client',role:'Auftraggeber',projectKey:'client',company:'',fields:{}},
  {id:'architect',role:'Architekt',projectKey:'architect',company:'',fields:{}},
  {id:'structuralEngineer',role:'Statiker / Tragwerksplaner',projectKey:'structuralEngineer',company:'',fields:{}},
  {id:'reviewer',role:'Prüfingenieur / Prüfer',projectKey:'reviewer',company:'',fields:{}}
];
const config={
  project:{title:'Zentraler Titel',projectNumber:'TD24214',phase:'LP4',owner:'Felder Bauherr',reportDocumentNumber:'001'},
  documentNaming:{enabled:true,order:['projectNumber','phase','discipline','documentType','documentNumber','revision','description'],components:{
    projectNumber:{enabled:true,value:'ALT-PROJEKT',useProjectValue:true},phase:{enabled:true,value:'LP4'},discipline:{enabled:true,value:'STR'},documentType:{enabled:true,value:'INF'},documentNumber:{enabled:true,value:'002',useProjectValue:true},revision:{enabled:true,value:'0'},description:{enabled:true,value:'Alter Titel',useCentralValue:true}
  }},
  projectContacts:{rows,columns:{}},revision:{active:'0'},entries:[],output:{filename:'x.pdf'},cover:{mode:'automatic'},headerFooter:{},layoutDefaults:{}
};
hooks.setConfig(config);hooks.ensureConfigShape();
const normalized=hooks.getConfig();
for(const forbidden of ['owner','client','architect','structuralEngineer','reviewer','reportDocumentNumber'])if(Object.hasOwn(normalized.project,forbidden))throw new Error(`Duplicate legacy project value retained: ${forbidden}`);
const conflicts=normalized.uiState.centralDataMigrationConflicts;
for(const key of ['projectNumber','documentNumber','description'])if(!conflicts.some(item=>item.type==='document'&&item.key===key))throw new Error(`Missing migration conflict for ${key}`);
if(!conflicts.some(item=>item.type==='contact'&&item.key==='owner'))throw new Error('Missing one-time role contact conflict');
for(const conflict of conflicts){
  const choice=conflict.type==='contact'?'2':conflict.key==='documentNumber'?'2':conflict.key==='projectNumber'?'3':'1';
  hooks.applyCentralDataMigrationChoice(conflict,choice);
}
if(normalized.project.documentNumber!=='002')throw new Error('Document-number migration did not select naming-mask value centrally');
if(hooks.contactRoleCompany('owner')!=='Matrix Bauherr')throw new Error('Contact migration did not keep the selected central role record');
if(normalized.documentNaming.components.projectNumber.useCentralValue!==false||normalized.documentNaming.components.projectNumber.value!=='ALT-PROJEKT')throw new Error('Explicit divergent value was not preserved as an override');
normalized.documentNaming.components.projectNumber.useCentralValue=true;normalized.documentNaming.components.projectNumber.value='';
hooks.writeBindingValue('project','projectNumber','TD99999');
hooks.writeCentralDocumentValue('phase','LP5');
hooks.writeCentralDocumentValue('discipline','RST');
hooks.writeCentralDocumentValue('documentType','CAL');
hooks.writeCentralDocumentValue('documentNumber','007');
hooks.writeCentralDocumentValue('revision','B');
hooks.writeCentralDocumentValue('description','Standberechnung LP5');
const name=hooks.buildDocumentName();
if(name!=='TD99999_LP5_RST_CAL_007_B_Standberechnung LP5')throw new Error(`Central naming did not update immediately: ${name}`);
hooks.writeContactRoleCompany('architect','Architektur Zentral');
if(hooks.readBindingValue('contact','architect')!=='Architektur Zentral'||window.DocdesignResolveProjectContacts(normalized).find(row=>row.id==='architect').company!=='Architektur Zentral')throw new Error('Role masks do not reference the same central record');
for(const key of ['projectNumber','phase','discipline','documentType','documentNumber','revision','description']){
  const component=normalized.documentNaming.components[key];if(component.useCentralValue!==false&&component.value)throw new Error(`Central component ${key} still stores a duplicate value`);
}
console.log(JSON.stringify({ok:true,centralName:name,migrationConflicts:conflicts.length,owner:hooks.contactRoleCompany('owner'),architect:hooks.contactRoleCompany('architect')},null,2));
