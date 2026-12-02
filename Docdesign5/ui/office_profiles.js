'use strict';
(() => {
  const profiles = {
    'gbd-gfe-bozen': {
      label:'gbd GFE GmbH \u2013 Bozen', name:'gbd GFE GmbH', descriptor:'Ingenieurb\u00fcro',
      address:'Enrico-Fermi-Stra\u00dfe 18\n39100 Bozen\nItalien', phone:'+39 0471 163 17 61',
      email:'office.gfe@gbd.group', web:'www.gbd.group', companyRegister:'', vatId:'', activity:''
    },
    'gbd-holding-dornbirn': {
      label:'gbd Holding ZT GmbH \u2013 Dornbirn', name:'gbd Holding ZT GmbH', descriptor:'Ziviltechnikerb\u00fcro f\u00fcr Bauingenieurwesen',
      address:'Steinebach 13\n6850 Dornbirn\n\u00d6sterreich', phone:'', email:'office.holding@gbd.group', web:'www.gbd.group',
      companyRegister:'FN 249312 k', vatId:'ATU57968738', activity:'Ziviltechnikerb\u00fcro f\u00fcr Bauingenieurwesen'
    }
  };
  for (const profile of Object.values(profiles)) Object.freeze(profile);
  window.DocdesignOfficeProfiles = Object.freeze(profiles);
  window.DocdesignResolveOfficeProfile = source => {
    const office=source?.officeProfile || {}; const base=profiles[office.profileId] || profiles['gbd-gfe-bozen'];
    return { ...base, ...(office.useOverrides ? (office.overrides || {}) : {}) };
  };
})();
