'use strict';
(() => {
  const fields=['company','contact','address','email','phone','website','note'];
  const defaults=[
    {id:'owner',role:'Bauherr',projectKey:'owner'},
    {id:'client',role:'Auftraggeber',projectKey:'client'},
    {id:'architect',role:'Architekt',projectKey:'architect'},
    {id:'structuralEngineer',role:'Statiker / Tragwerksplaner',projectKey:'structuralEngineer'},
    {id:'reviewer',role:'Prüfingenieur / Prüfer',projectKey:'reviewer'}
  ];
  const newRow=base=>({enabled:true,fields:Object.fromEntries(fields.map(key=>[key,true])),company:'',contact:'',address:'',email:'',phone:'',website:'',note:'',...base});
  window.DocdesignContactFields=Object.freeze(fields);
  window.DocdesignContactDefaults=Object.freeze(defaults.map(row=>Object.freeze({...row})));
  window.DocdesignCreateContactRow=newRow;
  // Since 5.0.7 every role row is the single source of truth.  Older releases
  // resolved the company/name indirectly from config.project, which created a
  // second, independently persisted value.  Keeping projectKey as a stable role
  // identifier is harmless; no contact value is read from config.project.
  window.DocdesignResolveProjectContacts=config=>(config.projectContacts?.rows||[]).map(row=>({...row}));
  window.DocdesignProjectContact=(config,id)=>(config.projectContacts?.rows||[]).find(row=>row.id===id||row.projectKey===id)||null;
})();
