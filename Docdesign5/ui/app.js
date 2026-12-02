'use strict';

const $ = id => document.getElementById(id);
let config;
let projectRoot;
let selectedId = null;
let selectedIds = new Set();
let lastSelectedId = null;
let entryClickTimer = 0;
let saveTimer = null;
let activeDropTarget = null;
let suppressEntryClickUntil = 0;
let pointerSortState = null;
let pointerSortEventsBound = false;
let pointerAutoScrollFrame = 0;
let busy = false;
let previewOutputUrl = '';
let previewNavigation = [];
let previewCurrentPage = 1;
let previewPageCount = 0;
let previewPageMap = [];
let previewObjectMap = [];
let previewObjectPageSpans = [];
let previewFinalPageModel = null;
let previewContentsOpen = sessionStorage.getItem('docdesign.previewContentsOpen') === 'true';
let previewSourceBookmarksVisible = localStorage.getItem('docdesign.previewSourceBookmarksVisible.v1') !== 'false';
let clipboardNameResolver = null;
let annotationTool = 'select';
let lastPreviewPayload = null;
let annotationPreviewMode = false;
let previewReleasePromise = Promise.resolve();
let projectInfoOpen = localStorage.getItem('docdesign.projectInfoOpen') === 'true';
let reportSettingsOpen = localStorage.getItem('docdesign.reportSettingsOpen') === 'true';
const UI_ZOOM_LEVELS = [90, 100, 110, 125, 150];
let uiZoomPercent = 100;
const storedPreviewMode=localStorage.getItem('docdesign.previewViewMode.v1');
let previewViewMode=['continuous-single','continuous-double','paged-double','paged-single'].includes(storedPreviewMode)?storedPreviewMode:storedPreviewMode==='single'?'paged-single':'continuous-single';
let viewModeBeforeAnnotations = previewViewMode;
let queuedPreviewRefresh = false;
let previewCoverSolo=localStorage.getItem('docdesign.previewCoverSolo.v1')!=='false';
let pdfZoomMode=localStorage.getItem('docdesign.pdfZoomMode.v1')||'page';
let pdfZoomPercent=Math.max(25,Math.min(300,Number(localStorage.getItem('docdesign.pdfZoomPercent.v1')||100)));
let recentProjectsState={projects:[],projectLibraryRoot:''};
let contextSourceId=null;
let selectionSubpathLabel='';
let pendingChangeReview=null;
let revisionViewMode='current';
let editableWorkspaceBeforeHistory=null;
let latexPreviewUrl='';
let latexCapabilities=null;
let formatBrushState={sourceId:null,groups:new Set(),payload:null,active:false,lastUndo:null,lastSummary:null};
const OFFICE_PROFILES = window.DocdesignOfficeProfiles;
const OFFICE_KEYS = ['name','descriptor','address','phone','email','web','companyRegister','vatId','activity'];

function officeProfileData(source = config) { return window.DocdesignResolveOfficeProfile(source); }

function defaultHeaderFooterSettings() {
  const common={fontSize:7.5,color:'#68696C',marginMm:6,lineEnabled:true,lineColor:'#B10508',lineThickness:.75,leftAlign:'left',centerAlign:'center',rightAlign:'right'};
  return {
    header:{...common,enabled:false,left:'',center:'',right:''},
    footer:{...common,enabled:true,left:'{Dokumentname}',center:'{Projektname}',right:'{Datum} · Seite {Seite} von {SeitenGesamt}'}
  };
}

function defaultPageNumberingSettings() {
  return { mode:'continuous', startValue:1, prefix:'', suffix:'', separator:'-', format:'' };
}

function normalizePageNumberingSettings(value = {}, fallback = defaultPageNumberingSettings()) {
  const source={...fallback,...(value||{})};
  return {
    mode:source.mode==='chapter'?'chapter':'continuous',
    startValue:Math.max(1,Math.min(999999,Math.trunc(Number(source.startValue)||1))),
    prefix:String(source.prefix??''),suffix:String(source.suffix??''),
    separator:String(source.separator??'-').slice(0,12),format:String(source.format??'')
  };
}

function formatVisiblePageLabel(settings, pageNumber, chapterNumber = '') {
  const normalized=normalizePageNumberingSettings(settings);
  const values={Präfix:normalized.prefix,Prefix:normalized.prefix,Suffix:normalized.suffix,Kapitel:String(chapterNumber||''),Chapter:String(chapterNumber||''),Seite:String(pageNumber),Page:String(pageNumber),Trennzeichen:normalized.separator,Separator:normalized.separator};
  const standard=normalized.mode==='chapter'
    ? `${normalized.prefix}${values.Kapitel}${normalized.separator}${values.Seite}${normalized.suffix}`
    : `${normalized.prefix}${values.Seite}${normalized.suffix}`;
  return (normalized.format?normalized.format.replace(/\{([^{}]+)\}/g,(match,key)=>Object.prototype.hasOwnProperty.call(values,key)?values[key]:match):standard).trim();
}

function pageNumberingParents(entries = config?.entries || []) {
  const parents=new Map(),stack=[];
  for(const entry of entries){const level=Math.max(1,Number(entry.level)||1);while(stack.length&&stack.at(-1).level>=level)stack.pop();parents.set(entry.id,stack.at(-1)?.entry||null);stack.push({entry,level});}
  return parents;
}

function effectivePageNumberingForEntry(entry) {
  const globalSettings=normalizePageNumberingSettings(config?.pageNumbering);
  if(!entry)return{settings:globalSettings,source:'global',owner:null};
  const own=entry.pageNumbering||{},scope=['inherit','global','individual'].includes(own.scope)?own.scope:'inherit';
  if(scope==='individual')return{settings:normalizePageNumberingSettings(own,globalSettings),source:'individual',owner:entry};
  if(scope==='global')return{settings:globalSettings,source:'global',owner:null};
  const parents=pageNumberingParents();let parent=parents.get(entry.id);
  while(parent){const candidate=parent.pageNumbering||{};if(candidate.scope==='global')return{settings:globalSettings,source:'global',owner:null};if(candidate.scope==='individual'&&candidate.inheritToChildren!==false)return{settings:normalizePageNumberingSettings(candidate,globalSettings),source:'chapter',owner:parent};parent=parents.get(parent.id);}
  return{settings:globalSettings,source:'global',owner:null};
}

function outlineNumberForEntry(entry) {
  if(!entry)return '1';
  const assigned=window.DocdesignAssignOutlineNumbers?.(entriesForEffectiveReport(),config.output?.maxTocDepth||10);
  return assigned?.byEntry?.get(entry.id)?.number||String(entry.outlineNumber||'').trim()||'1';
}

function pageNumberingPreviewForEntry(entry) {
  const span=previewObjectPageSpans.find(item=>item.objectId===entry?.id),physical=span?.firstPage;
  const compiled=physical&&previewFinalPageModel?.pages?.[physical-1]?.visibleLabel;
  if(compiled)return{label:compiled,compiled:true,physical};
  const effective=effectivePageNumberingForEntry(entry),parents=pageNumberingParents();let root=entry,parent=parents.get(entry?.id);while(parent){root=parent;parent=parents.get(parent.id);}const chapterOwner=effective.owner?.type==='heading'?effective.owner:root;
  return{label:formatVisiblePageLabel(effective.settings,effective.settings.startValue,outlineNumberForEntry(chapterOwner)),compiled:false,physical:null};
}

const projectBindings = {
  projectTitle: ['project', 'title'],
  modalReportTitle: ['project', 'title'],
  projectNumber: ['project', 'projectNumber'],
  modalProjectNumber: ['project', 'projectNumber'],
  projectAuthor: ['project', 'author'],
  modalAuthor: ['project', 'author'],
  projectDate: ['project', 'date'],
  modalDate: ['project', 'date'],
  modalProjectName: ['project', 'projectName'],
  modalConstructionObject: ['project', 'constructionObject'],
  modalOwner: ['contact', 'owner'],
  modalClient: ['contact', 'client'],
  modalArchitect: ['contact', 'architect'],
  modalStructuralEngineer: ['contact', 'structuralEngineer'],
  modalReviewer: ['contact', 'reviewer'],
  modalLocation: ['project', 'location'],
  modalDocumentNumber: ['project', 'documentNumber'],
  centralDocumentNumberMirror: ['project', 'documentNumber'],
  modalPhase: ['project', 'phase'],
  centralPhaseMirror: ['project', 'phase'],
  modalDiscipline: ['project', 'discipline'],
  modalDocumentType: ['project', 'documentType'],
  modalAdditionalInfo: ['project', 'additionalInfo'],
  outputFilename: ['output', 'filename'],
  outputTocDepth: ['output', 'maxTocDepth'],
  outputToc: ['output', 'tableOfContents'],
  outputRevisionOverview: ['output', 'revisionOverview'],
  outputBookmarks: ['output', 'bookmarks'],
  outputPageNumbers: ['output', 'pageNumbers'],
  outputCountCoverPage: ['output', 'countCoverPage'],
  outputShowCoverPageNumber: ['output', 'showPageNumberOnCover']
};

const projectFieldKeys = ['title','projectName','projectNumber','constructionObject','owner','client','architect','structuralEngineer','author','reviewer','location','documentNumber','phase','date','additionalInfo'];
const CENTRAL_DOCUMENT_COMPONENTS = Object.freeze({
  projectNumber:{projectKey:'projectNumber',label:'Projektnummer'},
  phase:{projectKey:'phase',label:'Projektphase / Leistungsphase'},
  discipline:{projectKey:'discipline',label:'Fachbereich'},
  documentType:{projectKey:'documentType',label:'Dokumenttyp'},
  documentNumber:{projectKey:'documentNumber',label:'Dokumentnummer / Berichtsdokumentennummer'},
  revision:{revisionKey:'active',label:'Revision'},
  description:{projectKey:'title',label:'Beschreibung / Berichtstitel'}
});
const CONTACT_ROLE_KEYS = new Set(['owner','client','architect','structuralEngineer','reviewer']);
const PROJECT_PHASE_OPTIONS = Array.from({ length: 8 }, (_, index) => `LP${index + 1}`);
const STANDARD_REVISION_CODES = [
  '0',
  ...Array.from({ length: 26 }, (_, index) => String.fromCharCode(65 + index)),
  ...Array.from({ length: 26 * 26 }, (_, index) => String.fromCharCode(65 + Math.floor(index / 26)) + String.fromCharCode(65 + (index % 26)))
];

function normalizeRevisionCode(value) { return String(value ?? '').trim().toUpperCase(); }
function isValidRevisionCode(value) { const code = normalizeRevisionCode(value); return code === '0' || /^[A-Z]{1,2}$/.test(code); }
function nextStandardRevisionCode(value) {
  const code = normalizeRevisionCode(value);
  const index = STANDARD_REVISION_CODES.indexOf(code);
  if (index < 0) throw new Error('Ungültige Revision. Zulässig sind 0, A-Z oder AA-ZZ.');
  if (index >= STANDARD_REVISION_CODES.length - 1) throw new Error('Auf Revision ZZ folgt keine weitere Standardrevision.');
  return STANDARD_REVISION_CODES[index + 1];
}

function centralDocumentValue(key) {
  const definition=CENTRAL_DOCUMENT_COMPONENTS[key];
  if(!definition)return '';
  return definition.revisionKey ? String(config.revision?.[definition.revisionKey]??'') : String(config.project?.[definition.projectKey]??'');
}

function writeCentralDocumentValue(key,value) {
  const definition=CENTRAL_DOCUMENT_COMPONENTS[key];
  if(!definition)return;
  const text=String(value??'').trim();
  if(definition.revisionKey){
    const normalized=normalizeRevisionCode(text);
    if(!isValidRevisionCode(normalized))throw new Error('Ungültige Revision. Zulässig sind 0, A-Z oder AA-ZZ.');
    config.revision[definition.revisionKey]=normalized;
  }else config.project[definition.projectKey]=text;
}

function contactRoleRow(key) { return window.DocdesignProjectContact?.(config,key)||(config.projectContacts?.rows||[]).find(row=>row.id===key||row.projectKey===key)||null; }
function contactRoleCompany(key) { return String(contactRoleRow(key)?.company||''); }
function writeContactRoleCompany(key,value) { const row=contactRoleRow(key);if(row)row.company=String(value??''); }

function readBindingValue(group,key) {
  if(group==='contact')return contactRoleCompany(key);
  return config[group]?.[key];
}

function writeBindingValue(group,key,value) {
  if(group==='contact')writeContactRoleCompany(key,value);
  else config[group][key]=value;
}

function syncBoundControls(group,key,value=readBindingValue(group,key),exceptId='') {
  for(const [id,[boundGroup,boundKey]] of Object.entries(projectBindings)){
    if(id===exceptId||boundGroup!==group||boundKey!==key)continue;
    const element=$(id);if(element)element.value=value??'';
  }
}

function setActiveRevisionCode(value) {
  const code = normalizeRevisionCode(value);
  if (!isValidRevisionCode(code)) throw new Error('Ungültige Revision. Zulässig sind nur 0 oder Großbuchstaben A-Z mit maximal zwei Stellen (A-Z bzw. AA-ZZ).');
  config.revision.active = code;
  if(config.documentNaming.components.revision.useCentralValue!==false)config.documentNaming.components.revision.value='';
  return code;
}

const layoutBindings = {
  defaultLayoutMode: ['layoutMode', 'text'],
  defaultPaperSize: ['paperSize', 'text'],
  defaultCustomWidth: ['customWidthMm', 'number'],
  defaultCustomHeight: ['customHeightMm', 'number'],
  defaultOrientation: ['orientation', 'text'],
  defaultItemsPerPage: ['itemsPerPage', 'number'],
  defaultArrangement: ['arrangement', 'text'],
  defaultMargin: ['marginMm', 'number'],
  defaultGap: ['gapMm', 'number'],
  defaultHorizontalGap: ['horizontalGapMm', 'number'],
  defaultVerticalGap: ['verticalGapMm', 'number'],
  defaultObjectMarginTop: ['objectMarginTopMm', 'number'],
  defaultObjectMarginBottom: ['objectMarginBottomMm', 'number'],
  defaultObjectMarginLeft: ['objectMarginLeftMm', 'number'],
  defaultObjectMarginRight: ['objectMarginRightMm', 'number'],
  defaultNewPage: ['newPagePerObject', 'checkbox'],
  defaultFrameEnabled: ['frameEnabled', 'checkbox'],
  defaultFrameThickness: ['frameThicknessMm', 'number'],
  defaultFrameColor: ['frameColor', 'text']
};

const headerBindings = {
  headerFooterEnabled: ['enabled', 'checkbox'],
  headerFooterPosition: ['position', 'text'],
  headerShowDocument: ['showDocumentName', 'checkbox'],
  headerShowProject: ['showProject', 'checkbox'],
  headerShowDate: ['showDate', 'checkbox']
};

function ensureConfigShape() {
  const centralMigrationWasPending=config.uiState?.centralDataMigrationResolved!==true;
  const legacyOutput=config.output||{};
  config.output = { filename:'Statischer_Bericht.pdf', tableOfContents:true, revisionOverview:true, bookmarks:true, pageNumbers:true, countCoverPage:true, showPageNumberOnCover:legacyOutput.showPageNumberOnCover??(legacyOutput.numberCoverPage===true), openAfterBuild:true, ...legacyOutput };
  config.output.numberCoverPage=config.output.showPageNumberOnCover;
  config.pageNumbering=normalizePageNumberingSettings(config.pageNumbering||{});
  const legacyProject={...(config.project||{})};
  config.project = {
    title: 'Statische Berechnung', projectName: '', projectNumber: '', constructionObject: '', author: '', location: '', documentNumber: '', phase: '', discipline: '', documentType: '', date: '', additionalInfo: '',
    ...(config.project || {})
  };
  config.uiState = { collapsedHeadings: [], centralDataMigrationResolved:false, ...(config.uiState || {}) };
  if (!Array.isArray(config.uiState.collapsedHeadings)) config.uiState.collapsedHeadings = [];
  config.projectFieldSettings ||= {};
  config.projectFieldSettings.order = [...new Set([...(config.projectFieldSettings.order || []), ...projectFieldKeys])].filter(key => projectFieldKeys.includes(key));
  config.projectFieldSettings.enabled = { ...Object.fromEntries(projectFieldKeys.map(key => [key, !CONTACT_ROLE_KEYS.has(key)])), ...(config.projectFieldSettings.enabled || {}) };
  config.revision = { active: '0', frozen: false, description: 'Erstausgabe', revisions: [], events: [], logicalCounter: 0, pageLabelsByDocument:{}, reservedPageLabels:[], pendingChanges:[], ...(config.revision || {}) };
  config.revision.active = normalizeRevisionCode(config.revision.active || '0');
  config.revision.pageLabelsByDocument ||= {};
  if(!Array.isArray(config.revision.reservedPageLabels))config.revision.reservedPageLabels=[];
  if(!Array.isArray(config.revision.pendingChanges))config.revision.pendingChanges=[];
  config.revision.colorMap={...(config.revision.colorMap||{})};
  if(config.revision.workspace&&typeof config.revision.workspace==='object'){
    config.revision.workspace.baseRevision=normalizeRevisionCode(config.revision.workspace.baseRevision||'0');
    config.revision.workspace.targetRevision=normalizeRevisionCode(config.revision.workspace.targetRevision||config.revision.active);
    config.revision.workspace.changesReviewed=config.revision.workspace.changesReviewed===true;
  }
  reconcileFrozenRevisionCatalog(config);
  config.documentNaming ||= {
    enabled: true, applyToReport: true, applyToRevision: true, applyToSources: false,
    order: ['projectNumber','phase','discipline','documentType','documentNumber','revision','description'],
    components: {
      projectNumber:{enabled:true,value:'',options:[],useCentralValue:true}, phase:{enabled:true,value:'',options:PROJECT_PHASE_OPTIONS,useCentralValue:true}, discipline:{enabled:true,value:'',options:['GEN','ADM','ARC','STR','MEP'],useCentralValue:true}, documentType:{enabled:true,value:'',options:['COD','CAL','REP','PLN','LST','GEN'],useCentralValue:true}, documentNumber:{enabled:true,value:'',options:['001','002','003'],useCentralValue:true}, revision:{enabled:true,value:'',options:STANDARD_REVISION_CODES,useCentralValue:true}, description:{enabled:false,value:'',options:[],useCentralValue:true}
    }
  };
  config.documentNaming.components ||= {};
  const namingComponentDefaults = {
    projectNumber:{enabled:true,value:'',options:[],useCentralValue:true}, phase:{enabled:true,value:'',options:PROJECT_PHASE_OPTIONS,useCentralValue:true}, discipline:{enabled:true,value:'',options:['GEN','ADM','ARC','STR','MEP'],useCentralValue:true}, documentType:{enabled:true,value:'',options:['COD','CAL','REP','PLN','LST','GEN'],useCentralValue:true}, documentNumber:{enabled:true,value:'',options:['001','002','003'],useCentralValue:true}, revision:{enabled:true,value:'',options:STANDARD_REVISION_CODES,useCentralValue:true}, description:{enabled:false,value:'',options:[],useCentralValue:true}
  };
  for (const [key, defaults] of Object.entries(namingComponentDefaults)) {
    const legacyComponent=config.documentNaming.components[key]||{};
    const legacyCentralFlag=legacyComponent.useCentralValue ?? legacyComponent.useProjectValue;
    config.documentNaming.components[key] = { ...defaults, ...legacyComponent, useCentralValue:legacyCentralFlag===undefined?defaults.useCentralValue:legacyCentralFlag!==false };
    delete config.documentNaming.components[key].useProjectValue;
  }
  config.documentNaming.components.phase.options = [...PROJECT_PHASE_OPTIONS];
  config.documentNaming.components.revision.options = [...STANDARD_REVISION_CODES];
  delete config.documentNaming.syncRevision;
  config.documentClassification={enabled:true,components:{discipline:true,documentType:true,documentNumber:true,phase:false,revision:false},...(config.documentClassification||{})};
  config.documentClassification.components={discipline:true,documentType:true,documentNumber:true,phase:false,revision:false,...(config.documentClassification.components||{})};
  const contactColumns={company:true,contact:true,address:true,email:true,phone:true,website:false,note:false};
  config.projectContacts={columns:contactColumns,rows:[],...(config.projectContacts||{})};
  config.projectContacts.columns={...contactColumns,...(config.projectContacts.columns||{})};
  const existingContacts=new Map((config.projectContacts.rows||[]).map(row=>[row.id,row]));
  const fixedContacts=window.DocdesignContactDefaults.map(base=>window.DocdesignCreateContactRow({...base,...(existingContacts.get(base.id)||{}),projectKey:base.projectKey}));
  const customContacts=(config.projectContacts.rows||[]).filter(row=>!window.DocdesignContactDefaults.some(base=>base.id===row.id)).map(row=>window.DocdesignCreateContactRow(row));
  config.projectContacts.rows=[...fixedContacts,...customContacts];
  const coverObjectDefaults={logo:true,projectFields:true,divider:true,contacts:true,footerLine:true,footerClaim:true,footerWeb:true};
  config.cover = { mode: 'automatic', sourcePath: '', originalName: '', logoPath: '', logoName: '', projectImagePath: '', projectImageName: '', watermark: true, imageOpacity: .15, imageScale: 'fill', imagePosition: 'center', imageGrayscale: false, objects:coverObjectDefaults, ...(config.cover || {}) };
  config.cover.objects={...coverObjectDefaults,...(config.cover.objects||{})};
  if (config.cover.enabled === undefined) config.cover.enabled = config.cover.mode !== 'none';
  if (!config.cover.lastEnabledMode && config.cover.mode !== 'none') config.cover.lastEnabledMode = config.cover.mode;
  const officeFields={name:true,descriptor:true,address:true,phone:true,email:true,web:true,companyRegister:true,vatId:true,activity:true,author:false};
  config.officeProfile={profileId:'gbd-gfe-bozen',useOverrides:false,overrides:{},coverBlockEnabled:true,fields:officeFields,...(config.officeProfile||{})};
  if(!OFFICE_PROFILES[config.officeProfile.profileId])config.officeProfile.profileId='gbd-gfe-bozen';
  config.officeProfile.overrides={...(config.officeProfile.overrides||{})};
  config.officeProfile.fields={...officeFields,...(config.officeProfile.fields||{})};
  const legacyHeaderFooter=config.headerFooter||{}; const hfDefaults=defaultHeaderFooterSettings();
  const legacyHeader=legacyHeaderFooter.position==='header'&&legacyHeaderFooter.enabled!==false;
  const legacyFooter=legacyHeaderFooter.position!=='header'&&legacyHeaderFooter.enabled!==false;
  config.headerFooter={...legacyHeaderFooter,
    header:{...hfDefaults.header,enabled:legacyHeader,...(legacyHeaderFooter.header||{})},
    footer:{...hfDefaults.footer,enabled:legacyFooter,...(legacyHeaderFooter.footer||{})}
  };
  config.headerFooter.enabled=config.headerFooter.header.enabled||config.headerFooter.footer.enabled;
  config.headerFooter.position=config.headerFooter.header.enabled&&!config.headerFooter.footer.enabled?'header':'footer';
  const existingLayoutDefaults=config.layoutDefaults||{};
  config.layoutDefaults = {
    layoutMode: 'legacy',
    paperSize: 'A4', customWidthMm: 210, customHeightMm: 297, orientation: 'portrait',
    itemsPerPage: 1, arrangement: 'vertical', marginMm: 12, gapMm: 6, horizontalGapMm:6, verticalGapMm:6,
    objectMarginTopMm:0, objectMarginBottomMm:0, objectMarginLeftMm:0, objectMarginRightMm:0,
    widthMode:'percent', widthPercent:100, widthMm:100, heightMode:'content', heightPercent:100, heightMm:100,
    newPagePerObject: true, frameEnabled: false, frameThicknessMm: .5, frameColor: '#B10508',
    ...(config.layoutDefaults || {})
  };
  if(existingLayoutDefaults.horizontalGapMm===undefined)config.layoutDefaults.horizontalGapMm=config.layoutDefaults.gapMm;
  if(existingLayoutDefaults.verticalGapMm===undefined)config.layoutDefaults.verticalGapMm=config.layoutDefaults.gapMm;
  config.typography={fontFamily:'Arial',fontSize:10,fontStyle:'normal',color:'#121212',lineHeight:1.36,monospaceFont:'Courier New',...(config.typography||{})};
  config.typography.fontSize=Math.max(5,Math.min(40,Number(config.typography.fontSize)||10));
  config.typography.lineHeight=Math.max(1,Math.min(2.5,Number(config.typography.lineHeight)||1.36));
  if(!['normal','bold','italic'].includes(config.typography.fontStyle))config.typography.fontStyle='normal';
  config.entries ||= [];
  for (const entry of config.entries) {
    if(entry.pageNumbering){
      const scope=['inherit','global','individual'].includes(entry.pageNumbering.scope)?entry.pageNumbering.scope:'inherit';
      entry.pageNumbering={...normalizePageNumberingSettings(entry.pageNumbering,config.pageNumbering),...entry.pageNumbering,scope};
      entry.pageNumbering.startValue=Math.max(1,Math.min(999999,Math.trunc(Number(entry.pageNumbering.startValue)||1)));
      entry.pageNumbering.separator=String(entry.pageNumbering.separator??'-').slice(0,12);
      entry.pageNumbering.inheritToChildren=entry.pageNumbering.inheritToChildren!==false;
    }
    if (entry.headerFooterOverride) {
      entry.headerFooterOverride.mode = entry.headerFooterOverride.mode === 'individual' ? 'individual' : 'inherit';
      if (entry.headerFooterOverride.mode === 'individual') {
        if (entry.headerFooterOverride.headerEnabled === undefined) entry.headerFooterOverride.headerEnabled = config.headerFooter.header.enabled === true;
        if (entry.headerFooterOverride.footerEnabled === undefined) entry.headerFooterOverride.footerEnabled = config.headerFooter.footer.enabled === true;
      }
    }
    if(entry.numberingMode===undefined)entry.numberingMode=String(entry.outlineNumber||'').trim()?'manual':'automatic';
    if(entry.outlineNumber===undefined)entry.outlineNumber='';
    if(entry.numberingContinue===undefined)entry.numberingContinue=true;
    if (entry.type === 'heading') {
      if (entry.toc === undefined) entry.toc = true;
      if (entry.showTitle === undefined) entry.showTitle = true;
      if (entry.headingNewPage === undefined) entry.headingNewPage = false;
      if (entry.headingKeepWithNext === undefined) entry.headingKeepWithNext = true;
    }
    if (entry.type === 'comment') {
      entry.textMode = ['text','markdown','html','latex'].includes(entry.textMode) ? entry.textMode : 'text';
      if (entry.textUseGbdStyle === undefined) entry.textUseGbdStyle = true;
    }
    if (entry.type === 'file' && ['pdf','doc','docx','docm'].includes(String(entry.fileType || '').toLowerCase())) {
      entry.pageSelection ||= {};
      entry.pageSelection.mode = entry.pageSelection.mode === 'range' ? 'range' : 'all';
      entry.pageSelection.from = entry.pageSelection.from === undefined || entry.pageSelection.from === null || entry.pageSelection.from === '' ? 1 : Math.trunc(Number(entry.pageSelection.from));
      if (entry.pageSelection.to !== undefined && entry.pageSelection.to !== null && entry.pageSelection.to !== '') entry.pageSelection.to = Math.trunc(Number(entry.pageSelection.to));
      if (Number.isFinite(Number(entry.sourcePageCount)) && Number(entry.sourcePageCount) > 0) entry.sourcePageCount = Math.trunc(Number(entry.sourcePageCount));
      if (entry.importSourceBookmarks === undefined) entry.importSourceBookmarks = true;
      if (entry.sourceBookmarkDepth === undefined) entry.sourceBookmarkDepth = 0;
      if (entry.showSourceBookmarksInToc === undefined) entry.showSourceBookmarksInToc = true;
      if (entry.sourceTocDepth === undefined) entry.sourceTocDepth = 2;
      if (!Array.isArray(entry.excludedSourceTocBookmarkIds)) entry.excludedSourceTocBookmarkIds = [];
      if (!Array.isArray(entry.sourceBookmarkCatalog)) entry.sourceBookmarkCatalog = [];
      if (entry.importSourceLinks === undefined) entry.importSourceLinks = true;
      if (entry.importExternalLinks === undefined) entry.importExternalLinks = true;
    }
    if (entry.type === 'file' && String(entry.fileType || '').toLowerCase() === 'pdf') {
      if (entry.importSourceAnnotations === undefined) entry.importSourceAnnotations = true;
      if (!['preserve','preview','none'].includes(entry.sourceAnnotationMode)) entry.sourceAnnotationMode = entry.importSourceAnnotations === false ? 'none' : 'preserve';
    }
  }
  if(!config.uiState.centralDataMigrationResolved&&!Array.isArray(config.uiState.centralDataMigrationConflicts)){
    const conflicts=[];
    const legacyCentralValues={
      projectNumber:String(legacyProject.projectNumber||'').trim(),
      phase:String(legacyProject.phase||'').trim(),
      discipline:String(legacyProject.discipline||'').trim(),
      documentType:String(legacyProject.documentType||'').trim(),
      documentNumber:String(legacyProject.reportDocumentNumber||legacyProject.documentNumber||'').trim(),
      revision:String(config.revision.active||'').trim(),
      description:String(legacyProject.title||'').trim()
    };
    for(const key of Object.keys(CENTRAL_DOCUMENT_COMPONENTS)){
      const component=config.documentNaming.components[key],centralValue=legacyCentralValues[key],namingValue=String(component.value||'').trim();
      if(component.useCentralValue===false)continue;
      if(centralValue&&namingValue&&centralValue!==namingValue)conflicts.push({type:'document',key,label:CENTRAL_DOCUMENT_COMPONENTS[key].label,centralValue,namingValue});
      else{
        const migrated=centralValue||namingValue;
        if(migrated)writeCentralDocumentValue(key,migrated);
        component.value='';
      }
    }
    for(const base of window.DocdesignContactDefaults){
      const row=contactRoleRow(base.id),projectValue=String(legacyProject[base.projectKey]||'').trim(),contactValue=String(row?.company||'').trim();
      if(projectValue&&contactValue&&projectValue!==contactValue)conflicts.push({type:'contact',key:base.id,label:base.role,projectValue,contactValue});
      else if(row)row.company=contactValue||projectValue;
    }
    config.uiState.centralDataMigrationConflicts=conflicts;
    if(!conflicts.length){config.uiState.centralDataMigrationResolved=true;if(centralMigrationWasPending)config.uiState.centralDataMigrationNeedsSave=true;}
  }
  for(const key of ['owner','client','architect','structuralEngineer','reviewer','reportDocumentNumber'])delete config.project[key];
}

function synchronizeReportDocumentNumber(value) {
  const number=String(value??'').trim();
  config.project.documentNumber=number;
  return number;
}

function applyCentralDataMigrationChoice(conflict,choice){
  if(conflict.type==='document'){
    const component=config.documentNaming.components[conflict.key];
    if(String(choice).trim()==='2'){writeCentralDocumentValue(conflict.key,conflict.namingValue);component.useCentralValue=true;component.value='';}
    else if(String(choice).trim()==='3'){writeCentralDocumentValue(conflict.key,conflict.centralValue);component.useCentralValue=false;component.value=conflict.namingValue;}
    else{writeCentralDocumentValue(conflict.key,conflict.centralValue);component.useCentralValue=true;component.value='';}
  }else writeContactRoleCompany(conflict.key,String(choice).trim()==='1'?conflict.projectValue:conflict.contactValue);
}

function resolveCentralDataMigrationConflicts() {
  const conflicts=[...(config.uiState?.centralDataMigrationConflicts||[])];if(!conflicts.length)return;
  const remaining=[];
  for(const conflict of conflicts){
    const choice=conflict.type==='document'
      ? window.prompt(`Für „${conflict.label}“ wurden in Docdesign 5.0.6 widersprüchliche Werte gefunden.\n\n1 = Projektdaten: ${conflict.centralValue}\n2 = Dokumentnamensmaske: ${conflict.namingValue}\n3 = Projektdaten zentral behalten und Namensmaske ausdrücklich abweichend verwenden\n\nBitte 1, 2 oder 3 eingeben.`, '1')
      : window.prompt(`Für die Rolle „${conflict.label}“ wurden zwei unterschiedliche Altwerte gefunden.\n\n1 = Felder und Reihenfolge: ${conflict.projectValue}\n2 = Projektbeteiligte / Kontaktdaten: ${conflict.contactValue}\n\nBitte 1 oder 2 eingeben.`, '2');
    if(choice===null){remaining.push(conflict);continue;}
    applyCentralDataMigrationChoice(conflict,choice);
  }
  config.uiState.centralDataMigrationConflicts=remaining;
  config.uiState.centralDataMigrationResolved=remaining.length===0;
  populateProjectFields();scheduleSave();
  setStatus(remaining.length?'Zentrale Daten: Migrationsentscheidung noch nicht vollständig':'Zentrale Projekt- und Kontaktdaten wurden einmalig zusammengeführt',remaining.length?'warning':'normal');
}

function uuid(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function applyUiZoom(value, persist = true) {
  const requested = Number(value);
  uiZoomPercent = UI_ZOOM_LEVELS.includes(requested) ? requested : 100;
  const scale = uiZoomPercent / 100;
  document.body.style.zoom = String(scale);
  if($('pdfStage'))$('pdfStage').style.zoom=String(1/scale);
  window.docdesignUiScale = scale;
  $('uiZoomBtn').textContent = `UI ${uiZoomPercent}%`;
  $('uiZoomSelect').value = String(uiZoomPercent);
  if (persist) localStorage.setItem('docdesign.uiZoom.v1', String(uiZoomPercent));
  window.dispatchEvent(new CustomEvent('docdesign-ui-scale-changed', { detail: { percent: uiZoomPercent, scale } }));
}

function initializeUiZoom() {
  const stored = Number(localStorage.getItem('docdesign.uiZoom.v1') || 100);
  applyUiZoom(stored, false);
  const step = direction => {
    const index = Math.max(0, UI_ZOOM_LEVELS.indexOf(uiZoomPercent));
    applyUiZoom(UI_ZOOM_LEVELS[Math.max(0, Math.min(UI_ZOOM_LEVELS.length - 1, index + direction))]);
  };
  $('uiZoomOutBtn').addEventListener('click', () => step(-1));
  $('uiZoomInBtn').addEventListener('click', () => step(1));
  $('uiZoomBtn').addEventListener('click', () => step(1));
  $('uiZoomSelect').addEventListener('change', event => applyUiZoom(Number(event.target.value)));
}

function updatePdfZoomControls() {
  const label=pdfZoomMode==='page'?'Ganze Seite':pdfZoomMode==='width'?'Seitenbreite':`${Math.round(pdfZoomPercent)}%`;
  $('pdfZoomBtn').textContent=label;
  const value=pdfZoomMode==='custom'?String(Math.round(pdfZoomPercent)):pdfZoomMode;
  if([...$('pdfZoomSelect').options].some(option=>option.value===value))$('pdfZoomSelect').value=value;
  else{$('pdfZoomSelect').value='100';}
}

async function applyPdfZoom(mode,percent=pdfZoomPercent,persist=true) {
  pdfZoomMode=['page','width'].includes(mode)?mode:'custom';pdfZoomPercent=Math.max(25,Math.min(300,Number(percent)||100));
  if(persist){localStorage.setItem('docdesign.pdfZoomMode.v1',pdfZoomMode);localStorage.setItem('docdesign.pdfZoomPercent.v1',String(pdfZoomPercent));}
  updatePdfZoomControls();
  if(window.docdesignPreview&&previewOutputUrl)await window.docdesignPreview.setZoom(pdfZoomMode,pdfZoomPercent,true);
}

function initializePdfZoom() {
  if(!['page','width','custom'].includes(pdfZoomMode))pdfZoomMode='page';updatePdfZoomControls();
  const step=direction=>{const base=pdfZoomMode==='custom'?pdfZoomPercent:100;applyPdfZoom('custom',base+direction*10).catch(error=>showError('PDF-Zoom',error));};
  $('pdfZoomOutBtn').addEventListener('click',()=>step(-1));$('pdfZoomInBtn').addEventListener('click',()=>step(1));$('pdfZoomBtn').addEventListener('click',()=>applyPdfZoom(pdfZoomMode==='page'?'width':pdfZoomMode==='width'?'custom':'page',pdfZoomMode==='custom'?pdfZoomPercent:100));
  $('pdfZoomSelect').addEventListener('change',event=>{const value=event.target.value;applyPdfZoom(value==='page'||value==='width'?value:'custom',Number(value)||100).catch(error=>showError('PDF-Zoom',error));});
  window.addEventListener('docdesign-preview-zoom-changed',event=>{pdfZoomMode=event.detail.mode;pdfZoomPercent=event.detail.percent;localStorage.setItem('docdesign.pdfZoomMode.v1',pdfZoomMode);localStorage.setItem('docdesign.pdfZoomPercent.v1',String(pdfZoomPercent));updatePdfZoomControls();});
}

function initializeWorkspaceSplitters() {
  const workspace = document.querySelector('.workspace');
  const storageKey = 'docdesign.workspaceWidths.v2';
  const minimums = { source: 250, inspector: 235, preview: 360 };
  let widths = { source: 340, inspector: 300 };
  try { widths = { ...widths, ...JSON.parse(localStorage.getItem(storageKey) || '{}') }; } catch (_) { }
  const apply = () => {
    const available = Math.max(minimums.source + minimums.inspector + minimums.preview, workspace.clientWidth - 34);
    widths.source = Math.max(minimums.source, Math.min(Number(widths.source) || 340, available - minimums.inspector - minimums.preview));
    widths.inspector = Math.max(minimums.inspector, Math.min(Number(widths.inspector) || 300, available - widths.source - minimums.preview));
    workspace.style.setProperty('--source-width', `${widths.source}px`);
    workspace.style.setProperty('--inspector-width', `${widths.inspector}px`);
    $('splitterLeft').setAttribute('aria-valuenow', String(Math.round(widths.source)));
    $('splitterRight').setAttribute('aria-valuenow', String(Math.round(widths.inspector)));
  };
  const save = () => { try { localStorage.setItem(storageKey, JSON.stringify(widths)); } catch (_) { } };
  const bind = (id, key) => {
    const splitter = $(id);
    splitter.addEventListener('pointerdown', event => {
      event.preventDefault();
      const startX = event.clientX;
      const start = widths[key];
      splitter.setPointerCapture(event.pointerId);
      splitter.classList.add('dragging');
      document.body.classList.add('resizing-panels');
      const move = moveEvent => { widths[key] = start + (moveEvent.clientX - startX); apply(); };
      const end = () => {
        splitter.classList.remove('dragging');
        document.body.classList.remove('resizing-panels');
        splitter.removeEventListener('pointermove', move);
        save();
      };
      splitter.addEventListener('pointermove', move);
      splitter.addEventListener('pointerup', end, { once: true });
      splitter.addEventListener('pointercancel', end, { once: true });
    });
    splitter.addEventListener('keydown', event => {
      if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      widths[key] += event.key === 'ArrowRight' ? 20 : -20;
      apply(); save();
    });
  };
  apply();
  bind('splitterLeft', 'source');
  bind('splitterRight', 'inspector');
  window.addEventListener('resize', apply);
}

function initializeCollapsibleSections() {
  const storageKey = 'docdesign.inspectorSections.v1';
  let state = {};
  try { state = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch (_) { state = {}; }
  for (const section of document.querySelectorAll('[data-inspector-section]')) {
    const key = section.dataset.inspectorSection;
    if (Object.prototype.hasOwnProperty.call(state, key)) section.open = Boolean(state[key]);
    section.addEventListener('toggle', () => {
      state[key] = section.open;
      try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch (_) { }
    });
  }
}

function setStatus(message, type = 'ok') {
  $('statusText').textContent = message;
  $('statusDot').className = `status-dot ${type}`;
}

function setPreviewContentsOpen(open) {
  previewContentsOpen = Boolean(open);
  sessionStorage.setItem('docdesign.previewContentsOpen', String(previewContentsOpen));
  $('previewBody').classList.toggle('contents-closed', !previewContentsOpen);
  $('togglePreviewContentsBtn').classList.toggle('primary', previewContentsOpen);
  $('togglePreviewContentsBtn').classList.toggle('accent', !previewContentsOpen);
}

function showPreviewStatus(title, details = '', error = false) {
  $('previewRenderTitle').textContent = title || 'PDF wird geladen …';
  $('previewRenderDetails').textContent = details || '';
  $('previewRenderStatus').classList.remove('hidden');
  $('retryPreviewBtn').classList.toggle('hidden', !error);
}

function hidePreviewStatus() {
  $('previewRenderStatus').classList.add('hidden');
  $('retryPreviewBtn').classList.add('hidden');
}

async function retryPreviewLoad() {
  if (!lastPreviewPayload) return;
  showPreviewStatus('PDF wird erneut geladen …');
  await ensureNativePreviewReady();
  await window.docdesignPreview.load({ ...lastPreviewPayload, page: previewCurrentPage });
}

async function ensureNativePreviewReady() {
  if (window.docdesignPreview) return;
  setStatus('PDF-Viewer wird initialisiert …', 'warning');
  await new Promise(resolve => window.addEventListener('docdesign-preview-ready', resolve, { once:true }));
}

function queueNativePreviewUnload() {
  if (!window.docdesignPreview) return previewReleasePromise;
  previewReleasePromise = previewReleasePromise.catch(() => {}).then(() => window.docdesignPreview.unload()).catch(() => {});
  return previewReleasePromise;
}

async function applyPreviewViewMode(value, persist = true) {
  previewViewMode=['continuous-single','continuous-double','paged-double','paged-single'].includes(value)?value:'continuous-single';
  $('previewViewMode').value = previewViewMode;
  $('previewCoverSoloWrap').classList.toggle('hidden',!previewViewMode.includes('double'));
  if (persist) localStorage.setItem('docdesign.previewViewMode.v1', previewViewMode);
  if (window.docdesignPreview && previewOutputUrl) await window.docdesignPreview.setViewMode(previewViewMode, true, previewCoverSolo);
}

async function setAnnotationPreviewMode(enabled) {
  annotationPreviewMode = Boolean(enabled && previewOutputUrl);
  $('pdfStage').classList.toggle('hidden', !previewOutputUrl);
  $('pdfStage').setAttribute('aria-hidden', String(!previewOutputUrl));
  $('annotationLayer').classList.toggle('hidden', !annotationPreviewMode);
  if (!annotationPreviewMode) $('annotationEditor').classList.add('hidden');
  $('annotationModeBtn').classList.toggle('primary', annotationPreviewMode);
  $('annotationModeBtn').textContent = annotationPreviewMode ? 'PDF-Vorschau' : 'Annotationen';
  for (const id of ['annotationSelectBtn','annotationTextBtn','annotationNoteBtn','annotationHighlightBtn','annotationRectBtn','annotationArrowBtn','annotationFreehandBtn']) $(id).classList.toggle('hidden', !annotationPreviewMode);
  if (!previewOutputUrl) return;
  await ensureNativePreviewReady();
  if (annotationPreviewMode) {
    viewModeBeforeAnnotations = previewViewMode;
    $('previewViewMode').value = 'paged-single';
    await window.docdesignPreview.setViewMode('paged-single', true, previewCoverSolo);
  } else {
    $('previewViewMode').value = viewModeBeforeAnnotations;
    previewViewMode = viewModeBeforeAnnotations;
    await window.docdesignPreview.setViewMode(previewViewMode, true, previewCoverSolo);
  }
  window.docdesignPreview.setTool(annotationPreviewMode ? annotationTool : 'select');
  window.docdesignPreview.setAnnotations(allProjectAnnotations());
}

function parentHeadingIdsForEntry(entryId){
  const index=config.entries.findIndex(entry=>entry.id===entryId);if(index<0)return[];
  const stack=[];
  for(let i=0;i<index;i++){const entry=config.entries[i],level=Math.max(1,Number(entry.level)||1);while(stack.length&&stack.at(-1).level>=level)stack.pop();if(entry.type==='heading')stack.push({id:entry.id,level});}
  const targetLevel=Math.max(1,Number(config.entries[index].level)||1);while(stack.length&&stack.at(-1).level>=targetLevel)stack.pop();return stack.map(item=>item.id);
}

function selectStructureObject(entryId,{subpath='',reason='',scroll=true}={}){
  const entry=structureEntryById(entryId);if(!entry)return false;
  config.uiState ||= {collapsedHeadings:[]};const collapsed=new Set(config.uiState.collapsedHeadings||[]);for(const parentId of parentHeadingIdsForEntry(entryId))collapsed.delete(parentId);config.uiState.collapsedHeadings=[...collapsed];
  selectedIds=new Set([entryId]);selectedId=entryId;lastSelectedId=entryId;selectionSubpathLabel=subpath?`Quell-Unterpunkt: ${subpath}`:'';renderEntries();
  if(scroll){const reveal=()=>{const escaped=window.CSS?.escape?window.CSS.escape(entryId):String(entryId).replace(/["\\]/g,'\\$&');$('entryList')?.querySelector?.(`.entry[data-id="${escaped}"]`)?.scrollIntoView?.({block:'nearest',behavior:'smooth'});};(window.requestAnimationFrame||setTimeout)(reveal);}
  if(reason)setStatus(reason,'warning');return true;
}

function navigationObjectId(item){return item?.sourceBookmark?item.parentEntryId:(String(item?.id||'').startsWith('__sourceparent:')?String(item.id).slice('__sourceparent:'.length):item?.id);}

function physicalPagesForObject(objectId,spans=previewObjectPageSpans,objectMap=previewObjectMap){
  const span=(spans||[]).find(item=>item.objectId===objectId),fromSpan=(span?.pages||[]).map(Number).filter(Number.isFinite);
  if(fromSpan.length)return[...new Set(fromSpan)].sort((a,b)=>a-b);
  return[...new Set((objectMap||[]).filter(region=>(region.objectId||region.entryId)===objectId).map(region=>Number(region.finalPage)).filter(Number.isFinite))].sort((a,b)=>a-b);
}

function headingDescendantIds(entryId,entries=config.entries||[]){
  const index=entries.findIndex(entry=>entry.id===entryId);if(index<0||entries[index].type!=='heading')return[];
  const level=Math.max(1,Number(entries[index].level)||1),ids=[];
  for(let next=index+1;next<entries.length;next++){const child=entries[next];if(Math.max(1,Number(child.level)||1)<=level)break;ids.push(child.id);}
  return ids;
}

function resolveStructurePreviewTarget(entryId,{spans=previewObjectPageSpans,objectMap=previewObjectMap,entries=structureEntries()}={}){
  const entry=(entries||[]).find(item=>item.id===entryId);if(!entry)return{objectId:null,page:null,fallback:true,reason:'Das ausgewählte Element wurde nicht gefunden.'};
  const ownPages=physicalPagesForObject(entryId,spans,objectMap);
  if(ownPages.length)return{objectId:entryId,page:ownPages[0],fallback:false,reason:''};
  if(entry.type==='heading'){
    for(const childId of headingDescendantIds(entryId,(entries||[]).filter(item=>item.type!=='frontmatter'))){const pages=physicalPagesForObject(childId,spans,objectMap);if(pages.length)return{objectId:childId,page:pages[0],fallback:true,reason:`Das Kapitel besitzt keine sichtbare Überschrift. Das erste aktive enthaltene Element wird angezeigt.`};}
  }
  const order=(entries||[]).map(item=>item.id),index=order.indexOf(entryId);
  for(let offset=1;offset<=order.length;offset++){const candidateId=order[(Math.max(0,index)+offset)%order.length],pages=physicalPagesForObject(candidateId,spans,objectMap);if(pages.length)return{objectId:candidateId,page:pages[0],fallback:true,reason:'Das ausgewählte Element ist in der aktuellen Vorschau nicht aktiv. Das nächste aktive Ziel wird angezeigt.'};}
  return{objectId:null,page:null,fallback:true,reason:'Für das ausgewählte Element ist in der aktuellen Vorschau kein aktives Ziel vorhanden.'};
}

function shouldNavigateStructureClick(event={}){
  if(event.ctrlKey||event.metaKey||event.shiftKey||Number(event.detail)>1)return false;
  if(performance.now()<suppressEntryClickUntil)return false;
  return !event.target?.closest?.('input,button,select,textarea,a,.drag-handle,.tree-chevron');
}

async function navigateStructureEntryPreview(entryId){
  if(!previewOutputUrl){setStatus('Für den Sprung ist zuerst eine aktuelle PDF-Vorschau erforderlich.','warning');return false;}
  const target=resolveStructurePreviewTarget(entryId);if(!target.page){setStatus(target.reason,'warning');return false;}
  await navigatePreviewPage(target.page,entryId);
  if(target.reason)setStatus(target.reason,'warning');
  return true;
}

function objectRegionAt(objectMap,page,x,y){
  const regions=(objectMap||[]).filter(region=>Number(region.finalPage)===Number(page));if(!regions.length)return null;
  const hits=regions.filter(region=>x>=Number(region.x||0)&&x<=Number(region.x||0)+Number(region.width||0)&&y>=Number(region.y||0)&&y<=Number(region.y||0)+Number(region.height||0));
  const rank=list=>[...list].sort((a,b)=>(Number(a.width||1)*Number(a.height||1))-(Number(b.width||1)*Number(b.height||1))||Number(a.y||0)-Number(b.y||0)||Number(a.x||0)-Number(b.x||0));
  return rank(hits).at(0)||[...regions].sort((a,b)=>(b.primary===true)-(a.primary===true)||Number(a.y||0)-Number(b.y||0)||Number(a.x||0)-Number(b.x||0))[0]||null;
}

function handlePreviewObjectClick(event){
  if(annotationPreviewMode||event.target.closest?.('.annotation')||event.target.closest?.('.preview-navigation'))return;
  const slot=event.target.closest?.('.pdf-continuous-page'),surface=event.target.closest?.('#pdfPageSurface');if(!slot&&!surface)return;
  const page=slot?Number(slot.dataset.page):previewCurrentPage,rect=(slot||surface).getBoundingClientRect();if(!rect.width||!rect.height)return;
  const region=objectRegionAt(previewObjectMap,page,(event.clientX-rect.left)/rect.width,(event.clientY-rect.top)/rect.height);if(!region)return;
  selectStructureObject(region.objectId||region.entryId,{reason:`Vorschauobjekt auf physischer Seite ${page} ausgewählt`});
}

function capturePreviewNavigationIntent(){
  const objectId=selectedId;if(!objectId)return null;const pages=[...new Set(previewObjectMap.filter(region=>region.objectId===objectId).map(region=>Number(region.finalPage)))].sort((a,b)=>a-b);
  const relativeIndex=Math.max(0,pages.indexOf(previewCurrentPage)),orderIndex=structureEntries().findIndex(entry=>entry.id===objectId);return{objectId,relativeIndex,previousPage:previewCurrentPage,orderIndex};
}

function resolvePreviewNavigationIntent(intent,objectMap,orderedIds){
  const pagesFor=id=>[...new Set((objectMap||[]).filter(region=>region.objectId===id).map(region=>Number(region.finalPage)))].sort((a,b)=>a-b);
  if(intent?.objectId){const pages=pagesFor(intent.objectId);if(pages.length)return{objectId:intent.objectId,page:pages[Math.min(Math.max(0,intent.relativeIndex||0),pages.length-1)],fallback:false};}
  const order=orderedIds||[],currentIndex=order.indexOf(intent?.objectId),start=currentIndex>=0?currentIndex:Math.max(-1,Math.min(order.length-1,Number(intent?.orderIndex||0)-1));
  for(let offset=1;offset<=order.length;offset++){const id=order[(start+offset+order.length)%order.length],pages=pagesFor(id);if(pages.length)return{objectId:id,page:pages[0],fallback:true,reason:'Das zuvor ausgewählte Objekt ist im aktualisierten Bericht nicht aktiv. Das nächste aktive Element wurde ausgewählt.'};}
  return{objectId:null,page:1,fallback:true,reason:'Das zuvor ausgewählte Objekt ist im aktualisierten Bericht nicht mehr enthalten.'};
}

function renderPreviewNavigation() {
  const list = $('previewContentsList');
  list.innerHTML = '';
  for (const item of previewNavigation.filter(item=>previewSourceBookmarksVisible||!item.sourceBookmark)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `preview-nav-item${item.page === previewCurrentPage ? ' active' : ''}`;
    button.dataset.targetId = item.id || '';
    button.dataset.targetPage = String(item.page);
    button.style.paddingLeft = `${8 + Math.min(6, Math.max(0, Number(item.level || 1) - 1)) * 13}px`;
    button.innerHTML = `${escapeHtml(item.title)}<span>${item.page}</span>`;
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      const objectId=navigationObjectId(item);if(objectId)selectStructureObject(objectId,{subpath:item.sourceBookmark?item.title:'',reason:item.sourceBookmark?`Quell-Lesezeichen „${item.title}“ ausgewählt`:''});
      navigatePreviewPage(Number(event.currentTarget.dataset.targetPage), event.currentTarget.dataset.targetId);
    });
    list.appendChild(button);
  }
}

async function navigatePreviewPage(pageNumber, targetId = '') {
  if (!previewOutputUrl) return;
  previewCurrentPage = Math.max(1, Math.min(Number(pageNumber) || 1, previewPageCount || 1));
  $('previewPageInput').value = previewCurrentPage;
  await ensureNativePreviewReady();
  await window.docdesignPreview.goToPage(previewCurrentPage, targetId);
  renderPreviewNavigation();
  // The app-owned contents sidebar deliberately remains open. Only the user
  // controlled toggle/close button changes its session state.
}

async function navigatePreviewStep(direction) {
  if(!previewOutputUrl)return;
  await ensureNativePreviewReady();
  previewCurrentPage=await window.docdesignPreview.step(direction);
  $('previewPageInput').value=previewCurrentPage;renderPreviewNavigation();
}

function allProjectAnnotations() {
  return config.entries.flatMap(entry => (entry.annotations || []).map(annotation => ({ ...annotation, entryId: entry.id })));
}

function setAnnotationTool(value) {
  annotationTool = value;
  const buttons = { select:'annotationSelectBtn', text:'annotationTextBtn', note:'annotationNoteBtn', highlight:'annotationHighlightBtn', rectangle:'annotationRectBtn', arrow:'annotationArrowBtn', freehand:'annotationFreehandBtn' };
  Object.entries(buttons).forEach(([key,id]) => $(id).classList.toggle('annotation-active', key === value));
}

function persistAnnotationChange(detail) {
  const annotation = detail.annotation;
  if (!annotation?.entryId) return;
  const entry = config.entries.find(item => item.id === annotation.entryId);
  if (!entry) return;
  entry.annotations ||= [];
  if (detail.action === 'delete') entry.annotations = entry.annotations.filter(item => item.id !== annotation.id);
  else {
    const clean = { ...annotation }; delete clean.entryId;
    const index = entry.annotations.findIndex(item => item.id === annotation.id);
    if (index >= 0) entry.annotations[index] = clean; else entry.annotations.push(clean);
  }
  scheduleSave();
  $('previewMeta').textContent = `${previewPageCount} Seiten · Annotationen geändert – finale PDF neu erstellen`;
}

function setBusy(value, title = 'Bericht wird erstellt') {
  busy = value;
  $('busyOverlay').classList.toggle('hidden', !value);
  $('busyTitle').textContent = title;
  for (const id of ['rescanBtn', 'saveBtn', 'previewBtn', 'buildBtn', 'toggleProjectInfoBtn', 'selectProjectFolderHeaderBtn', 'projectDataHeaderBtn', 'openProjectFolderBtn', 'applyProjectFolderBtn', 'selectProjectFolderBtn', 'selectProjectLibraryRootBtn', 'scanProjectLibraryBtn', 'sourceTocEnableAllBtn', 'sourceTocDisableAllBtn', 'selectCoverBtn', 'selectCoverLogoBtn', 'resetCoverLogoBtn', 'selectProjectImageBtn', 'removeProjectImageBtn', 'pasteImageBtn', 'insertImageFileBtn', 'wordDiagnosticBtn', 'openWordSourceBtn', 'openWordLogsBtn']) $(id).disabled = value;
}

function normalizeHexColor(value, fallback = '#B10508') {
  let text=String(value||'').trim();if(!text)return fallback;
  if(!text.startsWith('#'))text='#'+text;
  if(/^#[0-9a-f]{3}$/i.test(text))text='#'+[...text.slice(1)].map(x=>x+x).join('');
  return /^#[0-9a-f]{6}$/i.test(text)?text.toUpperCase():fallback;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
  })[char]);
}

function entryIcon(entry) {
  if (entry.type === 'frontmatter') return entry.frontMatterKind === 'cover' ? 'D' : entry.frontMatterKind === 'revisions' ? 'R' : 'I';
  if (entry.type === 'heading') return 'K';
  if (entry.type === 'comment') return 'T';
  const ext = String(entry.fileType || '').toUpperCase();
  if (ext.startsWith('DOC')) return 'W';
  if (ext === 'PDF') return 'P';
  return 'B';
}

function frontMatterEntries() {
  const items=[
    { id: '__cover', type: 'frontmatter', frontMatterKind: 'cover', title: 'Deckblatt', level: 1, include: config.cover?.enabled !== false && config.cover?.mode !== 'none', toc: false, fixed: true },
    { id: '__toc', type: 'frontmatter', frontMatterKind: 'toc', title: 'Inhaltsverzeichnis', level: 1, include: config.output?.tableOfContents !== false, toc: false, fixed: true }
  ];
  if((config.revision?.revisions||[]).length)items.push({id:'__revisions',type:'frontmatter',frontMatterKind:'revisions',title:'Revisionsübersicht',level:1,include:config.output?.revisionOverview!==false,toc:false,fixed:true});
  return items;
}

function structureEntries() { return [...frontMatterEntries(), ...config.entries]; }

function structureEntryById(id) { return structureEntries().find(entry => entry.id === id); }

function branchActivityMap(entries=config.entries){
  const states=new Map(),headingStack=[];
  for(const entry of entries||[]){
    const level=Math.max(1,Number(entry.level)||1);
    while(headingStack.length&&headingStack.at(-1).level>=level)headingStack.pop();
    const ownActive=entry.include!==false&&entry.ignored!==true;
    const ancestorsActive=headingStack.every(item=>item.effectiveActive);
    const effectiveActive=ownActive&&ancestorsActive;
    states.set(entry.id,{ownActive,ancestorsActive,effectiveActive});
    if(entry.type==='heading')headingStack.push({level,effectiveActive});
  }
  return states;
}

function entriesForEffectiveReport(entries=config.entries){
  const states=branchActivityMap(entries);
  return(entries||[]).map(entry=>states.get(entry.id)?.effectiveActive?entry:{...entry,include:false});
}

function headingDescendants(entry,entries=config.entries){
  const index=(entries||[]).findIndex(item=>item.id===entry?.id);if(index<0||entry?.type!=='heading')return[];
  return entries.slice(index+1,entrySubtreeEnd(entries,index));
}

function headingActivationState(entry,entries=config.entries){
  const ownActive=entry?.include!==false&&entry?.ignored!==true,descendants=headingDescendants(entry,entries);
  const values=descendants.map(item=>item.include!==false&&item.ignored!==true);
  return{checked:ownActive,indeterminate:ownActive&&values.some(Boolean)&&values.some(value=>!value),descendantCount:descendants.length};
}

function setStructureIncluded(entry, enabled) {
  if (entry?.frontMatterKind === 'cover') {
    config.cover.enabled = Boolean(enabled);
    if (enabled && config.cover.mode === 'none') config.cover.mode = config.cover.lastEnabledMode || 'automatic';
    if (!enabled && config.cover.mode !== 'none') config.cover.lastEnabledMode = config.cover.mode;
    if ($('coverMode')) $('coverMode').value = enabled ? config.cover.mode : 'none';
    return;
  }
  if (entry?.frontMatterKind === 'toc') { config.output.tableOfContents = Boolean(enabled); if ($('outputToc')) $('outputToc').checked = Boolean(enabled); return; }
  if (entry?.frontMatterKind === 'revisions') { config.output.revisionOverview = Boolean(enabled); if ($('outputRevisionOverview')) $('outputRevisionOverview').checked = Boolean(enabled); return; }
  if (entry) {
    entry.include = Boolean(enabled);
    if (entry.include) entry.ignored = false;
  }
}

function changeStructureCheckbox(entry,enabled,rerender=true){
  setStructureIncluded(entry,enabled);
  if(rerender){invalidatePreview('Berichtszusammenstellung geändert – Vorschau aktualisieren');renderEntries();scheduleSave();}
  return {selectedIds:new Set(selectedIds),selectedId,lastSelectedId};
}

function preserveSelectionForContext(entry,rerender=true){
  if(!selectedIds.has(entry.id)){selectedIds.add(entry.id);selectedId=entry.id;lastSelectedId=entry.id;if(rerender)renderEntries();}
  return {selectedIds:new Set(selectedIds),selectedId,lastSelectedId};
}

function collapsedTreeState() {
  const collapsed = new Set(config.uiState?.collapsedHeadings || []);
  const hidden = new Set();
  const stack = [];
  for (const entry of config.entries) {
    const level = Number(entry.level || 1);
    while (stack.length && stack.at(-1).level >= level) stack.pop();
    if (stack.length) hidden.add(entry.id);
    if (entry.type === 'heading' && collapsed.has(entry.id)) stack.push({ id: entry.id, level });
  }
  return { collapsed, hidden };
}

function headingHasChildren(entry) {
  const index = config.entries.findIndex(item => item.id === entry.id);
  return index >= 0 && index + 1 < config.entries.length && Number(config.entries[index + 1].level || 1) > Number(entry.level || 1);
}

function entrySubtreeEnd(entries, startIndex) {
  if (startIndex < 0 || startIndex >= entries.length) return startIndex;
  const root = entries[startIndex];
  if (root.type !== 'heading') return startIndex + 1;
  const rootLevel = Math.max(1, Number(root.level) || 1);
  let end = startIndex + 1;
  while (end < entries.length && Math.max(1, Number(entries[end].level) || 1) > rootLevel) end++;
  return end;
}

function entryIdsForMove(entries, selectionIds, sourceId) {
  const sourceIndex = entries.findIndex(entry => entry.id === sourceId);
  if (sourceIndex < 0) return { roots: [], movingIndices: new Set(), movedIds: [] };
  const selected = selectionIds instanceof Set ? selectionIds : new Set(selectionIds || []);
  const requested = selected.has(sourceId) && selected.size > 1 ? selected : new Set([sourceId]);
  const candidateIndices = entries.map((entry, index) => requested.has(entry.id) && entry.fixed !== true ? index : -1).filter(index => index >= 0);
  const roots = candidateIndices.filter(index => !candidateIndices.some(other => {
    if (other === index || entries[other].type !== 'heading') return false;
    return other < index && index < entrySubtreeEnd(entries, other);
  })).sort((a, b) => a - b);
  const ranges = roots.map(start => ({ start, end: entrySubtreeEnd(entries, start) }));
  const movingIndices = new Set(ranges.flatMap(range => Array.from({ length: range.end - range.start }, (_, offset) => range.start + offset)));
  return { roots, movingIndices, movedIds: entries.filter((_, index) => movingIndices.has(index)).map(entry => entry.id) };
}

function moveEntriesForDrop(entries, selectionIds, sourceId, targetId, dropMode = 'before') {
  const sourceIndex = entries.findIndex(entry => entry.id === sourceId);
  const targetIndex = entries.findIndex(entry => entry.id === targetId);
  if (sourceIndex < 0 || targetIndex < 0 || sourceId === targetId) return null;
  const { roots, movingIndices } = entryIdsForMove(entries, selectionIds, sourceId);
  if (!roots.length) return null;
  if (movingIndices.has(targetIndex)) return null;

  const moving = entries.filter((_, index) => movingIndices.has(index)).map(entry => ({ ...entry }));
  const remaining = entries.filter((_, index) => !movingIndices.has(index));
  const remainingTargetIndex = remaining.findIndex(entry => entry.id === targetId);
  if (remainingTargetIndex < 0) return null;
  const target = remaining[remainingTargetIndex];
  let mode = ['before', 'after', 'inside'].includes(dropMode) ? dropMode : 'before';
  if (mode === 'inside' && target.type !== 'heading') mode = 'after';
  let insertionIndex = mode === 'before' ? remainingTargetIndex : mode === 'inside' ? entrySubtreeEnd(remaining, remainingTargetIndex) : entrySubtreeEnd(remaining, remainingTargetIndex);
  const desiredRootLevel = Math.max(1, Math.min(10, (Number(target.level) || 1) + (mode === 'inside' ? 1 : 0)));
  const sourceRootIndex = roots.find(index => index <= sourceIndex && sourceIndex < entrySubtreeEnd(entries, index)) ?? roots[0];
  const sourceRootLevel = Math.max(1, Number(entries[sourceRootIndex]?.level) || 1);
  const movingLevels = moving.map(entry => Math.max(1, Number(entry.level) || 1));
  const requestedDelta = desiredRootLevel - sourceRootLevel;
  const delta = Math.max(1 - Math.min(...movingLevels), Math.min(10 - Math.max(...movingLevels), requestedDelta));
  moving.forEach(entry => { entry.level = Math.max(1, Math.min(10, (Number(entry.level) || 1) + delta)); });
  remaining.splice(insertionIndex, 0, ...moving);
  return { entries: remaining, movedIds: moving.map(entry => entry.id), rootIds: roots.map(index => entries[index].id), mode, delta, insertionIndex };
}

function clearDropMarkers() {
  document.querySelectorAll('.entry.drag-before, .entry.drag-after, .entry.drag-inside').forEach(row => row.classList.remove('drag-before', 'drag-after', 'drag-inside'));
  activeDropTarget = null;
}

function dropModeForPointer(row, entry, clientY) {
  const rect = row.getBoundingClientRect();
  const ratio = rect.height > 0 ? (clientY - rect.top) / rect.height : .5;
  if (entry.type === 'heading' && ratio >= .28 && ratio <= .72) return 'inside';
  return ratio < .5 ? 'before' : 'after';
}

function pointerSortRows(list) {
  return [...list.querySelectorAll('.entry')].filter(row => !row.classList.contains('frontmatter'));
}

function pointerSortTargetAt(list, clientY, movingIds) {
  const candidates = pointerSortRows(list).filter(row => !movingIds.has(row.dataset.id));
  if (!candidates.length) return null;
  let row = candidates.find(candidate => { const rect=candidate.getBoundingClientRect(); return clientY >= rect.top && clientY <= rect.bottom; });
  if (!row) {
    row = candidates.reduce((best, candidate) => {
      const rect=candidate.getBoundingClientRect(),distance=clientY<rect.top?rect.top-clientY:clientY>rect.bottom?clientY-rect.bottom:0;
      return !best||distance<best.distance?{row:candidate,distance}:best;
    },null)?.row || null;
  }
  if (!row) return null;
  const entry=structureEntryById(row.dataset.id);
  if (!entry || entry.fixed) return null;
  return { row, entry, mode:dropModeForPointer(row,entry,clientY) };
}

function updatePointerDropTarget(state, clientY) {
  const target=pointerSortTargetAt(state.list,clientY,state.movingIds);
  if (!target) { clearDropMarkers(); state.drop=null; return; }
  if (activeDropTarget?.row!==target.row||activeDropTarget?.mode!==target.mode) {
    clearDropMarkers();target.row.classList.add(`drag-${target.mode}`);activeDropTarget={row:target.row,entryId:target.entry.id,mode:target.mode};
  }
  state.drop={targetId:target.entry.id,mode:target.mode};
}

function stopPointerAutoScroll() {
  if(pointerAutoScrollFrame)window.cancelAnimationFrame(pointerAutoScrollFrame);
  pointerAutoScrollFrame=0;
  if(pointerSortState)pointerSortState.scrollVelocity=0;
}

function pointerAutoScrollTick() {
  const state=pointerSortState;if(!state?.active||!state.scrollVelocity){pointerAutoScrollFrame=0;return;}
  state.list.scrollTop+=state.scrollVelocity;
  updatePointerDropTarget(state,state.lastClientY);
  pointerAutoScrollFrame=window.requestAnimationFrame(pointerAutoScrollTick);
}

function updatePointerAutoScroll(state, clientY) {
  const rect=state.list.getBoundingClientRect(),edge=Math.min(54,Math.max(28,rect.height*.12));
  state.scrollVelocity=clientY<rect.top+edge?-Math.ceil((rect.top+edge-clientY)/edge*18):clientY>rect.bottom-edge?Math.ceil((clientY-(rect.bottom-edge))/edge*18):0;
  if(state.scrollVelocity&&!pointerAutoScrollFrame)pointerAutoScrollFrame=window.requestAnimationFrame(pointerAutoScrollTick);
  if(!state.scrollVelocity&&pointerAutoScrollFrame){window.cancelAnimationFrame(pointerAutoScrollFrame);pointerAutoScrollFrame=0;}
}

function createPointerGhost(state) {
  const ghost=document.createElement('div');ghost.className='pointer-drag-ghost';ghost.textContent=state.movingIds.size>1?`${state.movingIds.size} Elemente verschieben`:state.entry.title||'Element verschieben';
  document.body.appendChild(ghost);state.ghost=ghost;return ghost;
}

function positionPointerGhost(state, clientX, clientY) {
  if(!state.ghost)return;state.ghost.style.transform=`translate(${Math.round(clientX+14)}px, ${Math.round(clientY+12)}px)`;
}

function selectPointerSource(entry,row,list) {
  if(selectedIds.has(entry.id))return;
  selectedIds=new Set([entry.id]);selectedId=entry.id;lastSelectedId=entry.id;
  list.querySelectorAll('.entry.selected, .entry.selection-focus, .entry.selection-anchor').forEach(item=>item.classList.remove('selected','selection-focus','selection-anchor'));
  row.classList.add('selected','selection-focus','selection-anchor');
}

function beginPointerSortCandidate(entry,row,list,event,commit=reorderEntry) {
  if(entry.fixed||event.button!==0||pointerSortState)return;
  const handle=event.target.closest?.('.drag-handle');
  const interactive=event.target.closest?.('input,button,select,textarea,a');
  if(interactive&&!handle)return;
  // Do not mutate selection or capture the pointer on pointerdown. A normal
  // Ctrl/Shift click must reach the click-selection path unchanged. Selection
  // is committed only after the five-pixel drag threshold is crossed.
  pointerSortState={pointerId:event.pointerId,entry,row,list,startX:event.clientX,startY:event.clientY,lastClientX:event.clientX,lastClientY:event.clientY,movingIds:new Set(),active:false,drop:null,ghost:null,scrollVelocity:0,commit};
  if(handle){event.preventDefault();event.stopPropagation();}
}

function pointerSortMove(event) {
  const state=pointerSortState;if(!state||event.pointerId!==state.pointerId)return;
  state.lastClientX=event.clientX;state.lastClientY=event.clientY;
  if(!state.active&&Math.hypot(event.clientX-state.startX,event.clientY-state.startY)<5)return;
  if(!state.active){
    if(!selectedIds.has(state.entry.id))selectPointerSource(state.entry,state.row,state.list);
    state.movingIds=new Set(entryIdsForMove(config.entries,selectedIds,state.entry.id).movedIds);
    if(!state.movingIds.size){pointerSortState=null;return;}
    state.active=true;state.row.setPointerCapture?.(state.pointerId);state.row.classList.add('pointer-dragging');document.body.classList.add('sorting-entries');createPointerGhost(state);suppressEntryClickUntil=performance.now()+500;
  }
  event.preventDefault();positionPointerGhost(state,event.clientX,event.clientY);updatePointerDropTarget(state,event.clientY);updatePointerAutoScroll(state,event.clientY);
}

function finishPointerSort(event,cancelled=false) {
  const state=pointerSortState;if(!state||event.pointerId!==state.pointerId)return;
  const drop=state.drop,wasActive=state.active;pointerSortState=null;stopPointerAutoScroll();clearDropMarkers();
  state.row.releasePointerCapture?.(event.pointerId);state.row.classList.remove('pointer-dragging');document.body.classList.remove('sorting-entries');state.ghost?.remove();
  if(wasActive){event.preventDefault();event.stopPropagation();suppressEntryClickUntil=performance.now()+300;if(!cancelled&&drop)state.commit(state.entry.id,drop.targetId,drop.mode,state.movingIds);}
}

function bindPointerSortEvents() {
  if(pointerSortEventsBound)return;pointerSortEventsBound=true;
  document.addEventListener('pointermove',pointerSortMove,{passive:false});
  document.addEventListener('pointerup',event=>finishPointerSort(event,false),{passive:false});
  document.addEventListener('pointercancel',event=>finishPointerSort(event,true),{passive:false});
}

function bindPointerSortRow(row,entry,list,commit=reorderEntry) {
  row.addEventListener('pointerdown',event=>beginPointerSortCandidate(entry,row,list,event,commit));
}

function preserveSelectionAfterCollapse(entryId){
  if(collapsedTreeState().hidden.has(selectedId)){selectedId=entryId;selectedIds.add(entryId);lastSelectedId=entryId;}
  return {selectedIds:new Set(selectedIds),selectedId,lastSelectedId};
}

function toggleHeadingCollapsed(entryId) {
  config.uiState ||= { collapsedHeadings: [] };
  const values = new Set(config.uiState.collapsedHeadings || []);
  if (values.has(entryId)) values.delete(entryId); else values.add(entryId);
  config.uiState.collapsedHeadings = [...values];
  preserveSelectionAfterCollapse(entryId);
  renderEntries();
  scheduleSave();
}

function renderEntries() {
  const list = $('entryList');
  list.innerHTML = '';
  const branchStates=branchActivityMap();
  const outlineNumbering=window.DocdesignAssignOutlineNumbers(entriesForEffectiveReport(),config.output?.maxTocDepth||10);
  const activeCount = structureEntries().filter(e => (e.type==='frontmatter'?e.include!==false:branchStates.get(e.id)?.effectiveActive) && (e.type === 'file' || e.type === 'comment' || e.type === 'frontmatter')).length;
  $('entryCount').textContent = activeCount;
  const filter = $('sourceFilter')?.value || 'all';
  const tree = collapsedTreeState();
  const visibleEntries = structureEntries().filter(entry => {
    if (tree.hidden.has(entry.id)) return false;
    if (filter === 'included') return entry.type==='frontmatter'?entry.include!==false:branchStates.get(entry.id)?.effectiveActive===true;
    if (filter === 'available') return entry.type === 'file' && entry.include === false && entry.ignored !== true;
    if (filter === 'ignored') return entry.type === 'file' && entry.ignored === true;
    return entry.ignored !== true || filter === 'all';
  });

  for (const entry of visibleEntries) {
    const row = document.createElement('div');
    const numberState=outlineNumbering.byEntry.get(entry.id);
    const revisionTag=revisionTagForEntry(entry);
    const branchState=branchStates.get(entry.id),effectiveInactive=entry.type!=='frontmatter'&&branchState?.effectiveActive===false,inheritedInactive=effectiveInactive&&branchState?.ownActive===true;
    const headingState=entry.type==='heading'?headingActivationState(entry):null;
    row.className = `entry ${entry.type}${selectedIds.has(entry.id) ? ' selected' : ''}${selectedId===entry.id?' selection-focus':''}${lastSelectedId===entry.id?' selection-anchor':''}${effectiveInactive||entry.include===false ? ' inactive' : ''}${inheritedInactive?' branch-inactive':''}${entry.ignored === true ? ' ignored' : ''}${entry.missing ? ' missing' : ''}${numberState?.conflict?' number-conflict':''}${revisionTag?' revision-marked':''}${entry.removedInRevision?' revision-removed-history':''}${formatBrushState.active&&entry.id!==formatBrushState.sourceId&&brushIdentityCompatible(entry)?' format-brush-target':''}`;
    if(revisionTag){row.style.setProperty('--revision-color',revisionTag.color);row.style.setProperty('--revision-bg',revisionTag.background);row.title=`Aktueller Stand dieses Objekts zuletzt in Revision ${revisionTag.code} geändert oder neu hinzugefügt.`;}
    row.dataset.id = entry.id;
    // Native HTML5 drag-and-drop is intentionally disabled. WebView2 did not
    // deliver dragstart/drop reliably for this nested interactive row. The
    // pointer sorter below keeps the original row alive from down through up.
    row.draggable = false;
    row.style.paddingLeft = `${7 + Math.min(7, Math.max(0, (entry.level || 1) - 1)) * 11}px`;
    const canCollapse = entry.type === 'heading' && headingHasChildren(entry);
    const isCollapsed = canCollapse && tree.collapsed.has(entry.id);
    row.classList.toggle('collapsed', isCollapsed);
    row.innerHTML = `
      <button class="tree-chevron${canCollapse ? '' : ' placeholder'}" type="button" aria-label="${isCollapsed ? 'Kapitel aufklappen' : 'Kapitel zuklappen'}" aria-expanded="${!isCollapsed}" ${canCollapse ? '' : 'tabindex="-1"'}>${canCollapse ? (isCollapsed ? '›' : '⌄') : ''}</button>
      <button class="drag-handle${entry.fixed ? ' fixed' : ''}" type="button" ${entry.fixed ? 'disabled' : ''} title="${entry.fixed ? 'Geschützter Berichtseintrag' : 'Zum Verschieben ziehen'}">${entry.fixed ? '•' : '⠿'}</button>
      <input class="source-toggle" type="checkbox" aria-label="${entry.type==='heading'?'Kapitelzweig im Bericht verwenden':'Im Bericht verwenden'}" ${(headingState?.checked??(entry.include !== false && entry.ignored !== true)) ? 'checked' : ''}>
      <span class="type-icon">${entryIcon(entry)}</span>
      <span class="entry-number" title="${numberState?.conflict?'Doppelte Gliederungsnummer':''}">${escapeHtml(numberState?.number||'')}</span>
      <span class="entry-title">
        <strong>${escapeHtml(entry.title || 'Ohne Titel')}${revisionTag?`<span class="entry-revision-badge" style="--revision-color:${revisionTag.color}" title="Zuletzt geändert/neu in Revision ${escapeHtml(revisionTag.code)}">${escapeHtml(revisionTag.code)}</span>`:''}${entry.removedInRevision?`<span class="entry-removal-badge" title="In Revision ${escapeHtml(entry.removedInRevision)} entfallen">entfällt ${escapeHtml(entry.removedInRevision)}</span>`:''}</strong>
        <small>${escapeHtml(entry.type === 'frontmatter' ? (entry.include === false ? 'DEAKTIVIERT · nicht in Vorschau/PDF' : 'Fester Berichtseintrag') : entry.missing ? `FEHLT: ${entry.sourcePath}` : entry.ignored ? `IGNORIERT · ${entry.sourcePath || ''}` : entry.type==='heading'&&entry.include===false ? 'DEAKTIVIERT · gesamter Kapitelzweig bleibt erhalten' : inheritedInactive ? `DURCH ÜBERGEORDNETES KAPITEL DEAKTIVIERT · eigener Zustand bleibt ${entry.include===false?'aus':'an'}` : entry.include === false ? `VERFÜGBAR · ${entry.sourcePath || 'nicht im Bericht'}` : (entry.sourcePath || (entry.type === 'heading' ? 'Kapitel' : 'Textseite')))}</small>
      </span>
      <span class="entry-level">E${entry.level || 1}</span>`;
    const chevron = row.querySelector('.tree-chevron');
    if (canCollapse) chevron.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); toggleHeadingCollapsed(entry.id); });
    const dragHandle = row.querySelector('.drag-handle');
    dragHandle.draggable = false;
    dragHandle.setAttribute('aria-label', entry.fixed ? 'Geschützter Berichtseintrag' : 'Zum Verschieben ziehen');
    dragHandle.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();});
    const toggle = row.querySelector('.source-toggle');
    if(headingState?.indeterminate){toggle.indeterminate=true;toggle.setAttribute('aria-checked','mixed');toggle.title='Kapitel aktiv; untergeordnete Objekte haben gemischte Aktivzustände';}
    toggle.addEventListener('click', event => event.stopPropagation());
    toggle.addEventListener('change', event => changeStructureCheckbox(entry,event.target.checked));
    row.addEventListener('click', event => {
      if (performance.now() < suppressEntryClickUntil || event.detail > 1) return;
      if(event.ctrlKey||event.metaKey||event.shiftKey){if(entryClickTimer){clearTimeout(entryClickTimer);entryClickTimer=0;}selectEntry(entry.id,event);return;}
      if(!shouldNavigateStructureClick(event))return;
      const clickIntent={ctrlKey:false,metaKey:false,shiftKey:false,detail:1,target:null};
      if(entryClickTimer)clearTimeout(entryClickTimer);
      entryClickTimer=setTimeout(()=>{entryClickTimer=0;if(performance.now()<suppressEntryClickUntil)return;selectEntry(entry.id,clickIntent);if(formatBrushState.active){applyActiveFormatBrush([entry]);return;}navigateStructureEntryPreview(entry.id).catch(error=>showError('Vorschau-Navigation fehlgeschlagen',error));},180);
    });
    row.addEventListener('dblclick', event => {
      if (performance.now() < suppressEntryClickUntil) return;
      if(entryClickTimer){clearTimeout(entryClickTimer);entryClickTimer=0;}
      event.preventDefault();event.stopPropagation();
      handleEntryDoubleClick(entry);
    });
    row.addEventListener('contextmenu',event=>{
      event.preventDefault();
      if(entry.type!=='file'){hideSourceContextMenu();return;}
      preserveSelectionForContext(entry);
      showSourceContextMenu(entry,event.clientX,event.clientY);
    });
    bindPointerSortRow(row,entry,list);
    list.appendChild(row);
  }
  renderRevisionColorLegend(visibleEntries);
  const selection = [...selectedIds].map(structureEntryById).filter(Boolean);
  $('removeBtn').disabled = selection.length === 0 || selection.every(entry => entry.fixed);
  $('ignoreBtn').disabled = !selection.some(entry => entry.type === 'file');
  renderInspector();
  renderFormatBrushUi();
}

function reorderEntry(sourceId, targetId, mode = 'before', selection = selectedIds) {
  const result = moveEntriesForDrop(config.entries, selection, sourceId, targetId, mode);
  if (!result) return false;
  config.entries = result.entries;
  selectedIds = new Set(result.movedIds);
  selectedId = result.movedIds.includes(sourceId) ? sourceId : result.rootIds[0] || result.movedIds[0] || null;
  lastSelectedId = selectedId;
  renderEntries();
  invalidatePreview(`${result.movedIds.length > 1 ? 'Elementgruppe' : 'Element'} ${result.mode === 'inside' ? 'in Kapitel' : result.mode === 'after' ? 'nach Ziel' : 'vor Ziel'} verschoben – Vorschau aktualisieren`);
  scheduleSave(0);
  return true;
}

function adjacentMovePlan(direction) {
  const sourceId=selectedId&&config.entries.some(entry=>entry.id===selectedId)?selectedId:[...selectedIds].find(id=>config.entries.some(entry=>entry.id===id));
  if(!sourceId)return null;
  const info=entryIdsForMove(config.entries,selectedIds,sourceId);if(!info.roots.length)return null;
  const rootLevel=Math.max(1,Number(config.entries[info.roots[0]].level)||1);
  if(direction<0){
    for(let index=Math.min(...info.roots)-1;index>=0;index--){const level=Math.max(1,Number(config.entries[index].level)||1);if(level<rootLevel)return null;if(level===rootLevel&&!info.movingIndices.has(index))return{sourceId,targetId:config.entries[index].id,mode:'before'};}
  }else{
    for(let index=Math.max(...info.movingIndices)+1;index<config.entries.length;index++){const level=Math.max(1,Number(config.entries[index].level)||1);if(level<rootLevel)return null;if(level===rootLevel&&!info.movingIndices.has(index))return{sourceId,targetId:config.entries[index].id,mode:'after'};}
  }
  return null;
}

function moveSelectionStep(direction) {
  const plan=adjacentMovePlan(direction);if(!plan)return false;
  return reorderEntry(plan.sourceId,plan.targetId,plan.mode,selectedIds);
}

function selectionAfterClick(visibleIds,currentIds,currentFocus,anchor,id,event={}) {
  const next=new Set(currentIds||[]),toggle=Boolean(event.ctrlKey||event.metaKey),shift=Boolean(event.shiftKey),validAnchor=anchor&&visibleIds.includes(anchor);
  let nextAnchor=anchor,nextFocus=currentFocus;
  if(shift&&validAnchor&&visibleIds.includes(id)){
    const start=visibleIds.indexOf(anchor),end=visibleIds.indexOf(id),range=visibleIds.slice(Math.min(start,end),Math.max(start,end)+1);
    if(!toggle)next.clear();range.forEach(value=>next.add(value));nextFocus=id;
  }else if(toggle){
    if(next.has(id))next.delete(id);else next.add(id);nextFocus=next.has(id)?id:(next.has(currentFocus)?currentFocus:[...next].at(-1)||null);nextAnchor=id;
  }else{next.clear();next.add(id);nextFocus=id;nextAnchor=id;}
  return {selectedIds:next,selectedId:nextFocus,lastSelectedId:nextAnchor};
}

function applySelectionState(state,rerender=true){selectedIds=new Set(state.selectedIds||[]);selectedId=state.selectedId||null;lastSelectedId=state.lastSelectedId||null;if(rerender)renderEntries();return state;}

function selectEntry(id,event={},visibleIds=null,rerender=true) {
  const ids=visibleIds||[...$('entryList').querySelectorAll('.entry')].map(row=>row.dataset.id);selectionSubpathLabel='';
  return applySelectionState(selectionAfterClick(ids,selectedIds,selectedId,lastSelectedId,id,event),rerender);
}

function selectAllVisibleMovable(list=$('entryList'),rerender=true){
  const ids=[...list.querySelectorAll('.entry')].map(row=>row.dataset.id).filter(id=>structureEntryById(id)?.fixed!==true);
  if(!ids.length)return applySelectionState({selectedIds:new Set(),selectedId:null,lastSelectedId:null},rerender);
  return applySelectionState({selectedIds:new Set(ids),selectedId:ids[0],lastSelectedId:ids.at(-1)},rerender);
}

function handleStructureKeyboardShortcut(event,list=$('entryList'),rerender=true){
  const activeElement=document.activeElement||event.target,tag=activeElement?.tagName;
  if(!(event.ctrlKey||event.metaKey)||event.key.toLowerCase()!=='a'||tag==='TEXTAREA'||tag==='SELECT'||(tag==='INPUT'&&activeElement.type!=='checkbox'))return false;
  event.preventDefault?.();selectAllVisibleMovable(list,rerender);if(rerender)setStatus(`${selectedIds.size} verschiebbare Elemente der aktuellen Liste ausgewählt`);return true;
}

function selectedEntry() {
  return structureEntryById(selectedId);
}

function selectedEntries() {
  return [...selectedIds].map(structureEntryById).filter(Boolean);
}

const FORMAT_BRUSH_LAYOUT_KEYS=['layoutMode','paperSize','customWidthMm','customHeightMm','orientation','itemsPerPage','arrangement','newPage','position','fit','fullWidth','widthMode','widthPercent','widthMm','heightMode','heightPercent','heightMm','horizontalAlign','flowPlacement','multiPageMode','scaleMode','originalOverflow','marginMm','gapMm','horizontalGapMm','verticalGapMm','objectMarginTopMm','objectMarginBottomMm','objectMarginLeftMm','objectMarginRightMm','pageBreakAfter'];
const FORMAT_BRUSH_FRAME_KEYS=['frameEnabled','frameThicknessMm','frameColor'];
const FORMAT_BRUSH_CROP_KEYS=['cropUnit','cropLeft','cropRight','cropTop','cropBottom'];
const FORMAT_BRUSH_GROUP_LABELS={layout:'Layout',frame:'Rahmen',headerFooter:'Kopf/Fuß',titleToc:'Titel/TOC',pageNumbering:'Seitennummerierung',crop:'Bildbeschnitt'};
const FORMAT_BRUSH_IMAGE_TYPES=new Set(['png','jpg','jpeg','bmp','tif','tiff']);

function cloneBrushValue(value){return value===undefined?undefined:JSON.parse(JSON.stringify(value));}
function brushLayoutCompatible(entry){return Boolean(entry&&!['heading','frontmatter'].includes(entry.type));}
function brushIdentityCompatible(entry){return Boolean(entry&&entry.type!=='frontmatter');}
function brushImageCompatible(entry){return Boolean(entry?.type==='file'&&FORMAT_BRUSH_IMAGE_TYPES.has(String(entry.fileType||'').toLowerCase()));}
function pickBrushLayout(layout,keys){const result={};for(const key of keys)if(Object.prototype.hasOwnProperty.call(layout||{},key))result[key]=cloneBrushValue(layout[key]);return result;}

function captureFormatBrushPayload(source,groups){
  const selected=new Set(groups||[]),layout=source?.layout||{};
  return {
    sourceId:source?.id||'',sourceTitle:source?.title||'Ohne Titel',sourceLayoutCompatible:brushLayoutCompatible(source),sourceIdentityCompatible:brushIdentityCompatible(source),sourceImageCompatible:brushImageCompatible(source),
    groups:[...selected],
    layout:selected.has('layout')?pickBrushLayout(layout,FORMAT_BRUSH_LAYOUT_KEYS):null,
    frame:selected.has('frame')?pickBrushLayout(layout,FORMAT_BRUSH_FRAME_KEYS):null,
    crop:selected.has('crop')?pickBrushLayout(layout,FORMAT_BRUSH_CROP_KEYS):null,
    headerFooter:selected.has('headerFooter')?cloneBrushValue(source?.headerFooterOverride):undefined,
    titleToc:selected.has('titleToc')?{showTitle:source?.showTitle!==false,toc:source?.toc!==false}:null,
    pageNumbering:selected.has('pageNumbering')?cloneBrushValue(source?.pageNumbering):undefined
  };
}

function snapshotFormatBrushTarget(entry){
  const own=key=>Object.prototype.hasOwnProperty.call(entry,key);
  return {id:entry.id,layoutOwn:own('layout'),layout:cloneBrushValue(entry.layout),headerFooterOwn:own('headerFooterOverride'),headerFooterOverride:cloneBrushValue(entry.headerFooterOverride),showTitleOwn:own('showTitle'),showTitle:entry.showTitle,tocOwn:own('toc'),toc:entry.toc,pageNumberingOwn:own('pageNumbering'),pageNumbering:cloneBrushValue(entry.pageNumbering)};
}

function restoreFormatBrushSnapshot(snapshot){
  const entry=structureEntryById(snapshot.id);if(!entry)return false;
  const restore=(key,own,value)=>{if(own)entry[key]=cloneBrushValue(value);else delete entry[key];};
  restore('layout',snapshot.layoutOwn,snapshot.layout);restore('headerFooterOverride',snapshot.headerFooterOwn,snapshot.headerFooterOverride);restore('showTitle',snapshot.showTitleOwn,snapshot.showTitle);restore('toc',snapshot.tocOwn,snapshot.toc);restore('pageNumbering',snapshot.pageNumberingOwn,snapshot.pageNumbering);return true;
}

function copyBrushLayoutKeys(target,payload,keys){
  target.layout||={};
  for(const key of keys){if(Object.prototype.hasOwnProperty.call(payload||{},key))target.layout[key]=cloneBrushValue(payload[key]);else delete target.layout[key];}
  if(!Object.keys(target.layout).length)delete target.layout;
}

function applyFormatBrushPayload(payload,targets){
  const changed=[],snapshots=[],skipped=[];
  for(const target of targets||[]){
    if(!target||target.id===payload.sourceId){skipped.push({id:target?.id||'',reason:'Quelle'});continue;}
    const snapshot=snapshotFormatBrushTarget(target),applied=[],incompatible=[];
    for(const group of payload.groups){
      if(group==='layout'||group==='frame'){
        if(!payload.sourceLayoutCompatible||!brushLayoutCompatible(target)){incompatible.push(FORMAT_BRUSH_GROUP_LABELS[group]);continue;}
        copyBrushLayoutKeys(target,payload[group],group==='layout'?FORMAT_BRUSH_LAYOUT_KEYS:FORMAT_BRUSH_FRAME_KEYS);applied.push(FORMAT_BRUSH_GROUP_LABELS[group]);continue;
      }
      if(group==='headerFooter'){
        if(!payload.sourceLayoutCompatible||!brushLayoutCompatible(target)){incompatible.push(FORMAT_BRUSH_GROUP_LABELS[group]);continue;}
        if(payload.headerFooter===undefined)delete target.headerFooterOverride;else target.headerFooterOverride=cloneBrushValue(payload.headerFooter);applied.push(FORMAT_BRUSH_GROUP_LABELS[group]);continue;
      }
      if(group==='titleToc'){
        if(!payload.sourceIdentityCompatible||!brushIdentityCompatible(target)){incompatible.push(FORMAT_BRUSH_GROUP_LABELS[group]);continue;}
        target.showTitle=payload.titleToc.showTitle;target.toc=payload.titleToc.toc;applied.push(FORMAT_BRUSH_GROUP_LABELS[group]);continue;
      }
      if(group==='pageNumbering'){
        if(!payload.sourceIdentityCompatible||!brushIdentityCompatible(target)){incompatible.push(FORMAT_BRUSH_GROUP_LABELS[group]);continue;}
        if(payload.pageNumbering===undefined)delete target.pageNumbering;else target.pageNumbering=cloneBrushValue(payload.pageNumbering);applied.push(FORMAT_BRUSH_GROUP_LABELS[group]);continue;
      }
      if(group==='crop'){
        if(!payload.sourceImageCompatible||!brushImageCompatible(target)){incompatible.push(FORMAT_BRUSH_GROUP_LABELS[group]);continue;}
        copyBrushLayoutKeys(target,payload.crop,FORMAT_BRUSH_CROP_KEYS);applied.push(FORMAT_BRUSH_GROUP_LABELS[group]);
      }
    }
    if(applied.length){snapshots.push(snapshot);changed.push({id:target.id,title:target.title||target.id,groups:applied});}
    if(incompatible.length)skipped.push({id:target.id,title:target.title||target.id,reason:`nicht kompatibel: ${[...new Set(incompatible)].join(', ')}`});
  }
  return {changed,snapshots,skipped};
}

function formatBrushTargetSelection(){return selectedEntries().filter(entry=>entry.id!==formatBrushState.sourceId);}
function renderFormatBrushUi(){
  const source=structureEntryById(formatBrushState.sourceId),targets=formatBrushTargetSelection(),visible=formatBrushState.active||Boolean(formatBrushState.lastUndo);
  $('formatBrushActiveBar')?.classList.toggle('hidden',!visible);
  if($('formatBrushBtn'))$('formatBrushBtn').disabled=!brushIdentityCompatible(selectedEntry())||revisionViewMode==='history'||Boolean(config?.revision?.viewingRevision);
  if(!visible)return;
  const groups=[...formatBrushState.groups].map(key=>FORMAT_BRUSH_GROUP_LABELS[key]).join(', ');
  $('formatBrushActiveText').textContent=formatBrushState.active?`Pinsel aktiv · Quelle: ${source?.title||formatBrushState.payload?.sourceTitle||'—'} · ${groups} · Ziel anklicken oder Mehrfachauswahl anwenden`:`Pinsel beendet · letzte Übertragung kann rückgängig gemacht werden`;
  $('formatBrushApplyBtn').disabled=!formatBrushState.active||!targets.length;
  $('formatBrushUndoBtn').disabled=!formatBrushState.lastUndo?.length;
  $('formatBrushCancelBtn').textContent=formatBrushState.active?'Abbrechen':'Schließen';
}

function openFormatBrushModal(){
  if(busy||revisionViewMode==='history'||config?.revision?.viewingRevision){setStatus('Eigenschaften können im historischen/gesperrten Stand nicht übertragen werden','warning');return;}
  const source=selectedEntry();if(!brushIdentityCompatible(source)){setStatus('Bitte zuerst ein Quellen-/Berichtsobjekt als Pinselquelle auswählen','warning');return;}
  formatBrushState.sourceId=source.id;$('formatBrushSourceLabel').textContent=`Quelle: ${source.title||'Ohne Titel'}`;$('formatBrushAll').checked=false;
  document.querySelectorAll('[data-format-brush-group]').forEach(input=>{input.checked=['layout','frame','headerFooter'].includes(input.dataset.formatBrushGroup);});
  $('formatBrushModal').classList.remove('hidden');
}
function closeFormatBrushModal(){$('formatBrushModal').classList.add('hidden');}
function activateFormatBrush(){
  const source=structureEntryById(formatBrushState.sourceId),groups=new Set([...document.querySelectorAll('[data-format-brush-group]:checked')].map(input=>input.dataset.formatBrushGroup));
  if(!source||!groups.size){setStatus('Mindestens eine Eigenschaftsgruppe auswählen','warning');return;}
  formatBrushState={sourceId:source.id,groups,payload:captureFormatBrushPayload(source,groups),active:true,lastUndo:null,lastSummary:null};closeFormatBrushModal();renderEntries();setStatus(`Eigenschaftspinsel aktiviert: ${source.title||'Ohne Titel'}`);
}
function cancelFormatBrush(clearUndo=false){formatBrushState.active=false;if(clearUndo)formatBrushState.lastUndo=null;renderFormatBrushUi();setStatus('Eigenschaftspinsel abgebrochen');}
function applyActiveFormatBrush(targets=formatBrushTargetSelection()){
  if(busy||revisionViewMode==='history'||config?.revision?.viewingRevision){setStatus('Eigenschaften können im historischen/gesperrten Stand nicht übertragen werden','warning');return {changed:[],snapshots:[],skipped:[]};}
  if(!formatBrushState.active||!formatBrushState.payload)return {changed:[],snapshots:[],skipped:[]};
  const result=applyFormatBrushPayload(formatBrushState.payload,targets);formatBrushState.lastUndo=result.snapshots;formatBrushState.lastSummary=result;
  if(result.changed.length){invalidatePreview(`Darstellungseigenschaften auf ${result.changed.length} Objekt${result.changed.length===1?'':'e'} übertragen – F5 aktualisiert die Vorschau`);renderEntries();scheduleSave(0);}
  else renderFormatBrushUi();
  const skipText=result.skipped.length?` · ${result.skipped.length} inkompatible/ausgelassene Zuordnung${result.skipped.length===1?'':'en'}`:'';
  setStatus(result.changed.length?`${result.changed.length} Zielobjekt${result.changed.length===1?'':'e'} aktualisiert${skipText}`:`Keine kompatiblen Eigenschaften übertragen${skipText}`,result.changed.length?'ok':'warning');return result;
}
function undoFormatBrush(){
  if(busy||revisionViewMode==='history'||config?.revision?.viewingRevision){setStatus('Rückgängig ist im historischen/gesperrten Stand nicht möglich','warning');return;}
  const snapshots=formatBrushState.lastUndo||[];let restored=0;for(const snapshot of snapshots)if(restoreFormatBrushSnapshot(snapshot))restored++;
  formatBrushState.lastUndo=null;formatBrushState.lastSummary=null;if(restored){invalidatePreview(`Eigenschaftsübertragung für ${restored} Objekt${restored===1?'':'e'} rückgängig gemacht`);renderEntries();scheduleSave(0);setStatus('Eigenschaftsübertragung rückgängig gemacht');}else renderFormatBrushUi();
}

function commonValue(entries, getter) {
  if (!entries.length) return { mixed: false, value: undefined };
  const first = getter(entries[0]);
  return entries.every(entry => Object.is(getter(entry), first))
    ? { mixed: false, value: first }
    : { mixed: true, value: undefined };
}

function setTriState(element, entries, getter) {
  const state = commonValue(entries, getter);
  element.indeterminate = state.mixed;
  element.checked = state.mixed ? false : Boolean(state.value);
  element.title = state.mixed ? 'Gemischt – Änderung wird auf alle ausgewählten Elemente angewendet' : '';
}

function setSelectState(element, entries, getter, fallback = 'inherit') {
  let mixedOption = element.querySelector('option[value="__mixed"]');
  const state = commonValue(entries, entry => getter(entry) ?? fallback);
  if (state.mixed) {
    if (!mixedOption) {
      mixedOption = document.createElement('option');
      mixedOption.value = '__mixed';
      mixedOption.textContent = '— Gemischt —';
      element.prepend(mixedOption);
    }
    element.value = '__mixed';
  } else {
    if (mixedOption) mixedOption.remove();
    element.value = String(state.value ?? fallback);
  }
}

function setInputState(element, entries, getter) {
  const state = commonValue(entries, getter);
  element.value = state.mixed || state.value === undefined || state.value === null ? '' : state.value;
  element.placeholder = state.mixed ? 'Gemischt' : 'Standard';
}

function entryHeaderFooterMode(entry) {
  return entry?.headerFooterOverride?.mode === 'individual' ? 'individual' : 'inherit';
}

function entryHeaderFooterEnabled(entry, area) {
  const key = area === 'header' ? 'headerEnabled' : 'footerEnabled';
  if (entryHeaderFooterMode(entry) === 'individual' && entry.headerFooterOverride?.[key] !== undefined) return entry.headerFooterOverride[key] === true;
  return config.headerFooter?.[area]?.enabled === true;
}

function applyEntryHeaderFooterMode(entries, mode) {
  for (const entry of entries) {
    if (mode === 'individual') {
      const previous = entry.headerFooterOverride || {};
      entry.headerFooterOverride = {
        mode: 'individual',
        headerEnabled: previous.headerEnabled === undefined ? config.headerFooter?.header?.enabled === true : previous.headerEnabled === true,
        footerEnabled: previous.footerEnabled === undefined ? config.headerFooter?.footer?.enabled === true : previous.footerEnabled === true
      };
    } else delete entry.headerFooterOverride;
  }
}

function applyEntryHeaderFooterEnabled(entries, area, enabled) {
  const key = area === 'header' ? 'headerEnabled' : 'footerEnabled';
  for (const entry of entries) {
    entry.headerFooterOverride ||= {
      mode: 'individual',
      headerEnabled: config.headerFooter?.header?.enabled === true,
      footerEnabled: config.headerFooter?.footer?.enabled === true
    };
    entry.headerFooterOverride.mode = 'individual';
    entry.headerFooterOverride[key] = enabled === true;
  }
}

function pageSelectionMode(entry) {
  return entry?.pageSelection?.mode === 'range' ? 'range' : 'all';
}

function pageSelectionValues(entry) {
  const total = Math.max(0, Math.trunc(Number(entry?.sourcePageCount) || 0));
  const rawFrom = entry?.pageSelection?.from;
  const from = rawFrom === undefined || rawFrom === null || rawFrom === '' ? 1 : Math.trunc(Number(rawFrom));
  const rawTo = entry?.pageSelection?.to;
  const to = rawTo === undefined || rawTo === null || rawTo === '' ? (total || from) : Math.trunc(Number(rawTo));
  return { total, from, to };
}

function applyPageSelectionMode(entries, mode) {
  for (const entry of entries) {
    entry.pageSelection ||= {};
    entry.pageSelection.mode = mode === 'range' ? 'range' : 'all';
    if (entry.pageSelection.from === undefined) entry.pageSelection.from = 1;
    if (entry.pageSelection.to === undefined || entry.pageSelection.to === null || entry.pageSelection.to === '') entry.pageSelection.to = Math.max(1, Math.trunc(Number(entry.sourcePageCount) || 1));
  }
}

function validatePageSelection(entry, markInputs = true) {
  const validation = $('entryPageSelectionValidation');
  if (!entry || pageSelectionMode(entry) !== 'range') {
    if (validation) { validation.textContent = ''; validation.classList.add('hidden'); }
    if (markInputs) { $('entryPageFrom').classList.remove('invalid'); $('entryPageTo').classList.remove('invalid'); }
    return true;
  }
  const { total, from, to } = pageSelectionValues(entry);
  let message = '';
  if (!Number.isInteger(from) || from < 1) message = '„Von Seite“ muss mindestens 1 sein.';
  else if (!Number.isInteger(to) || to < 1) message = '„Bis Seite“ muss mindestens 1 sein.';
  else if (from > to) message = '„Von Seite“ darf nicht größer als „Bis Seite“ sein.';
  else if (total && to > total) message = `„Bis Seite“ darf die Gesamtseitenzahl ${total} nicht überschreiten.`;
  if (validation) { validation.textContent = message; validation.classList.toggle('hidden', !message); }
  if (markInputs) {
    $('entryPageFrom').classList.toggle('invalid', Boolean(message));
    $('entryPageTo').classList.toggle('invalid', Boolean(message));
  }
  return !message;
}

function entryPageNumberingScope(entry){return ['inherit','global','individual'].includes(entry?.pageNumbering?.scope)?entry.pageNumbering.scope:'inherit';}

function applyEntryPageNumberingScope(entries,scope){
  for(const entry of entries){
    if(scope==='inherit'){if(entry.pageNumbering)entry.pageNumbering={...entry.pageNumbering,scope:'inherit'};else entry.pageNumbering={scope:'inherit'};continue;}
    if(scope==='global'){entry.pageNumbering={...(entry.pageNumbering||{}),scope:'global'};continue;}
    const effective=effectivePageNumberingForEntry(entry).settings;
    entry.pageNumbering={...normalizePageNumberingSettings(entry.pageNumbering?.scope==='individual'?entry.pageNumbering:effective,config.pageNumbering),scope:'individual',inheritToChildren:entry.pageNumbering?.inheritToChildren!==false};
  }
}

function updateEntryPageNumbering(entries,key,value){
  for(const entry of entries){
    if(entryPageNumberingScope(entry)!=='individual')applyEntryPageNumberingScope([entry],'individual');
    entry.pageNumbering[key]=key==='startValue'?Math.max(1,Math.min(999999,Math.trunc(Number(value)||1))):value;
  }
}

function renderTextLivePreview() {
  const entry = selectedEntry();
  const preview = $('entryTextLivePreview');
  if (!entry || entry.type !== 'comment' || !window.DocdesignRichText) { preview.innerHTML = ''; return; }
  const mode = entry.textMode || 'text';
  document.querySelectorAll('[data-text-mode]').forEach(button=>button.classList.toggle('active',button.dataset.textMode===mode));
  $('entryTextGbdStyleWrap').classList.toggle('hidden',mode==='latex');
  preview.classList.toggle('hidden',mode==='latex');
  $('entryLatexPreview').classList.toggle('hidden',mode!=='latex');
  if(mode==='latex'){
    if(!$('entryLatexPreview').src)$('textRenderStatus').textContent='LaTeX-Code ist gespeichert. „Vorschau / Aktualisieren“ kompiliert ihn lokal und offline.';
    return;
  }
  preview.classList.toggle('gbd-style', entry.textUseGbdStyle !== false);
  preview.classList.toggle('custom-style', entry.textUseGbdStyle === false);
  preview.innerHTML = window.DocdesignRichText.sourceToHtml(entry.text || '', mode);
  const typography=config.typography||{};
  preview.style.fontFamily=typography.fontFamily||'Arial';preview.style.fontSize=`${Number(typography.fontSize)||10}pt`;preview.style.fontStyle=typography.fontStyle==='italic'?'italic':'normal';preview.style.fontWeight=typography.fontStyle==='bold'?'700':'400';preview.style.color=typography.color||'#121212';preview.style.lineHeight=String(typography.lineHeight||1.36);
  preview.querySelectorAll('a').forEach(link => link.addEventListener('click', event => event.preventDefault()));
  $('textRenderError').classList.add('hidden');
}

async function updateTextPreview() {
  const entry=selectedEntry();if(!entry||entry.type!=='comment')return;
  if((entry.textMode||'text')!=='latex'){renderTextLivePreview();$('textRenderStatus').textContent='Lokale Vorschau aktualisiert. F5 aktualisiert die vollständige PDF-Vorschau.';return;}
  const status=$('textRenderStatus'),errorBox=$('textRenderError'),frame=$('entryLatexPreview');
  errorBox.classList.add('hidden');status.textContent='LaTeX wird lokal und ohne Netzwerkzugriff kompiliert …';$('updateTextPreviewBtn').disabled=true;
  try{
    const result=await window.statik.renderLatex({code:entry.text||'',options:{profile:'Docdesign-LaTeX-1.0',paper:'A4'}});
    if(latexPreviewUrl)URL.revokeObjectURL(latexPreviewUrl);latexPreviewUrl=URL.createObjectURL(new Blob([result.bytes],{type:'application/pdf'}));frame.src=latexPreviewUrl;frame.classList.remove('hidden');
    latexCapabilities=result.capabilities||latexCapabilities;status.textContent=`${result.cacheHit?'Cache verwendet':'Neu kompiliert'} · ${result.engine} · ${result.profileVersion}`;renderLatexCapabilities(latexCapabilities);
  }catch(error){frame.removeAttribute('src');errorBox.textContent=error.message||String(error);errorBox.classList.remove('hidden');status.textContent='LaTeX-Kompilierung fehlgeschlagen.';}
  finally{$('updateTextPreviewBtn').disabled=false;}
}

function packageStatusClass(status){return status==='fully'?'fully':status==='partial'?'partial':status==='not-supported'?'unsupported':'untested';}
function renderLatexCapabilities(capabilities){
  const packages=['amsmath','amssymb','mathtools','physics','siunitx','xcolor','graphicx','tikz','pgfplots'],tbody=$('latexPackageStatus');
  tbody.innerHTML=packages.map(name=>{const item=capabilities?.packages?.[name]||{status:'not-tested',label:'Nicht getestet',detail:'Laufzeitprüfung noch nicht ausgeführt.'};return`<tr><td><code>${name}</code></td><td><span class="support-status ${packageStatusClass(item.status)}">${escapeHtml(item.label||item.status)}</span></td><td>${escapeHtml(item.detail||'')}</td></tr>`;}).join('');
  const available=capabilities?.engineAvailable===true,tested=capabilities?.tested===true,profileOk=capabilities?.profileStatus==='fully';
  $('latexEngineStatus').textContent=available?`Engine: ${capabilities.engine} · ${capabilities.engineVersion||''} · offline / Shell-Escape deaktiviert${tested?` · ${capabilities.profileDiagnostic||''}`:''}`:'Keine lokale pdflatex-/lualatex-Engine gefunden.';
  const overall=$('latexOverallStatus');overall.className=`support-status ${profileOk?'fully':available&&tested?'unsupported':'untested'}`;overall.textContent=profileOk?'Laufzeitgetestet':available&&tested?'Nicht unterstützt':'Nicht getestet';
}

async function openCompatibilityReference(){
  $('compatibilityModal').classList.remove('hidden');
  try{latexCapabilities=await window.statik.getLatexCapabilities(false);renderLatexCapabilities(latexCapabilities);}catch(error){$('latexEngineStatus').textContent=error.message||String(error);renderLatexCapabilities(null);}
}
function closeCompatibilityReference(){$('compatibilityModal').classList.add('hidden');}
async function testLatexProfile(){
  $('testLatexProfileBtn').disabled=true;$('latexEngineStatus').textContent='Pakete werden mit der lokalen Engine geprüft …';
  try{latexCapabilities=await window.statik.getLatexCapabilities(true);renderLatexCapabilities(latexCapabilities);}catch(error){$('latexEngineStatus').textContent=error.message||String(error);}finally{$('testLatexProfileBtn').disabled=false;}
}
function buildCompatibilityPrompt(){
  const mode=selectedEntry()?.type==='comment'?(selectedEntry().textMode||'text'):'latex';
  if(mode==='text')return 'Erzeuge ausschließlich Klartext kompatibel mit Docdesign 5.3.4. Verwende normale Absätze und Zeilenumbrüche, keine Markdown-/HTML-/LaTeX-Syntax. Gib nur den einzufügenden Text ohne Erklärung oder Codezaun aus.';
  if(mode==='markdown')return 'Erzeuge ausschließlich Markdown kompatibel mit Docdesign 5.3.4. Erlaubt: Überschriften # bis ######, **fett**, *kursiv*, einfache ungeordnete/geordnete Listen, einfache Tabellen, Blockzitate, Trennlinien, Inline-Code, ```Codeblöcke``` sowie HTTP(S)-, mailto:- und Ankerlinks. Nicht verwenden: Bilder, Fußnoten, Aufgabenlisten, eingebettetes HTML, $-Mathematik oder Plugins. Gib nur den einzufügenden Markdown-Code ohne Erklärung aus.';
  if(mode==='html')return 'Erzeuge ausschließlich sicheres HTML kompatibel mit Docdesign 5.3.4. Erlaubt: H1-H6, P, DIV, SPAN, STRONG/B, EM/I, U, S, UL/OL/LI, TABLE/THEAD/TBODY/TFOOT/TR/TH/TD, A, HR, PRE, CODE, BLOCKQUOTE, BR und IMG. Bilder nur als PNG/JPEG unter assets/… oder passende Data-URI. Keine Scripts, Eventhandler, iframes, Formulare, Netzwerkressourcen, SVG, MathML oder aktive Inhalte. CSS nur für Farbe/Hintergrund/Rahmen/Abstand/Ausrichtung/Schriftgröße/-gewicht/-stil/Textdekoration/Zeilenhöhe/Tabellen. Gib nur den HTML-Code ohne Erklärung aus.';
  const supported=Object.entries(latexCapabilities?.packages||{}).filter(([,value])=>value.status==='fully').map(([name])=>name);
  const unavailable=Object.entries(latexCapabilities?.packages||{}).filter(([,value])=>value.status!=='fully').map(([name])=>name);
  return `Erzeuge ausschließlich Code kompatibel mit Docdesign 5.3.4 / Docdesign-LaTeX-1.0. Ausgabe nur als LaTeX-Dokumentinhalt, ohne Markdown-Erklärung, ohne \\documentclass, \\begin{document}, \\end{document}, \\usepackage, \\input, \\include oder Shell-Aufrufe. Lokal laufzeitgetestete Pakete: ${supported.length?supported.join(', '):'keine – zuerst Laufzeitprofil prüfen'}. Nicht verwenden bzw. nicht getestet: ${unavailable.join(', ')||'keine'}. Für Grafiken nur TikZ verwenden, wenn tikz als vollständig getestet markiert ist. Lokale Bilder nur mit relativen Pfaden assets/datei.png. Keine Netzwerkressourcen, Scripts oder externen Programme. Liefere kompilierbaren Inhalt für die vorhandene Präambel.`;
}
async function copyCompatibilityPrompt(){
  const text=buildCompatibilityPrompt();try{await navigator.clipboard.writeText(text);$('compatibilityCopyStatus').textContent='Versionsgebundenes KI-Kompatibilitätsprofil wurde kopiert.';}catch{const area=document.createElement('textarea');area.value=text;document.body.appendChild(area);area.select();document.execCommand('copy');area.remove();$('compatibilityCopyStatus').textContent='KI-Kompatibilitätsprofil wurde kopiert.';}
}

function renderSourceTocBookmarkCatalog(entry) {
  const container=$('sourceTocBookmarkCatalog');
  if(!container)return;
  if(!entry){container.innerHTML='<div class="hint compact">Ein einzelnes PDF-/Word-Dokument auswählen, um Quell-Lesezeichen einzeln zu steuern.</div>';return;}
  const catalog=Array.isArray(entry.sourceBookmarkCatalog)?entry.sourceBookmarkCatalog:[];
  if(!catalog.length){container.innerHTML='<div class="hint compact">Nach der nächsten Vorschau werden die erkannten Quell-Lesezeichen hier einzeln auswählbar.</div>';return;}
  const excluded=new Set(entry.excludedSourceTocBookmarkIds||[]);
  container.innerHTML=catalog.map(item=>`<label class="source-toc-bookmark-row" style="padding-left:${6+Math.min(8,Math.max(0,Number(item.level||1)-1))*13}px"><input type="checkbox" data-bookmark-id="${escapeHtml(item.bookmarkId)}" ${excluded.has(item.bookmarkId)?'':'checked'}><span title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</span><small>S. ${Number(item.sourcePage)||1}</small></label>`).join('');
  container.querySelectorAll('input[data-bookmark-id]').forEach(input=>input.addEventListener('change',event=>{
    const id=event.target.dataset.bookmarkId;const values=new Set(entry.excludedSourceTocBookmarkIds||[]);
    if(event.target.checked)values.delete(id);else values.add(id);
    entry.excludedSourceTocBookmarkIds=[...values];
    invalidatePreview('Quell-Lesezeichen im Inhaltsverzeichnis geändert – Vorschau aktualisieren');scheduleSave();
  }));
}

function entryWidthPresetValue(entry){
  const layout=entry?.layout||{};
  if(!layout.widthMode&&!Object.prototype.hasOwnProperty.call(layout,'widthPercent')&&!layout.fullWidth)return'inherit';
  if(layout.widthMode==='fixed')return'fixed';
  const value=Number(layout.widthPercent??(layout.fullWidth?100:config.layoutDefaults.widthPercent??100));
  return[100,75,66,50,33,25].includes(value)?String(value):'custom';
}

function layoutEstimateText(entry){
  if(!entry)return'Geschätzte Größe: – · Platzierung: Vorschau mit F5 aktualisieren';
  const layout=entry.layout||{},defaults=config.layoutDefaults||{};
  const mode=(layout.layoutMode&&layout.layoutMode!=='inherit'?layout.layoutMode:defaults.layoutMode)||'legacy';
  if(mode!=='automatic')return`Layout: Legacy-Preset ${layout.itemsPerPage||defaults.itemsPerPage||1} · Platzierung: ${layout.position||'automatisch'}`;
  const widthMode=layout.widthMode||defaults.widthMode||'percent';
  const width=widthMode==='fixed'?`${Number(layout.widthMm??defaults.widthMm??100)} mm`:`${Number(layout.widthPercent??(layout.fullWidth?100:defaults.widthPercent??100))} %`;
  const heightMode=layout.heightMode&&layout.heightMode!=='inherit'?layout.heightMode:(defaults.heightMode||'content');
  const height=heightMode==='fixed'?`${Number(layout.heightMm??defaults.heightMm??100)} mm`:heightMode==='percent'?`${Number(layout.heightPercent??defaults.heightPercent??100)} %`:heightMode==='remaining'?'Resthöhe':'automatisch';
  const regions=(previewObjectMap||[]).filter(region=>(region.objectId||region.entryId)===entry.id).sort((a,b)=>a.finalPage-b.finalPage||(a.row||99)-(b.row||99));
  const first=regions[0];
  const placement=first?`Seite ${first.finalPage}${first.row?`, Zeile ${first.row}`:''}`:'Vorschau mit F5 aktualisieren';
  return`Geschätzte Größe: ${width} × ${height} · Platzierung: ${placement}`;
}

function renderInspector() {
  const entry = selectedEntry();
  const selection = selectedEntries();
  $('emptyInspector').classList.toggle('hidden', Boolean(entry));
  $('inspector').classList.toggle('hidden', !entry);
  if (!entry) return;

  const multiple = selection.length > 1;
  const sourceInfoText = multiple
    ? `${selection.length} Elemente ausgewählt · Änderungen gelten nur für die geänderte Eigenschaft`
    : entry.type === 'frontmatter'
    ? `${entry.title} · fester Berichtseintrag · Aktiv-Schalter steuert Vorschau, finale PDF und eigenes Lesezeichen`
    : entry.type === 'file'
    ? `${entry.fileType?.toUpperCase() || 'DATEI'} · ${entry.sourcePath}${entry.missing ? ' · DATEI FEHLT' : ''}`
    : entry.type === 'heading' ? 'Kapitel / Überschrift' : 'Eingefügte Textseite';
  $('sourceInfo').textContent=selectionSubpathLabel?`${sourceInfoText} · ${selectionSubpathLabel}`:sourceInfoText;
  const moveControls=$('entryMoveControls');
  moveControls.classList.toggle('hidden',selection.every(item=>item.fixed));
  $('moveEntryUpBtn').disabled=!adjacentMovePlan(-1);
  $('moveEntryDownBtn').disabled=!adjacentMovePlan(1);
  const oneWordSource = selection.length === 1 && selection[0].type === 'file' && ['doc','docx','docm'].includes(String(selection[0].fileType || '').toLowerCase());
  $('wordDiagnosticControls').classList.toggle('hidden', !oneWordSource);
  $('replaceSourceBtn').classList.toggle('hidden', selection.length !== 1 || selection[0].type !== 'file' || config.revision?.frozen);
  const applicable = selection.filter(item => !['heading','frontmatter'].includes(item.type));
  $('entryTitle').value = multiple ? '' : entry.title || '';
  $('entryTitle').placeholder = multiple ? 'Gemischt – Einzeltitel nur einzeln bearbeiten' : '';
  $('entryTitle').disabled = multiple || entry.type === 'frontmatter';
  const frontMatterOnly = selection.length > 0 && selection.every(item => item.type === 'frontmatter');
  $('entryTitleWrap').classList.toggle('hidden', frontMatterOnly);
  $('entryLevelWrap').classList.toggle('hidden', frontMatterOnly);
  $('entryTocWrap').classList.toggle('hidden', frontMatterOnly);
  setInputState($('entryLevel'), selection, item => item.level || 1);
  setTriState($('entryInclude'), selection, item => item.include !== false);
  setTriState($('entryIgnored'), selection.filter(item => item.type === 'file'), item => item.ignored === true);
  $('entryIgnoredWrap').classList.toggle('hidden', !selection.length || !selection.every(item => item.type === 'file'));
  const titleApplicable = selection.filter(item => item.type !== 'frontmatter');
  setTriState($('entryShowTitle'), titleApplicable, item => item.showTitle !== false);
  setTriState($('entryToc'), selection, item => item.toc !== false);
  const numberingEntries=selection.filter(item=>item.type!=='frontmatter'&&item.toc!==false);
  const numberingApplicable=numberingEntries.length>0&&numberingEntries.length===selection.length;
  $('outlineNumberingGroup').classList.toggle('hidden',!numberingApplicable);
  if(numberingApplicable){
    setSelectState($('entryNumberingMode'),numberingEntries,item=>item.numberingMode||'automatic','automatic');
    const assigned=window.DocdesignAssignOutlineNumbers(entriesForEffectiveReport(),config.output?.maxTocDepth||10);
    const single=numberingEntries.length===1?numberingEntries[0]:null;const state=single?assigned.byEntry.get(single.id):null;
    $('entryOutlineNumber').value=single?(single.numberingMode==='manual'?single.outlineNumber||'':state?.number||''):'';
    $('entryOutlineNumber').disabled=!single||single.numberingMode!=='manual';
    $('continueOutlineNumberingBtn').disabled=!single||single.numberingMode!=='manual';
    $('resetOutlineNumberingBtn').disabled=!single;
    const conflict=single&&assigned.conflicts.has(single.id);
    $('outlineNumberConflict').textContent=conflict?`Doppelte Gliederungsnummer „${state?.number||single.outlineNumber}“. Diese Nummer wird nur nach bewusster Bestätigung gespeichert.`:'';
    $('outlineNumberConflict').classList.toggle('hidden',!conflict);
  }
  const pageNumberingEntries=selection.filter(item=>item.type!=='frontmatter');
  const pageNumberingApplicable=pageNumberingEntries.length>0&&pageNumberingEntries.length===selection.length;
  $('entryPageNumberingGroup').classList.toggle('hidden',!pageNumberingApplicable);
  if(pageNumberingApplicable){
    setSelectState($('entryPageNumberingScope'),pageNumberingEntries,entryPageNumberingScope,'inherit');
    const scopeState=commonValue(pageNumberingEntries,entryPageNumberingScope),single=pageNumberingEntries.length===1?pageNumberingEntries[0]:null;
    const effective=single?effectivePageNumberingForEntry(single):null,individual=!scopeState.mixed&&scopeState.value==='individual';
    const values=single?(individual?normalizePageNumberingSettings(single.pageNumbering,config.pageNumbering):effective.settings):null;
    $('entryPageNumberingMode').value=values?.mode||'continuous';
    $('entryPageNumberingStart').value=values?.startValue??'';
    $('entryPageNumberingPrefix').value=values?.prefix??'';
    $('entryPageNumberingSuffix').value=values?.suffix??'';
    $('entryPageNumberingSeparator').value=values?.separator??'';
    $('entryPageNumberingFormat').value=values?.format??'';
    for(const id of ['entryPageNumberingMode','entryPageNumberingStart','entryPageNumberingPrefix','entryPageNumberingSuffix','entryPageNumberingSeparator','entryPageNumberingFormat'])$(id).disabled=!individual||!single;
    $('entryPageNumberingIndividualControls').classList.toggle('disabled',!individual);
    $('entryPageNumberingChildrenWrap').classList.toggle('hidden',!individual||!single);
    $('entryPageNumberingChildren').checked=single?.pageNumbering?.inheritToChildren!==false;
    $('entryPageNumberingChildren').disabled=!individual||!single;
    const preview=single?pageNumberingPreviewForEntry(single):null;
    $('entryPageNumberingPreview').textContent=single?`Vorschau${preview.compiled?` (aktuell auf physischer Seite ${preview.physical})`:' (erste Seite)'}: ${preview.label||'—'}`:'Vorschau: mehrere Elemente ausgewählt';
    $('entryPageNumberingHint').textContent=scopeState.mixed?'Gemischte Einstellung. Eine Auswahl wird auf alle markierten Elemente angewendet.':individual?'Die individuelle Vorgabe gilt für alle physischen Seiten dieses Objekts. Bei aktivierter Vererbung übernehmen Unterobjekte sie, solange sie keine eigene oder explizit globale Vorgabe haben.':scopeState.value==='global'?'Dieses Element umgeht eine individuelle Kapitelvorgabe und verwendet ausdrücklich die globale Einstellung.':effective?.source==='chapter'?`Geerbt von Kapitel „${effective.owner?.title||''}“.`:'Es gilt die globale Seitennummerierung.';
  }
  const headingSelection = selection.filter(item => item.type === 'heading');
  const headingsOnly = headingSelection.length > 0 && headingSelection.length === selection.length;
  $('entryShowTitleLabel').textContent = headingsOnly ? 'Überschrift im Bericht anzeigen' : 'Titel im Bericht anzeigen';
  $('headingNewPageWrap').classList.toggle('hidden', !headingsOnly);
  $('headingKeepWithNextWrap').classList.toggle('hidden', !headingsOnly);
  if (headingsOnly) {
    setTriState($('headingNewPage'), headingSelection, item => item.headingNewPage === true);
    setTriState($('headingKeepWithNext'), headingSelection, item => item.headingKeepWithNext !== false);
  }
  const sourceBookmarkEntries = selection.filter(item => item.type === 'file' && ['pdf','doc','docx','docm'].includes(String(item.fileType || '').toLowerCase()));
  const sourceBookmarksApplicable = sourceBookmarkEntries.length > 0 && sourceBookmarkEntries.length === selection.length;
  $('entryPageSelectionGroup').classList.toggle('hidden', !sourceBookmarksApplicable);
  if (sourceBookmarksApplicable) {
    setSelectState($('entryPageSelectionMode'), sourceBookmarkEntries, pageSelectionMode, 'all');
    const modeState = commonValue(sourceBookmarkEntries, pageSelectionMode);
    const totalState = commonValue(sourceBookmarkEntries, item => Math.max(0, Math.trunc(Number(item.sourcePageCount) || 0)));
    const single = sourceBookmarkEntries.length === 1 ? sourceBookmarkEntries[0] : null;
    const values = single ? pageSelectionValues(single) : null;
    $('entrySourcePageCount').textContent = totalState.mixed ? 'Gesamtseiten: gemischt' : totalState.value ? `Gesamtseiten: ${totalState.value}` : 'Gesamtseiten: nach der nächsten Vorschau verfügbar';
    $('entryPageRangeControls').classList.toggle('hidden', !modeState.mixed && modeState.value !== 'range');
    $('entryPageFrom').value = single ? values.from : '';
    $('entryPageTo').value = single ? values.to : '';
    $('entryPageFrom').max = single && values.total ? values.total : '';
    $('entryPageTo').max = single && values.total ? values.total : '';
    $('entryPageFrom').disabled = !single || modeState.mixed || modeState.value !== 'range';
    $('entryPageTo').disabled = !single || modeState.mixed || modeState.value !== 'range';
    $('entryPageSelectionHint').textContent = sourceBookmarkEntries.length > 1
      ? 'Mehrfachauswahl: Der Modus kann gemeinsam geändert werden. Individuelle Von-/Bis-Werte bleiben erhalten und werden nur bei Einzelauswahl bearbeitet.'
      : modeState.value === 'range'
      ? 'Die Grenzen sind inklusive. Nach F5 erscheinen nur die ausgewählten Quellseiten; das vollständige Quelldokument bleibt gespeichert.'
      : 'Standard: Alle Quellseiten werden verwendet. Ein vorhandener individueller Bereich bleibt für einen späteren Wechsel erhalten.';
    validatePageSelection(single, true);
  }
  $('sourceBookmarksGroup').classList.toggle('hidden', !sourceBookmarksApplicable);
  if (sourceBookmarksApplicable) {
    setTriState($('entryImportSourceBookmarks'), sourceBookmarkEntries, item => item.importSourceBookmarks !== false);
    setTriState($('entryImportSourceLinks'), sourceBookmarkEntries, item => item.importSourceLinks !== false);
    setTriState($('entryImportExternalLinks'), sourceBookmarkEntries, item => item.importExternalLinks !== false);
    setTriState($('entryShowSourceBookmarksInToc'), sourceBookmarkEntries, item => item.showSourceBookmarksInToc !== false);
    setSelectState($('entrySourceBookmarkDepth'), sourceBookmarkEntries, item => Number(item.sourceBookmarkDepth || 0), '0');
    setSelectState($('entrySourceTocDepth'), sourceBookmarkEntries, item => Number(item.sourceTocDepth ?? 2), '2');
    const importState = commonValue(sourceBookmarkEntries, item => item.importSourceBookmarks !== false);
    $('entrySourceBookmarkDepthWrap').classList.toggle('hidden', !importState.mixed && importState.value === false);
    const tocState=commonValue(sourceBookmarkEntries,item=>item.showSourceBookmarksInToc!==false);
    $('entrySourceTocControls').classList.toggle('hidden',!tocState.mixed&&tocState.value===false);
    renderSourceTocBookmarkCatalog(sourceBookmarkEntries.length===1?sourceBookmarkEntries[0]:null);
  }
  const sourceAnnotationEntries=selection.filter(item=>item.type==='file'&&String(item.fileType||'').toLowerCase()==='pdf');
  const sourceAnnotationsApplicable=sourceAnnotationEntries.length>0&&sourceAnnotationEntries.length===selection.length;
  $('sourceAnnotationsGroup').classList.toggle('hidden',!sourceAnnotationsApplicable);
  if(sourceAnnotationsApplicable){
    setTriState($('entryImportSourceAnnotations'),sourceAnnotationEntries,item=>item.importSourceAnnotations!==false&&item.sourceAnnotationMode!=='none');
    setSelectState($('entrySourceAnnotationMode'),sourceAnnotationEntries,item=>item.sourceAnnotationMode||'preserve','preserve');
    const enabled=commonValue(sourceAnnotationEntries,item=>item.importSourceAnnotations!==false&&item.sourceAnnotationMode!=='none');
    $('entrySourceAnnotationMode').disabled=!enabled.mixed&&enabled.value===false;
    const summary=sourceAnnotationEntries.length===1?sourceAnnotationEntries[0].sourceAnnotationSummary:null;
    $('sourceAnnotationStatus').textContent=summary?`${summary.copied||0} Quell-Anmerkungen erkannt/abgebildet${summary.missingAppearance?` · ${summary.missingAppearance} ohne Appearance Stream wurden zusätzlich sichtbar markiert`:''}. Link-Annotationen wurden nicht doppelt verarbeitet.`:'Unterstützt Text/Sticky Note, FreeText/Textbox, Highlight, Underline, StrikeOut, Squiggly, Rechteck, Kreis, Linie/Pfeil, Freihand, Stamp sowie Popup- und Kommentartext. Link-Annotationen bleiben ausschließlich Teil der bestehenden Linklogik.';
  }
  $('entryText').value = multiple ? '' : entry.text || '';
  $('entryText').disabled = multiple;
  $('entryTextMode').value = multiple ? 'text' : entry.textMode || 'text';
  $('entryTextMode').disabled = multiple;
  if($('entryLatexPreview').dataset.entryId!==entry.id){if(latexPreviewUrl){URL.revokeObjectURL(latexPreviewUrl);latexPreviewUrl='';}$('entryLatexPreview').removeAttribute('src');$('entryLatexPreview').dataset.entryId=entry.id;$('textRenderStatus').textContent='Änderungen werden gespeichert; die Berichtsvorschau wird mit F5 aktualisiert.';$('textRenderError').classList.add('hidden');}
  $('entryTextGbdStyle').checked = multiple ? true : entry.textUseGbdStyle !== false;
  $('entryTextGbdStyle').disabled = multiple;
  setSelectState($('entryObjectLayoutMode'), applicable, item => item.layout?.layoutMode, 'inherit');
  setSelectState($('entryPaperSize'), applicable, item => item.layout?.paperSize, 'inherit');
  setInputState($('entryCustomWidth'), applicable, item => item.layout?.customWidthMm);
  setInputState($('entryCustomHeight'), applicable, item => item.layout?.customHeightMm);
  setSelectState($('entryOrientation'), applicable, item => item.layout?.orientation, 'inherit');
  setSelectState($('entryItemsPerPage'), applicable, item => item.layout?.itemsPerPage, 'inherit');
  setSelectState($('entryArrangement'), applicable, item => item.layout?.arrangement, 'inherit');
  setSelectState($('entryNewPage'), applicable, item => item.layout?.newPage, 'inherit');
  setSelectState($('entryPosition'), applicable, item => item.layout?.position, 'auto');
  setSelectState($('entryFit'), applicable, item => item.layout?.fit, 'inherit');
  setSelectState($('entryWidthPreset'),applicable,entryWidthPresetValue,'inherit');
  setInputState($('entryWidthPercent'),applicable,item=>item.layout?.widthPercent);
  setInputState($('entryWidthMm'),applicable,item=>item.layout?.widthMm);
  const widthPresetState=commonValue(applicable,entryWidthPresetValue);
  $('entryWidthPercentWrap').classList.toggle('hidden',widthPresetState.mixed||widthPresetState.value!=='custom');
  $('entryWidthMmWrap').classList.toggle('hidden',widthPresetState.mixed||widthPresetState.value!=='fixed');
  const originalSizeEntries = applicable.filter(item => ['pdf','doc','docx','docm'].includes(String(item.fileType || '').toLowerCase()));
  const supportsOriginalSize = originalSizeEntries.length > 0 && originalSizeEntries.length === applicable.length;
  $('entryOriginalSizeGroup').classList.toggle('hidden', !supportsOriginalSize);
  if (supportsOriginalSize) {
    setSelectState($('entryScaleMode'), originalSizeEntries, item => item.layout?.scaleMode, 'inherit');
    setSelectState($('entryOriginalOverflow'), originalSizeEntries, item => item.layout?.originalOverflow, 'expand');
    const scaleState = commonValue(originalSizeEntries, item => item.layout?.scaleMode || 'inherit');
    const originalMode = !scaleState.mixed && scaleState.value === 'original';
    $('entryOriginalOverflowWrap').classList.toggle('hidden', !originalMode);
    $('entryOriginalSizeNote').classList.toggle('hidden', !originalMode);
  }
  setTriState($('entryFullWidth'), applicable, item => item.layout?.fullWidth === true);
  setSelectState($('entryHeightMode'), applicable, item => item.layout?.heightMode, 'inherit');
  setInputState($('entryHeightPercent'), applicable, item => item.layout?.heightPercent);
  setInputState($('entryHeightMm'), applicable, item => item.layout?.heightMm);
  setSelectState($('entryHorizontalAlign'),applicable,item=>item.layout?.horizontalAlign,'auto');
  setSelectState($('entryFlowPlacement'),applicable,item=>item.layout?.flowPlacement,'flow');
  setSelectState($('entryMultiPageMode'),applicable,item=>item.layout?.multiPageMode,'individual');
  const multiPageEntries=applicable.filter(item=>item.type==='file'&&['pdf','doc','docx','docm'].includes(String(item.fileType||'').toLowerCase()));
  $('entryMultiPageModeWrap').classList.toggle('hidden',multiPageEntries.length!==applicable.length||!applicable.length);
  $('entryLayoutEstimate').textContent=multiple?'Geschätzte Größe: gemischte Mehrfachauswahl':layoutEstimateText(entry);
  setTriState($('entryFrameEnabled'), applicable, item => item.layout?.frameEnabled ?? config.layoutDefaults.frameEnabled);
  setInputState($('entryFrameThickness'), applicable, item => item.layout?.frameThicknessMm);
  setInputState($('entryFrameColor'), applicable, item => item.layout?.frameColor);
  const frameColorState = commonValue(applicable, item => item.layout?.frameColor || config.layoutDefaults.frameColor || '#B10508');
  $('entryFrameColorPicker').value = normalizeHexColor(frameColorState.value, '#B10508');
  setSelectState($('entryLongContentMode'), applicable, item => item.layout?.longContentMode, 'off');
  setSelectState($('entryLongSensitivity'), applicable, item => item.layout?.longSensitivity, 'normal');
  setInputState($('entryLongBreaks'), applicable, item => item.layout?.longBreaks);
  setSelectState($('entryLongMinScale'), applicable, item => item.layout?.longMinScale, '0.8');
  const imageEntries = applicable.filter(item => ['png','jpg','jpeg','bmp','tif','tiff'].includes(String(item.fileType||'').toLowerCase()));
  $('imageCropGroup').classList.toggle('hidden', !imageEntries.length || imageEntries.length !== applicable.length);
  if (imageEntries.length) {
    setSelectState($('entryCropUnit'), imageEntries, item => item.layout?.cropUnit, 'percent');
    setInputState($('entryCropLeft'), imageEntries, item => item.layout?.cropLeft ?? 0);
    setInputState($('entryCropRight'), imageEntries, item => item.layout?.cropRight ?? 0);
    setInputState($('entryCropTop'), imageEntries, item => item.layout?.cropTop ?? 0);
    setInputState($('entryCropBottom'), imageEntries, item => item.layout?.cropBottom ?? 0);
    validateCropInputs(false);
  }
  setInputState($('entryMargin'), applicable, item => item.layout?.marginMm);
  setInputState($('entryGap'), applicable, item => item.layout?.gapMm);
  setInputState($('entryObjectMarginTop'), applicable, item => item.layout?.objectMarginTopMm);
  setInputState($('entryObjectMarginBottom'), applicable, item => item.layout?.objectMarginBottomMm);
  setInputState($('entryObjectMarginLeft'), applicable, item => item.layout?.objectMarginLeftMm);
  setInputState($('entryObjectMarginRight'), applicable, item => item.layout?.objectMarginRightMm);
  setInputState($('entryHorizontalGap'), applicable, item => item.layout?.horizontalGapMm);
  setInputState($('entryVerticalGap'), applicable, item => item.layout?.verticalGapMm);
  setTriState($('entryPageBreakAfter'), applicable, item => item.layout?.pageBreakAfter === true);
  $('entryHeaderFooterGroup').classList.toggle('hidden', !applicable.length);
  if (applicable.length) {
    setSelectState($('entryHeaderFooterMode'), applicable, entryHeaderFooterMode, 'inherit');
    setTriState($('entryHeaderEnabled'), applicable, item => entryHeaderFooterEnabled(item, 'header'));
    setTriState($('entryFooterEnabled'), applicable, item => entryHeaderFooterEnabled(item, 'footer'));
    const modeState = commonValue(applicable, entryHeaderFooterMode);
    const controlsEnabled = !modeState.mixed && modeState.value === 'individual';
    $('entryHeaderEnabled').disabled = !controlsEnabled;
    $('entryFooterEnabled').disabled = !controlsEnabled;
    $('entryHeaderFooterIndividualControls').classList.toggle('disabled', !controlsEnabled);
    $('entryHeaderFooterHint').textContent = modeState.mixed
      ? 'Gemischte Einstellung. „Individuell“ oder „Globale Berichtseinstellung verwenden“ wird auf alle ausgewählten Objekte angewendet.'
      : controlsEnabled
      ? 'Diese Einstellung gilt für alle Seiten des ausgewählten Objekts. Kopf- und Fußzeile können unabhängig ein- oder ausgeschaltet werden.'
      : 'Kopf- und Fußzeile folgen der globalen Berichtseinstellung.';
  }
  $('entryPageOverrides').value = !multiple && entry.pageOverrides && Object.keys(entry.pageOverrides).length
    ? JSON.stringify(entry.pageOverrides, null, 2)
    : '';
  $('entryPageOverrides').disabled = multiple;
  $('entryPageOverrides').placeholder = multiple ? 'Seitenspezifische Overrides nur einzeln bearbeiten' : '{"2":{"paperSize":"A3","orientation":"landscape"}}';
  $('entryPageOverrides').classList.remove('invalid');
  $('commentTextWrap').classList.toggle('hidden', multiple || entry.type !== 'comment');
  renderTextLivePreview();
  $('showTitleWrap').classList.toggle('hidden', !titleApplicable.length);
  const prefaceApplicable=!multiple&&applicable.length===1;
  $('objectPrefaceGroup').classList.toggle('hidden',!prefaceApplicable);
  if(prefaceApplicable){$('entryPrefaceEnabled').checked=entry.prefaceEnabled===true;$('entryPrefaceText').value=entry.prefaceText||'';$('entryPrefaceText').disabled=entry.prefaceEnabled!==true;}
  $('pageLayoutGroup').classList.toggle('hidden', !applicable.length);
  const paperState = commonValue(applicable, item => item.layout?.paperSize || 'inherit');
  $('entryCustomSizeWrap').classList.toggle('hidden', paperState.mixed || paperState.value !== 'custom');
}

function bindInspector() {
  $('moveEntryUpBtn').addEventListener('click',()=>moveSelectionStep(-1));
  $('moveEntryDownBtn').addEventListener('click',()=>moveSelectionStep(1));
  $('entryTitle').addEventListener('input', event => { const entry=selectedEntry(); if(entry)entry.titleManual=true; updateEntry('title', event.target.value, true); refreshSourceDocumentNames(); });
  $('entryPrefaceEnabled').addEventListener('change',event=>{const entry=selectedEntry();if(!entry||['heading','frontmatter'].includes(entry.type))return;entry.prefaceEnabled=event.target.checked;$('entryPrefaceText').disabled=!event.target.checked;invalidatePreview('Objektkommentar geändert – Vorschau aktualisieren');scheduleSave();});
  $('entryPrefaceText').addEventListener('input',event=>{const entry=selectedEntry();if(!entry||['heading','frontmatter'].includes(entry.type))return;entry.prefaceText=event.target.value;invalidatePreview('Objektkommentar geändert – Vorschau aktualisieren');scheduleSave();});
  $('entryLevel').addEventListener('input', event => updateEntries('level', Math.max(1, Math.min(10, Number(event.target.value) || 1)), () => true, true));
  $('entryInclude').addEventListener('change', event => updateEntries('include', event.target.checked, () => true, true));
  $('entryIgnored').addEventListener('change', event => {
    const entries = selectedEntries().filter(entry => entry.type === 'file');
    if (!entries.length) return;
    for (const entry of entries) {
      entry.ignored = event.target.checked;
      if (entry.ignored) entry.include = false;
    }
    invalidatePreview('Quellenstatus geändert – Vorschau aktualisieren');
    renderEntries();
    scheduleSave();
  });
  $('entryShowTitle').addEventListener('change', event => updateEntries('showTitle', event.target.checked, entry => entry.type !== 'frontmatter', false));
  $('entryToc').addEventListener('change', event => updateEntries('toc', event.target.checked, () => true, false));
  $('entryNumberingMode').addEventListener('change',event=>{
    const entries=selectedEntries().filter(entry=>entry.type!=='frontmatter'&&entry.toc!==false);const assigned=window.DocdesignAssignOutlineNumbers(entriesForEffectiveReport(),config.output?.maxTocDepth||10);
    for(const entry of entries){if(event.target.value==='manual'&&!String(entry.outlineNumber||'').trim())entry.outlineNumber=assigned.byEntry.get(entry.id)?.number||'';entry.numberingMode=event.target.value;entry.numberingContinue=true;}
    invalidatePreview('Gliederungsnummer geändert – Vorschau aktualisieren');renderEntries();scheduleSave();
  });
  $('entryOutlineNumber').addEventListener('change',event=>{
    const entry=selectedEntry();if(!entry||entry.type==='frontmatter')return;const old=entry.outlineNumber||'',candidate=event.target.value.trim();entry.numberingMode='manual';entry.outlineNumber=candidate;entry.numberingContinue=true;
    const assigned=window.DocdesignAssignOutlineNumbers(entriesForEffectiveReport(),config.output?.maxTocDepth||10);if(assigned.conflicts.has(entry.id)&&!window.confirm(`Die Gliederungsnummer „${candidate}“ ist bereits vergeben. Doppelte Nummer bewusst verwenden?`)){entry.outlineNumber=old;event.target.value=old;setStatus('Doppelte Gliederungsnummer nicht übernommen','warning');}else if(assigned.conflicts.has(entry.id)){entry.numberingConflictConfirmed=true;setStatus(`Doppelte Gliederungsnummer „${candidate}“ bewusst übernommen`,'warning');}else delete entry.numberingConflictConfirmed;
    invalidatePreview('Gliederungsnummer geändert – Vorschau aktualisieren');renderEntries();scheduleSave();
  });
  $('continueOutlineNumberingBtn').addEventListener('click',()=>{const entry=selectedEntry();if(!entry)return;entry.numberingMode='manual';entry.numberingContinue=true;setStatus(`Automatische Folgezählung wird ab „${entry.outlineNumber||''}“ fortgesetzt`);renderEntries();scheduleSave();});
  $('resetOutlineNumberingBtn').addEventListener('click',()=>{const entry=selectedEntry();if(!entry)return;entry.numberingMode='automatic';entry.outlineNumber='';entry.numberingContinue=true;delete entry.numberingConflictConfirmed;invalidatePreview('Gliederungsnummer auf Automatik zurückgesetzt');renderEntries();scheduleSave();});
  $('entryPageNumberingScope').addEventListener('change',event=>{
    if(event.target.value==='__mixed')return;const entries=selectedEntries().filter(entry=>entry.type!=='frontmatter');applyEntryPageNumberingScope(entries,event.target.value);invalidatePreview('Objektbezogene Seitennummerierung geändert – Vorschau aktualisieren');renderInspector();scheduleSave();
  });
  const pageNumberingControls={entryPageNumberingMode:'mode',entryPageNumberingStart:'startValue',entryPageNumberingPrefix:'prefix',entryPageNumberingSuffix:'suffix',entryPageNumberingSeparator:'separator',entryPageNumberingFormat:'format'};
  for(const [id,key] of Object.entries(pageNumberingControls))$(id).addEventListener(id==='entryPageNumberingMode'?'change':'input',event=>{
    const entries=selectedEntries().filter(entry=>entry.type!=='frontmatter');updateEntryPageNumbering(entries,key,key==='startValue'?Number(event.target.value):event.target.value);invalidatePreview('Objektbezogene Seitennummerierung geändert – Vorschau aktualisieren');renderInspector();scheduleSave();
  });
  $('entryPageNumberingChildren').addEventListener('change',event=>{const entry=selectedEntry();if(!entry)return;updateEntryPageNumbering([entry],'inheritToChildren',event.target.checked);invalidatePreview('Vererbung der Seitennummerierung geändert – Vorschau aktualisieren');renderInspector();scheduleSave();});
  $('headingNewPage').addEventListener('change', event => updateEntries('headingNewPage', event.target.checked, entry => entry.type === 'heading', false));
  $('headingKeepWithNext').addEventListener('change', event => updateEntries('headingKeepWithNext', event.target.checked, entry => entry.type === 'heading', false));
  $('entryPageSelectionMode').addEventListener('change', event => {
    if (event.target.value === '__mixed') return;
    const entries = selectedEntries().filter(entry => entry.type === 'file' && ['pdf','doc','docx','docm'].includes(String(entry.fileType || '').toLowerCase()));
    if (!entries.length) return;
    applyPageSelectionMode(entries, event.target.value);
    invalidatePreview('Quellseitenauswahl geändert – F5 aktualisiert Vorschau, Inhaltsverzeichnis und Links');
    renderInspector();
    scheduleSave();
  });
  const updatePageRange = (key, value) => {
    const entry = selectedEntry();
    if (!entry || entry.type !== 'file' || !['pdf','doc','docx','docm'].includes(String(entry.fileType || '').toLowerCase())) return;
    entry.pageSelection ||= { mode:'range', from:1 };
    entry.pageSelection.mode = 'range';
    entry.pageSelection[key] = value === '' ? '' : Math.trunc(Number(value));
    validatePageSelection(entry, true);
    invalidatePreview('Quellseitenauswahl geändert – F5 aktualisiert Vorschau, Inhaltsverzeichnis und Links');
    scheduleSave();
  };
  $('entryPageFrom').addEventListener('input', event => updatePageRange('from', event.target.value));
  $('entryPageTo').addEventListener('input', event => updatePageRange('to', event.target.value));
  $('entryImportSourceBookmarks').addEventListener('change', event => {
    updateEntries('importSourceBookmarks', event.target.checked, entry => entry.type === 'file', false);
    $('entrySourceBookmarkDepthWrap').classList.toggle('hidden', !event.target.checked);
  });
  $('entrySourceBookmarkDepth').addEventListener('change', event => updateEntries('sourceBookmarkDepth', Number(event.target.value) || 0, entry => entry.type === 'file', false));
  $('entryShowSourceBookmarksInToc').addEventListener('change',event=>{
    updateEntries('showSourceBookmarksInToc',event.target.checked,entry=>entry.type==='file',false);
    $('entrySourceTocControls').classList.toggle('hidden',!event.target.checked);
  });
  $('entrySourceTocDepth').addEventListener('change',event=>updateEntries('sourceTocDepth',Number(event.target.value)||0,entry=>entry.type==='file',false));
  $('sourceTocEnableAllBtn').addEventListener('click',()=>{const entry=selectedEntry();if(!entry)return;entry.excludedSourceTocBookmarkIds=[];renderSourceTocBookmarkCatalog(entry);invalidatePreview('Alle Quell-Lesezeichen im Inhaltsverzeichnis aktiviert');scheduleSave();});
  $('sourceTocDisableAllBtn').addEventListener('click',()=>{const entry=selectedEntry();if(!entry)return;entry.excludedSourceTocBookmarkIds=(entry.sourceBookmarkCatalog||[]).map(item=>item.bookmarkId);renderSourceTocBookmarkCatalog(entry);invalidatePreview('Alle Quell-Lesezeichen im Inhaltsverzeichnis deaktiviert');scheduleSave();});
  $('entryImportSourceLinks').addEventListener('change', event => updateEntries('importSourceLinks', event.target.checked, entry => entry.type === 'file', false));
  $('entryImportExternalLinks').addEventListener('change', event => updateEntries('importExternalLinks', event.target.checked, entry => entry.type === 'file', false));
  $('entryImportSourceAnnotations').addEventListener('change',event=>{
    const entries=selectedEntries().filter(entry=>entry.type==='file'&&String(entry.fileType||'').toLowerCase()==='pdf');
    for(const entry of entries){entry.importSourceAnnotations=event.target.checked;entry.sourceAnnotationMode=event.target.checked?(entry.sourceAnnotationMode==='preview'?'preview':'preserve'):'none';}
    $('entrySourceAnnotationMode').disabled=!event.target.checked;invalidatePreview('Quell-Anmerkungen geändert – Vorschau aktualisieren');scheduleSave();renderInspector();
  });
  $('entrySourceAnnotationMode').addEventListener('change',event=>{
    if(event.target.value==='__mixed')return;const entries=selectedEntries().filter(entry=>entry.type==='file'&&String(entry.fileType||'').toLowerCase()==='pdf');
    for(const entry of entries){entry.sourceAnnotationMode=event.target.value;entry.importSourceAnnotations=event.target.value!=='none';}
    invalidatePreview('Quell-Anmerkungen geändert – Vorschau aktualisieren');scheduleSave();renderInspector();
  });
  $('entryText').addEventListener('input', event => { updateEntry('text', event.target.value, false); renderTextLivePreview();if(($('entryTextMode').value||'text')==='latex')$('textRenderStatus').textContent='Code geändert – „Vorschau / Aktualisieren“ kompiliert den neuen Stand.'; });
  $('entryTextMode').addEventListener('change', event => { updateEntry('textMode', event.target.value, false);if(latexPreviewUrl){URL.revokeObjectURL(latexPreviewUrl);latexPreviewUrl='';}$('entryLatexPreview').removeAttribute('src');renderTextLivePreview(); });
  document.querySelectorAll('[data-text-mode]').forEach(button=>button.addEventListener('click',()=>{if($('entryTextMode').disabled)return;$('entryTextMode').value=button.dataset.textMode;$('entryTextMode').dispatchEvent(new Event('change',{bubbles:true}));}));
  $('updateTextPreviewBtn').addEventListener('click',updateTextPreview);
  $('openCompatibilityBtn').addEventListener('click',openCompatibilityReference);
  $('entryTextGbdStyle').addEventListener('change', event => { updateEntry('textUseGbdStyle', event.target.checked, false); renderTextLivePreview(); });
  $('entryWidthPreset').addEventListener('change',event=>{
    if(event.target.value==='__mixed')return;
    const value=event.target.value,entries=selectedEntries().filter(entry=>!['heading','frontmatter'].includes(entry.type));
    for(const entry of entries){entry.layout||={};if(value==='inherit'){delete entry.layout.widthMode;delete entry.layout.widthPercent;delete entry.layout.widthMm;delete entry.layout.fullWidth;}else if(value==='fixed'){entry.layout.widthMode='fixed';entry.layout.widthMm=Number(entry.layout.widthMm)||100;entry.layout.fullWidth=false;}else{entry.layout.widthMode='percent';if(value!=='custom')entry.layout.widthPercent=Number(value);else entry.layout.widthPercent=Number(entry.layout.widthPercent)||40;entry.layout.fullWidth=Number(entry.layout.widthPercent)===100;}}
    $('entryWidthPercentWrap').classList.toggle('hidden',value!=='custom');$('entryWidthMmWrap').classList.toggle('hidden',value!=='fixed');invalidatePreview('Objektbreite geändert – Vorschau aktualisieren');scheduleSave();renderInspector();
  });
  const layoutText = ['entryObjectLayoutMode','entryPaperSize', 'entryOrientation', 'entryArrangement', 'entryNewPage', 'entryPosition', 'entryFit', 'entryScaleMode', 'entryOriginalOverflow', 'entryHeightMode','entryHorizontalAlign','entryFlowPlacement','entryMultiPageMode', 'entryCropUnit', 'entryLongContentMode', 'entryLongSensitivity', 'entryLongMinScale'];
  const layoutNumber = ['entryCustomWidth', 'entryCustomHeight', 'entryItemsPerPage', 'entryMargin', 'entryGap','entryWidthPercent','entryWidthMm', 'entryHeightPercent','entryHeightMm','entryObjectMarginTop','entryObjectMarginBottom','entryObjectMarginLeft','entryObjectMarginRight','entryHorizontalGap','entryVerticalGap', 'entryCropLeft', 'entryCropRight', 'entryCropTop', 'entryCropBottom'];
  const keyFor = id => ({
    entryObjectLayoutMode:'layoutMode',
    entryPaperSize: 'paperSize', entryCustomWidth: 'customWidthMm', entryCustomHeight: 'customHeightMm',
    entryOrientation: 'orientation', entryItemsPerPage: 'itemsPerPage', entryArrangement: 'arrangement',
    entryNewPage: 'newPage', entryPosition: 'position', entryFit: 'fit', entryScaleMode:'scaleMode', entryOriginalOverflow:'originalOverflow', entryMargin: 'marginMm', entryGap: 'gapMm',entryWidthPercent:'widthPercent',entryWidthMm:'widthMm', entryHeightMode:'heightMode', entryHeightPercent:'heightPercent',entryHeightMm:'heightMm',entryHorizontalAlign:'horizontalAlign',entryFlowPlacement:'flowPlacement',entryMultiPageMode:'multiPageMode',entryObjectMarginTop:'objectMarginTopMm',entryObjectMarginBottom:'objectMarginBottomMm',entryObjectMarginLeft:'objectMarginLeftMm',entryObjectMarginRight:'objectMarginRightMm',entryHorizontalGap:'horizontalGapMm',entryVerticalGap:'verticalGapMm', entryCropUnit:'cropUnit', entryCropLeft:'cropLeft', entryCropRight:'cropRight', entryCropTop:'cropTop', entryCropBottom:'cropBottom', entryLongContentMode:'longContentMode', entryLongSensitivity:'longSensitivity', entryLongMinScale:'longMinScale'
  })[id];
  for (const id of layoutText) {
    $(id).addEventListener('change', event => {
      updateEntryLayout(keyFor(id), event.target.value);
      if (id === 'entryPaperSize') $('entryCustomSizeWrap').classList.toggle('hidden', event.target.value !== 'custom');
      if (id === 'entryScaleMode') {
        const originalMode = event.target.value === 'original';
        $('entryOriginalOverflowWrap').classList.toggle('hidden', !originalMode);
        $('entryOriginalSizeNote').classList.toggle('hidden', !originalMode);
      }
      if (id === 'entryCropUnit') validateCropInputs(true);
    });
  }
  for (const id of layoutNumber) {
    $(id).addEventListener($(id).tagName === 'SELECT' ? 'change' : 'input', event => {
      const value = event.target.value === '' || event.target.value === 'inherit' ? 'inherit' : Number(event.target.value);
      updateEntryLayout(keyFor(id), value);
      if (id.startsWith('entryCrop')) validateCropInputs(true);
    });
  }
  $('entryPageBreakAfter').addEventListener('change', event => updateEntryLayout('pageBreakAfter', event.target.checked));
  $('entryHeaderFooterMode').addEventListener('change', event => {
    if (event.target.value === '__mixed') return;
    const entries = selectedEntries().filter(entry => !['heading','frontmatter'].includes(entry.type));
    if (!entries.length) return;
    applyEntryHeaderFooterMode(entries, event.target.value);
    invalidatePreview('Objektbezogene Kopf-/Fußzeile geändert – Vorschau aktualisieren');
    renderInspector();
    scheduleSave();
  });
  $('entryHeaderEnabled').addEventListener('change', event => {
    const entries = selectedEntries().filter(entry => !['heading','frontmatter'].includes(entry.type));
    applyEntryHeaderFooterEnabled(entries, 'header', event.target.checked);
    invalidatePreview('Objektbezogene Kopfzeile geändert – Vorschau aktualisieren');
    renderInspector();
    scheduleSave();
  });
  $('entryFooterEnabled').addEventListener('change', event => {
    const entries = selectedEntries().filter(entry => !['heading','frontmatter'].includes(entry.type));
    applyEntryHeaderFooterEnabled(entries, 'footer', event.target.checked);
    invalidatePreview('Objektbezogene Fußzeile geändert – Vorschau aktualisieren');
    renderInspector();
    scheduleSave();
  });
  $('entryFullWidth').addEventListener('change', event => updateEntryLayout('fullWidth', event.target.checked));
  $('entryFrameEnabled').addEventListener('change', event => updateEntryLayout('frameEnabled', event.target.checked));
  $('entryFrameThickness').addEventListener('input', event => updateEntryLayout('frameThicknessMm', Math.max(.1, Math.min(5, Number(event.target.value)||.5))));
  $('entryFrameColor').addEventListener('input', event => { const value=normalizeHexColor(event.target.value,null); if(value){event.target.classList.remove('invalid');$('entryFrameColorPicker').value=value;updateEntryLayout('frameColor',value);}else event.target.classList.add('invalid'); });
  $('entryFrameColorPicker').addEventListener('input', event => { $('entryFrameColor').value=event.target.value.toUpperCase();updateEntryLayout('frameColor',event.target.value.toUpperCase()); });
  $('entryLongBreaks').addEventListener('input', event => {
    const cleaned = event.target.value.split(/[,;\s]+/).map(Number).filter(value => Number.isFinite(value) && value > 0 && value < 100).sort((a,b)=>a-b);
    const unique = [...new Set(cleaned)];
    updateEntryLayout('longBreaks', unique.join(', '));
  });
  $('resetCropBtn').addEventListener('click', () => { for(const key of ['cropLeft','cropRight','cropTop','cropBottom'])updateEntryLayout(key,0); validateCropInputs(true); });
  $('entryPageOverrides').addEventListener('blur', event => {
    const entry = selectedEntry();
    if (!entry) return;
    const value = event.target.value.trim();
    try {
      const parsed = value ? JSON.parse(value) : {};
      if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw new Error('Es wird ein JSON-Objekt erwartet.');
      entry.pageOverrides = parsed;
      event.target.classList.remove('invalid');
      scheduleSave();
      setStatus('Seitenspezifische Einstellungen übernommen');
    } catch (error) {
      event.target.classList.add('invalid');
      setStatus(`Ungültige Seiten-Overrides: ${error.message}`, 'error');
    }
  });
}

function updateEntry(key, value, rerender) {
  const entry = selectedEntry();
  if (!entry) return;
  entry[key] = value;
  if (key === 'include' && value === true) entry.ignored = false;
  if (key === 'include') invalidatePreview('Berichtszusammenstellung geändert – Vorschau aktualisieren');
  if (rerender) renderEntries();
  scheduleSave();
}

function applyPropertyToEntries(entries,key,value,predicate=()=>true){
  const applicable=(entries||[]).filter(predicate);
  for(const entry of applicable){
    if(key==='include')setStructureIncluded(entry,value);
    else if(!entry.fixed)entry[key]=value;
    if(key==='include'&&value===true&&!entry.fixed)entry.ignored=false;
  }
  return applicable;
}

function updateEntries(key, value, predicate = () => true, rerender = false) {
  const entries = selectedEntries().filter(predicate);
  if (!entries.length) return;
  applyPropertyToEntries(entries,key,value);
  if (key === 'include') invalidatePreview('Berichtszusammenstellung geändert – Vorschau aktualisieren');
  if (rerender) renderEntries(); else renderInspector();
  scheduleSave();
}

function validateCropInputs(showStatus = true) {
  if ($('imageCropGroup').classList.contains('hidden')) return true;
  const unit = $('entryCropUnit').value === '__mixed' ? 'percent' : $('entryCropUnit').value;
  const values = ['entryCropLeft','entryCropRight','entryCropTop','entryCropBottom'].map(id => Math.max(0, Number($(id).value || 0)));
  let message = '';
  if (values.some(value => value < 0)) message = 'Beschnitt darf nicht negativ sein.';
  else if (unit === 'percent' && (values[0] + values[1] >= 100 || values[2] + values[3] >= 100)) message = 'Gegenüberliegende Seiten dürfen zusammen nicht 100 % oder mehr entfernen.';
  $('cropValidation').textContent = message;
  $('cropValidation').classList.toggle('hidden', !message);
  if (message && showStatus) setStatus(message, 'error');
  return !message;
}

function updateEntryLayout(key, value) {
  if (value === '__mixed') return;
  const entries = selectedEntries().filter(entry => entry.type !== 'heading');
  if (!entries.length) return;
  applyLayoutToEntries(entries,key,value);
  renderInspector();
  scheduleSave();
}

function applyLayoutToEntries(entries,key,value){
  for (const entry of entries||[]) {
    entry.layout ||= {};
    if (value === 'inherit' || value === '') delete entry.layout[key];
    else entry.layout[key] = value;
  }
  return entries||[];
}

function populateOfficeProfileFields() {
  const office=config.officeProfile, values=officeProfileData();
  $('officeProfileId').value=office.profileId;
  $('officeUseOverrides').checked=office.useOverrides===true;
  $('officeCoverBlockEnabled').checked=office.coverBlockEnabled!==false;
  const idMap={name:'officeName',descriptor:'officeDescriptor',address:'officeAddress',phone:'officePhone',email:'officeEmail',web:'officeWeb',companyRegister:'officeCompanyRegister',vatId:'officeVatId',activity:'officeActivity'};
  for(const key of OFFICE_KEYS){const input=$(idMap[key]);input.value=values[key]||'';input.disabled=office.useOverrides!==true;$(`officeField${key[0].toUpperCase()+key.slice(1)}`).checked=office.fields?.[key]!==false;}
  $('officeFieldAuthor').checked=office.fields?.author===true;
  $('resetOfficeProfileBtn').textContent=office.useOverrides?'Projektabweichungen löschen':'Auf gbd GFE GmbH zurücksetzen';
}

function syncDetailedHeaderFooterLegacy() {
  const hf=config.headerFooter;
  hf.enabled=hf.header.enabled||hf.footer.enabled;
  hf.position=hf.header.enabled&&!hf.footer.enabled?'header':'footer';
  const selected=hf.position==='header'?hf.header:hf.footer;
  const combined=[selected.left,selected.center,selected.right].join(' ');
  hf.showDocumentName=combined.includes('{Dokumentname}');hf.showProject=combined.includes('{Projektname}');hf.showDate=combined.includes('{Datum}');
}

function populateHeaderFooterEditor() {
  const map={
    header:{enabled:'headerEnabledDetailed',left:'headerLeft',center:'headerCenter',right:'headerRight',leftAlign:'headerLeftAlign',centerAlign:'headerCenterAlign',rightAlign:'headerRightAlign',fontSize:'headerFontSize',color:'headerColor',marginMm:'headerMarginMm',lineEnabled:'headerLineEnabled',lineColor:'headerLineColor',lineThickness:'headerLineThickness'},
    footer:{enabled:'footerEnabledDetailed',left:'footerLeft',center:'footerCenter',right:'footerRight',leftAlign:'footerLeftAlign',centerAlign:'footerCenterAlign',rightAlign:'footerRightAlign',fontSize:'footerFontSize',color:'footerColor',marginMm:'footerMarginMm',lineEnabled:'footerLineEnabled',lineColor:'footerLineColor',lineThickness:'footerLineThickness'}
  };
  for(const [area,ids] of Object.entries(map))for(const [key,id] of Object.entries(ids)){const element=$(id),value=config.headerFooter[area][key];if(element.type==='checkbox')element.checked=value===true;else element.value=value??'';}
}

function bindOfficeAndHeaderFooter() {
  const officeIdMap={name:'officeName',descriptor:'officeDescriptor',address:'officeAddress',phone:'officePhone',email:'officeEmail',web:'officeWeb',companyRegister:'officeCompanyRegister',vatId:'officeVatId',activity:'officeActivity'};
  $('officeProfileId').addEventListener('change',event=>{config.officeProfile.profileId=event.target.value;config.officeProfile.useOverrides=false;config.officeProfile.overrides={};populateOfficeProfileFields();scheduleSave();invalidatePreview('Firmenprofil geändert – Vorschau aktualisieren');});
  $('officeUseOverrides').addEventListener('change',event=>{config.officeProfile.useOverrides=event.target.checked;if(event.target.checked)config.officeProfile.overrides={...officeProfileData({...config,officeProfile:{...config.officeProfile,useOverrides:false}})};else config.officeProfile.overrides={};populateOfficeProfileFields();scheduleSave();});
  $('officeCoverBlockEnabled').addEventListener('change',event=>{config.officeProfile.coverBlockEnabled=event.target.checked;scheduleSave();invalidatePreview('Aufstellerblock geändert – Vorschau aktualisieren');});
  for(const [key,id] of Object.entries(officeIdMap))$(id).addEventListener('input',event=>{if(!config.officeProfile.useOverrides)return;config.officeProfile.overrides[key]=event.target.value;scheduleSave();});
  for(const key of OFFICE_KEYS){const id=`officeField${key[0].toUpperCase()+key.slice(1)}`;$(id).addEventListener('change',event=>{config.officeProfile.fields[key]=event.target.checked;scheduleSave();});}
  $('officeFieldAuthor').addEventListener('change',event=>{config.officeProfile.fields.author=event.target.checked;scheduleSave();});
  $('resetOfficeProfileBtn').addEventListener('click',()=>{config.officeProfile.profileId='gbd-gfe-bozen';config.officeProfile.useOverrides=false;config.officeProfile.overrides={};populateOfficeProfileFields();scheduleSave();invalidatePreview('Firmenprofil zurückgesetzt – Vorschau aktualisieren');});

  for(const area of ['header','footer'])for(const key of ['enabled','left','center','right','leftAlign','centerAlign','rightAlign','fontSize','color','marginMm','lineEnabled','lineColor','lineThickness']){
    const id=`${area}${key[0].toUpperCase()+key.slice(1)}${key==='enabled'?'Detailed':''}`;const element=$(id);const eventName=element.type==='checkbox'||element.tagName==='SELECT'?'change':'input';
    element.addEventListener(eventName,event=>{let value=element.type==='checkbox'?element.checked:element.type==='number'?Number(element.value):element.value;config.headerFooter[area][key]=value;syncDetailedHeaderFooterLegacy();scheduleSave();invalidatePreview('Kopf-/Fußzeile geändert – Vorschau aktualisieren');});
  }
  $('resetHeaderFooterBtn').addEventListener('click',()=>{const defaults=defaultHeaderFooterSettings();config.headerFooter.header={...defaults.header};config.headerFooter.footer={...defaults.footer};syncDetailedHeaderFooterLegacy();populateHeaderFooterEditor();populateProjectFields();scheduleSave();invalidatePreview('Kopf-/Fußzeile auf gbd-Standard zurückgesetzt');});
}

function renderProjectContacts() {
  const table=$('projectContactsTable'),fields=window.DocdesignContactFields;
  const labels={company:'Firma / Name',contact:'Ansprechpartner',address:'Adresse',email:'E-Mail',phone:'Telefon',website:'Website',note:'Notiz'};
  table.tHead.innerHTML=`<tr><th title="Zeile auf Deckblatt">✓</th><th class="role-col">Rolle</th>${fields.map(key=>`<th><label class="check"><input class="contact-column-enabled" type="checkbox" data-column="${key}" ${config.projectContacts.columns[key]!==false?'checked':''}> ${labels[key]}</label></th>`).join('')}<th class="actions-col"></th></tr>`;
  const rows=window.DocdesignResolveProjectContacts(config);
  table.tBodies[0].innerHTML=rows.map(row=>`<tr data-contact-id="${escapeHtml(row.id)}"><td><input class="contact-row-enabled" type="checkbox" ${row.enabled!==false?'checked':''}></td><td><input class="contact-role" type="text" value="${escapeHtml(row.role||'')}" ${row.projectKey?'readonly':''}></td>${fields.map(key=>`<td><div class="contact-cell"><input class="contact-field-enabled" type="checkbox" data-field="${key}" ${row.fields?.[key]!==false?'checked':''}><${['address','note'].includes(key)?'textarea':'input'} class="contact-value" data-field="${key}" ${['address','note'].includes(key)?'rows="2"':'type="text"'}>${['address','note'].includes(key)?escapeHtml(row[key]||''):''}</${['address','note'].includes(key)?'textarea':'input'}>${!['address','note'].includes(key)?'':''}</div></td>`).join('')}<td>${row.projectKey?'':`<button class="contact-remove" type="button" title="Beteiligten entfernen">×</button>`}</td></tr>`).join('');
  // Inputs cannot use inner text; assign their values after DOM creation.
  table.tBodies[0].querySelectorAll('input.contact-value').forEach(input=>{const row=rows.find(item=>item.id===input.closest('tr').dataset.contactId);input.value=row?.[input.dataset.field]||'';});
}

function bindProjectContacts() {
  const table=$('projectContactsTable');
  table.addEventListener('change',event=>{
    const column=event.target.dataset.column;if(column){config.projectContacts.columns[column]=event.target.checked;scheduleSave();return;}
    const tr=event.target.closest('tr[data-contact-id]');if(!tr)return;const row=config.projectContacts.rows.find(item=>item.id===tr.dataset.contactId);if(!row)return;
    if(event.target.classList.contains('contact-row-enabled'))row.enabled=event.target.checked;
    if(event.target.classList.contains('contact-field-enabled')){row.fields||={};row.fields[event.target.dataset.field]=event.target.checked;}
    scheduleSave();invalidatePreview('Kontaktdaten-Ausgabe geändert – Vorschau aktualisieren');
  });
  table.addEventListener('input',event=>{
    const tr=event.target.closest('tr[data-contact-id]');if(!tr)return;const row=config.projectContacts.rows.find(item=>item.id===tr.dataset.contactId);if(!row)return;
    if(event.target.classList.contains('contact-role')&&!row.projectKey)row.role=event.target.value;
    if(event.target.classList.contains('contact-value')){const key=event.target.dataset.field;row[key]=event.target.value;if(key==='company'&&row.projectKey)syncBoundControls('contact',row.projectKey,row.company);}
    scheduleSave();
  });
  table.addEventListener('click',event=>{if(!event.target.classList.contains('contact-remove'))return;const id=event.target.closest('tr').dataset.contactId;config.projectContacts.rows=config.projectContacts.rows.filter(row=>row.id!==id);renderProjectContacts();scheduleSave();});
  $('addProjectContactBtn').addEventListener('click',()=>{config.projectContacts.rows.push(window.DocdesignCreateContactRow({id:uuid('contact'),role:'Weitere Beteiligte',projectKey:null,company:''}));renderProjectContacts();scheduleSave();});
}

function populateGlobalPageNumbering() {
  const settings=normalizePageNumberingSettings(config.pageNumbering);
  $('globalPageNumberingMode').value=settings.mode;
  $('globalPageNumberingStart').value=settings.startValue;
  $('globalPageNumberingPrefix').value=settings.prefix;
  $('globalPageNumberingSuffix').value=settings.suffix;
  $('globalPageNumberingSeparator').value=settings.separator;
  $('globalPageNumberingFormat').value=settings.format;
  const chapter=settings.mode==='chapter'?'3':'';
  $('globalPageNumberingPreview').textContent=`Vorschau (erste Seite${chapter?' von Kapitel 3':''}): ${formatVisiblePageLabel(settings,settings.startValue,chapter)}`;
}

function bindGlobalPageNumbering() {
  const controls={globalPageNumberingMode:'mode',globalPageNumberingStart:'startValue',globalPageNumberingPrefix:'prefix',globalPageNumberingSuffix:'suffix',globalPageNumberingSeparator:'separator',globalPageNumberingFormat:'format'};
  for(const [id,key] of Object.entries(controls))$(id).addEventListener(id==='globalPageNumberingStart'?'input':id.endsWith('Mode')?'change':'input',event=>{
    const value=key==='startValue'?Math.max(1,Math.min(999999,Math.trunc(Number(event.target.value)||1))):event.target.value;
    config.pageNumbering={...normalizePageNumberingSettings(config.pageNumbering),[key]:value};
    populateGlobalPageNumbering();renderInspector();invalidatePreview('Seitennummerierung geändert – Vorschau aktualisieren');scheduleSave();
  });
}

function populateTypography(){
  const value=config.typography||{};$('defaultTextFont').value=value.fontFamily||'Arial';$('defaultTextFontSize').value=value.fontSize||10;$('defaultTextFontStyle').value=value.fontStyle||'normal';$('defaultTextColor').value=value.color||'#121212';$('defaultTextColorPicker').value=normalizeHexColor(value.color,'#121212');$('defaultTextLineHeight').value=value.lineHeight||1.36;$('defaultCodeFont').value=value.monospaceFont||'Courier New';
  const preview=$('fontPreview');preview.style.fontFamily=value.fontFamily||'Arial';preview.style.fontSize=`${Number(value.fontSize)||10}pt`;preview.style.fontStyle=value.fontStyle==='italic'?'italic':'normal';preview.style.fontWeight=value.fontStyle==='bold'?'700':'400';preview.style.color=value.color||'#121212';preview.style.lineHeight=String(value.lineHeight||1.36);
}
function bindTypography(){
  const controls={defaultTextFont:'fontFamily',defaultTextFontSize:'fontSize',defaultTextFontStyle:'fontStyle',defaultTextColor:'color',defaultTextLineHeight:'lineHeight',defaultCodeFont:'monospaceFont'};
  for(const [id,key] of Object.entries(controls)){const element=$(id);element.addEventListener(element.tagName==='SELECT'?'change':'input',()=>{let value=element.type==='number'?Number(element.value):element.value;if(key==='fontSize')value=Math.max(5,Math.min(40,value||10));if(key==='lineHeight')value=Math.max(1,Math.min(2.5,value||1.36));if(key==='color'&&!normalizeHexColor(value,null)){element.classList.add('invalid');return;}element.classList.remove('invalid');config.typography[key]=value;if(key==='color')$('defaultTextColorPicker').value=normalizeHexColor(value,'#121212');populateTypography();renderTextLivePreview();invalidatePreview('Textobjekt-Typografie geändert – Vorschau aktualisieren');scheduleSave();});}
  $('defaultTextColorPicker').addEventListener('input',event=>{$('defaultTextColor').value=event.target.value.toUpperCase();$('defaultTextColor').dispatchEvent(new Event('input',{bubbles:true}));});
}
async function loadInstalledFonts(){
  try{const result=await window.statik.listFonts(),fonts=result.fonts||[];$('installedFontFamilies').innerHTML=fonts.map(name=>`<option value="${escapeHtml(name)}"></option>`).join('');const math=Object.entries(result.mathFamilies||{}).filter(([,available])=>available).map(([name])=>name);$('fontAvailabilityStatus').textContent=`${fonts.length} lokale Windows-Schriftfamilien erkannt. PDF-Text verwendet kompatible Standardschrift-Fallbacks; mathematische/LaTeX-Schrift bleibt getrennt.${math.length?` Erkannte Math-Familien: ${math.join(', ')}.`:' Computer/Latin Modern/CMU sind nicht als lokale Windows-Familie verfügbar.'}`;}catch(error){$('fontAvailabilityStatus').textContent=`Schriftliste konnte nicht gelesen werden: ${error.message||error}`;}
}

function populateProjectFields() {
  for (const [id, [group, key]] of Object.entries(projectBindings)) {
    const element = $(id);
    const value = readBindingValue(group,key);
    if (element.type === 'checkbox') element.checked = value !== false;
    else element.value = value ?? '';
  }
  applyProjectFieldSettings();
  $('coverMode').value = config.cover.enabled === false ? 'none' : (config.cover.mode || 'automatic');
  $('coverSourcePath').value = config.cover.originalName || config.cover.sourcePath || '';
  $('customCoverControls').classList.toggle('hidden', $('coverMode').value !== 'custom');
  $('coverLogoName').value = config.cover.logoName || config.cover.logoPath || '';
  const coverObjectIds={logo:'coverObjectLogo',projectFields:'coverObjectProjectFields',divider:'coverObjectDivider',contacts:'coverObjectContacts',footerLine:'coverObjectFooterLine',footerClaim:'coverObjectFooterClaim',footerWeb:'coverObjectFooterWeb'};
  for(const [key,id] of Object.entries(coverObjectIds))$(id).checked=config.cover.objects?.[key]!==false;
  $('projectImageName').value = config.cover.projectImageName || config.cover.projectImagePath || '';
  $('coverWatermark').checked = config.cover.watermark !== false;
  $('coverImageOpacity').value = Number(config.cover.imageOpacity ?? .15);
  $('coverImageOpacityValue').textContent = `${Math.round(Number($('coverImageOpacity').value) * 100)} %`;
  $('coverImageScale').value = config.cover.imageScale || 'fill';
  $('coverImagePosition').value = config.cover.imagePosition || 'center';
  $('coverImageGrayscale').checked = config.cover.imageGrayscale === true;
  $('classificationEnabled').checked=config.documentClassification.enabled!==false;
  document.querySelectorAll('[data-classification-component]').forEach(input=>{input.checked=config.documentClassification.components[input.dataset.classificationComponent]!==false;input.disabled=config.documentClassification.enabled===false;});
  $('centralRevision').value=config.revision.active||'0';
  for (const [id, [key, type]] of Object.entries(layoutBindings)) {
    const element = $(id);
    const value = config.layoutDefaults[key];
    if (type === 'checkbox') element.checked = value !== false;
    else element.value = value ?? '';
  }
  for (const [id, [key, type]] of Object.entries(headerBindings)) {
    const element = $(id);
    const value = config.headerFooter[key];
    if (type === 'checkbox') element.checked = value !== false; else element.value = value ?? '';
  }
  toggleDefaultCustomSize();
  $('defaultFrameColorPicker').value = normalizeHexColor(config.layoutDefaults.frameColor, '#B10508');
  populateOfficeProfileFields();
  populateHeaderFooterEditor();
  populateGlobalPageNumbering();
  populateTypography();
  renderProjectContacts();
  populateNamingMask();
  renderRevisionState();
}

function buildDocumentName(sourceEntry = null, sourceConfig = config) {
  const naming = sourceConfig.documentNaming;
  if (!naming?.enabled) return String(sourceConfig.output?.filename || 'Statischer_Bericht.pdf').replace(/\.pdf$/i,'');
  const centralValue=key=>{const definition=CENTRAL_DOCUMENT_COMPONENTS[key];if(!definition)return'';return definition.revisionKey?String(sourceConfig.revision?.[definition.revisionKey]??''):String(sourceConfig.project?.[definition.projectKey]??'');};
  return (naming.order || []).filter(key => naming.components?.[key]?.enabled !== false).map(key => {
    const component=naming.components[key]||{};
    if(component.useCentralValue!==false){
      if(key==='description'&&sourceEntry)return String(sourceEntry.title||centralValue(key)).trim();
      return centralValue(key).trim();
    }
    return String(component.value||'').trim();
  }).filter(Boolean).join('_').replace(/[<>:"/\\|?*]+/g,'_');
}

function refreshSourceDocumentNames() {
  if (!config?.entries) return;
  for (const entry of config.entries.filter(item => item.type === 'file')) entry.generatedDocumentName = config.documentNaming?.applyToSources ? buildDocumentName(entry) : '';
}

function populateNamingMask() {
  const naming = config.documentNaming;
  $('namingEnabled').checked = naming.enabled !== false;
  $('namingSyncRevision').checked = true;
  $('namingSyncRevision').disabled = true;
  $('namingSyncRevision').title = 'Alle Komponenten verwenden standardmäßig die zentralen Projektdaten. Eine Abweichung muss in der jeweiligen Zeile ausdrücklich aktiviert werden.';
  $('namingApplyReport').checked = naming.applyToReport !== false;
  $('namingApplySources').checked = naming.applyToSources === true;
  const list = $('namingComponentList');
  for (const key of naming.order || []) {
    const row = list.querySelector(`[data-naming-key="${key}"]`); if (!row) continue;
    list.appendChild(row); const component = naming.components[key] || {};
    row.querySelector('.naming-enabled').checked = component.enabled !== false;
    const usesCentral=component.useCentralValue!==false;
    row.querySelector('.naming-value').value = usesCentral ? centralDocumentValue(key) : (component.value || '');
    row.querySelector('.naming-value').disabled = false;
    row.classList.toggle('central-linked',usesCentral);
    const override = row.querySelector('.naming-override');
    if (override) override.checked = !usesCentral;
    const datalist = row.querySelector('.naming-value').getAttribute('list');
    if (datalist && $(datalist)) $(datalist).innerHTML = (component.options || []).map(value => `<option value="${escapeHtml(value)}"></option>`).join('');
  }
  refreshSourceDocumentNames();
  $('documentNamePreview').textContent = buildDocumentName() || '—';
}

function moveNamingComponent(key, direction) {
  const order = config.documentNaming.order; const index = order.indexOf(key), target = index + direction;
  if (index < 0 || target < 0 || target >= order.length) return;
  [order[index],order[target]]=[order[target],order[index]]; populateNamingMask(); scheduleSave();
}

function isEditableRevisionWorkspace(revision=config?.revision){
  return Boolean(revision?.workspace&&revision.frozen!==true&&revision.workspace.targetRevision===revision.active);
}

function isCorrectionRevisionWorkspace(revision=config?.revision){return Boolean(revision?.correction&&revision.frozen!==true&&revision.correction.revision===revision.active);}

function inferredFrozenPdfPath(sourceConfig,code){
  const file=String(sourceConfig?.output?.filename||'').trim();return file?`Revisionen/Rev_${code}/${file.replace(/^.*[\\/]/,'')}`:'';
}

function reconcileFrozenRevisionCatalog(sourceConfig=config){
  const revision=sourceConfig?.revision;if(!revision)return null;
  revision.revisions=Array.isArray(revision.revisions)?revision.revisions:[];
  const code=normalizeRevisionCode(revision.active||'0'),record=revision.revisions.find(item=>item?.id===code&&item?.frozen===true)||null;
  revision.recovery||={status:'unchecked',issues:[],recovered:[],checkedAtUtc:''};
  if(!record&&revision.frozen===true){revision.recovery.status='required';revision.recovery.issues=[{revision:code,reason:'catalog-missing',expectedSnapshot:`Revisionen/Rev_${code}/bericht.snapshot.json`,expectedMetadata:`Revisionen/Rev_${code}/revision.json`,expectedArchive:`Revisionen/Rev_${code}/`}];}
  return record;
}

function revisionDiscoveryCodes(sourceConfig=config){
  const revision=sourceConfig?.revision||{},codes=new Set();
  const add=value=>{try{const code=normalizeRevisionCode(value);if(isValidRevisionCode(code))codes.add(code);}catch{}};
  if(revision.frozen===true)add(revision.active);add(revision.workspace?.baseRevision);add(revision.viewingRevision);
  for(const item of revision.revisions||[])add(item?.id);
  for(const event of revision.events||[])if(['freeze','thaw','historical-correction-opened','revision-catalog-recovered','revision-store-recovered'].includes(String(event?.type||'')))add(event?.revision);
  return [...codes].sort(window.DocdesignRevisionManager.compareCodes);
}

async function readRevisionJson(path){
  try{const bytes=await window.statik.readProjectFile(path),text=new TextDecoder('utf-8').decode(bytes),data=JSON.parse(text);return{found:true,path,data};}
  catch(error){return{found:false,path,error:error?.message||String(error)};}
}

async function projectFileExists(path){try{const info=await window.statik.projectFileInfo(path);return Boolean(info&&Number(info.length)>0);}catch{return false;}}

async function discoverArchivedRevision(code,sourceConfig=config){
  const dir=`Revisionen/Rev_${code}`,snapshotPath=`${dir}/bericht.snapshot.json`,metadataPath=`${dir}/revision.json`;
  const [snapshotResult,metadataResult]=await Promise.all([readRevisionJson(snapshotPath),readRevisionJson(metadataPath)]);
  if(!snapshotResult.found)return{status:'incomplete',revision:code,reason:'snapshot-missing',expectedSnapshot:snapshotPath,expectedMetadata:metadataPath,expectedArchive:dir,details:snapshotResult.error};
  const snapshot=snapshotResult.data;if(!snapshot?.revision)return{status:'incomplete',revision:code,reason:'snapshot-invalid',expectedSnapshot:snapshotPath,expectedMetadata:metadataPath,expectedArchive:dir,details:'Snapshot enthält keine Revisionsdaten.'};
  const snapshotRecord=(snapshot.revision.revisions||[]).find(item=>item?.id===code),metadata=metadataResult.found?metadataResult.data:null;
  const record=window.DocdesignRevisionManager.clone(metadata||snapshotRecord||{});record.id=code;record.frozen=true;record.description=record.description||snapshot.revision.description||(code==='0'?'Erstausgabe':'');record.date=record.date||snapshot.project?.date||'';record.stateSnapshot=snapshot;record.baselineManifest=record.baselineManifest||snapshotRecord?.baselineManifest||snapshot.revision.baselineManifest||null;
  const pdfCandidates=[record.pdfPath,snapshotRecord?.pdfPath,snapshot.revision.pdfPath,snapshot.revision.archivedPdfPath,snapshot.output?.filename?`${dir}/${String(snapshot.output.filename).replace(/^.*[\\/]/,'')}`:'',sourceConfig.output?.filename?`${dir}/${String(sourceConfig.output.filename).replace(/^.*[\\/]/,'')}`:''].filter(Boolean);
  let pdfPath='';for(const candidate of [...new Set(pdfCandidates)])if(await projectFileExists(candidate)){pdfPath=candidate;break;}
  if(!pdfPath)return{status:'incomplete',revision:code,reason:'pdf-missing',expectedSnapshot:snapshotPath,expectedMetadata:metadataPath,expectedArchive:dir,pdfCandidates,details:'Snapshot wurde gefunden, aber keine zugehörige archivierte PDF.'};
  record.pdfPath=pdfPath;record.recoveredFromArchive=true;record.recoveredAtUtc=new Date().toISOString();return{status:'verified',revision:code,record,snapshotPath,metadataPath:metadataResult.found?metadataPath:'',pdfPath};
}

async function recoverRevisionStore({persist=true,showResult=false}={}){
  const revision=config.revision,codes=revisionDiscoveryCodes(config),recovered=[],issues=[];let changed=false;
  revision.recovery={status:'checking',issues:[],recovered:[],checkedAtUtc:new Date().toISOString()};renderRevisionRecoveryState();
  for(const code of codes){
    const discovery=await discoverArchivedRevision(code,config),existing=(revision.revisions||[]).find(item=>item?.id===code&&item?.frozen===true);
    if(discovery.status==='verified'){
      if(!existing){revision.revisions.push(discovery.record);changed=true;}else{for(const key of ['stateSnapshot','baselineManifest','pdfPath','date','description'])if((existing[key]===undefined||existing[key]===null||existing[key]==='')&&discovery.record[key]!==undefined){existing[key]=window.DocdesignRevisionManager.clone(discovery.record[key]);changed=true;}}
      recovered.push({revision:code,snapshotPath:discovery.snapshotPath,pdfPath:discovery.pdfPath});
    }else issues.push(discovery);
  }
  revision.revisions=(revision.revisions||[]).filter((item,index,array)=>item?.frozen===true&&array.findIndex(other=>other?.id===item.id&&other?.frozen===true)===index).sort((a,b)=>window.DocdesignRevisionManager.compareCodes(a.id,b.id));
  revision.recovery={status:issues.length?'required':'ok',issues,recovered,checkedAtUtc:new Date().toISOString()};
  if(changed){revision.events||=[];revision.events.push({timestampUtc:new Date().toISOString(),revision:revision.active,type:'revision-store-recovered',message:`${recovered.length} eingefrorene Revision(en) aus vorhandenen Archivdaten validiert/wiederhergestellt`});}
  if(persist&&(changed||issues.length)){const saved=await window.statik.saveProject(config);config=saved.config;ensureConfigShape();}
  renderRevisionState();
  if(showResult){if(issues.length)await window.statik.showNotice({title:'Revisions-Recovery erforderlich',message:revisionRecoveryDiagnosis(issues)});else await window.statik.showNotice({title:'Revisionsspeicher geprüft',message:`${recovered.length} eingefrorene Revision(en) wurden anhand vorhandener Snapshots und PDFs validiert.`});}
  return revision.recovery;
}

function revisionRecoveryDiagnosis(issues=config.revision?.recovery?.issues||[]){return issues.map(issue=>`Revision ${issue.revision}: ${issue.reason}\nErwarteter Snapshot: ${issue.expectedSnapshot}\nErwarteter Archivordner: ${issue.expectedArchive}${issue.pdfCandidates?.length?`\nGeprüfte PDF-Pfade: ${issue.pdfCandidates.join(', ')}`:''}${issue.details?`\nDiagnose: ${issue.details}`:''}`).join('\n\n');}

async function resolveFrozenRevisionByCode(code){
  let record=(config.revision.revisions||[]).find(item=>item?.id===code&&item?.frozen===true&&item.stateSnapshot&&item.pdfPath);if(record&&await projectFileExists(record.pdfPath))return record;
  const discovery=await discoverArchivedRevision(code,config);if(discovery.status==='verified'){const existing=(config.revision.revisions||[]).find(item=>item?.id===code);if(existing)Object.assign(existing,discovery.record);else config.revision.revisions.push(discovery.record);config.revision.recovery||={};config.revision.recovery.status='ok';config.revision.recovery.issues=(config.revision.recovery.issues||[]).filter(item=>item.revision!==code);config=(await window.statik.saveProject(config)).config;ensureConfigShape();renderRevisionState();return(config.revision.revisions||[]).find(item=>item?.id===code&&item?.frozen===true);}
  config.revision.recovery||={};config.revision.recovery.status='required';config.revision.recovery.issues=[...(config.revision.recovery.issues||[]).filter(item=>item.revision!==code),discovery];renderRevisionRecoveryState();return null;
}

const REVISION_COLORS=['#3B6FB6','#B64A45','#B88900','#3D8B5A','#7258A5','#25858A','#C06A2B','#8C4B79','#557A35','#476A8A'];
function revisionColor(code){const normalized=normalizeRevisionCode(code||'0');if(normalized==='0')return{code:'0',color:'#8A8A8A',background:'#F5F5F5'};let ordinal=0;for(const char of normalized)ordinal=ordinal*26+(char.charCodeAt(0)-64);const color=REVISION_COLORS[(ordinal-1)%REVISION_COLORS.length],hex=color.slice(1),rgb=[0,2,4].map(index=>parseInt(hex.slice(index,index+2),16));return{code:normalized,color,background:`rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.075)`};}
function ensureRevisionColor(code,revision=config.revision){const normalized=normalizeRevisionCode(code||'0');if(normalized==='0')return revisionColor('0');revision.colorMap||={};revision.colorMap[normalized]||=revisionColor(normalized).color;const info=revisionColor(normalized);return{...info,color:revision.colorMap[normalized]};}

function revisionTagForEntry(entry){const code=normalizeRevisionCode(entry?.lastChangedRevision||'0');return code==='0'?null:ensureRevisionColor(code);}

function markEntriesForRevision(targetConfig,changes,revisionCode,baseSnapshot=null){
  const code=normalizeRevisionCode(revisionCode),changedIds=new Set(),changedDocuments=new Set();
  for(const change of changes||[]){if(change.status==='removed')continue;if(change.entryId)changedIds.add(change.entryId);if(change.documentId&&change.documentId!=='__structure')changedDocuments.add(change.documentId);}
  const baseEntries=new Map((baseSnapshot?.entries||[]).map(entry=>[entry.id,entry]));
  for(const entry of targetConfig.entries||[]){
    const previous=baseEntries.get(entry.id),structural=!previous||previous.title!==entry.title||Number(previous.level||1)!==Number(entry.level||1)||previous.include!==entry.include||previous.ignored!==entry.ignored||JSON.stringify(previous.pageSelection||null)!==JSON.stringify(entry.pageSelection||null)||(baseSnapshot?.entries||[]).findIndex(item=>item.id===entry.id)!==(targetConfig.entries||[]).findIndex(item=>item.id===entry.id);
    if(changedIds.has(entry.id)||changedDocuments.has(entry.documentId||entry.id)||structural)entry.lastChangedRevision=code;
  }
  ensureRevisionColor(code,targetConfig.revision);return targetConfig;
}

function renderRevisionColorLegend(entries=structureEntries()){
  const legend=$('revisionColorLegend');if(!legend)return;
  const codes=[...new Set(entries.map(entry=>normalizeRevisionCode(entry.lastChangedRevision||'0')).filter(code=>code!=='0'))].sort(window.DocdesignRevisionManager.compareCodes);
  legend.classList.toggle('hidden',!codes.length);legend.innerHTML=codes.length?`<strong>Revisionsfarben:</strong>${codes.map(code=>{const info=ensureRevisionColor(code);return`<span class="revision-color-key" title="Aktueller Objektstand zuletzt in Revision ${escapeHtml(code)} geändert oder neu"><i class="revision-color-swatch" style="--revision-color:${info.color}"></i>Rev. ${escapeHtml(code)}</span>`;}).join('')}`:'';
}

function annotateHistoricalRemovals(snapshot,selectedCode,allRevisions){
  for(const entry of snapshot.entries||[])delete entry.removedInRevision;
  const later=(allRevisions||[]).filter(item=>item.frozen===true&&window.DocdesignRevisionManager.compareCodes(item.id,selectedCode)>0).sort((a,b)=>window.DocdesignRevisionManager.compareCodes(a.id,b.id));
  for(const record of later)for(const change of record.changes||[])if(change.status==='removed'){const entry=(snapshot.entries||[]).find(item=>(item.documentId||item.id)===change.documentId||item.id===change.entryId);if(entry&&!entry.removedInRevision)entry.removedInRevision=record.id;}
  return snapshot;
}

function createEditableRevisionWorkspace(frozenConfig,baseRevision=frozenConfig?.revision?.active){
  const workspace=window.DocdesignRevisionManager.clone(frozenConfig),base=normalizeRevisionCode(baseRevision||'0');
  let target;try{target=nextStandardRevisionCode(base);}catch{return null;}
  workspace.revision.active=target;workspace.revision.frozen=false;workspace.revision.description='';workspace.revision.pendingChanges=[];
  workspace.revision.workspace={baseRevision:base,targetRevision:target,createdAtUtc:new Date().toISOString(),changesReviewed:false};
  workspace.revision.viewingRevision=null;
  workspace.revision.revisions=(workspace.revision.revisions||[]).filter(item=>item?.frozen===true||item?.id!==target);
  workspace.revision.events||=[];workspace.revision.events.push({timestampUtc:new Date().toISOString(),revision:target,type:'workspace-created',message:`Bearbeitbarer Arbeitsstand für Revision ${target} auf Basis der eingefrorenen Revision ${base} angelegt`});
  return workspace;
}

function historicalRevisionSnapshot(record,currentConfig=config){
  const snapshot=record?.stateSnapshot?window.DocdesignRevisionManager.clone(record.stateSnapshot):window.DocdesignRevisionManager.clone(currentConfig);
  snapshot.revision||={};snapshot.revision.active=record?.id||snapshot.revision.active||'0';snapshot.revision.frozen=true;snapshot.revision.description=record?.description||snapshot.revision.description||'';snapshot.revision.workspace=null;snapshot.revision.viewingRevision=record?.id||'';
  snapshot.revision.revisions=window.DocdesignRevisionManager.clone(currentConfig.revision?.revisions||[]);
  snapshot.revision.events=window.DocdesignRevisionManager.clone(currentConfig.revision?.events||[]);
  snapshot.revision.colorMap=window.DocdesignRevisionManager.clone(currentConfig.revision?.colorMap||{});
  return annotateHistoricalRemovals(snapshot,record?.id||snapshot.revision.active,snapshot.revision.revisions);
}

function workspaceBaseRecord(revision=config?.revision){return(revision?.revisions||[]).find(item=>item.id===revision?.workspace?.baseRevision&&item.frozen===true)||null;}
function correctionRecord(revision=config?.revision){return(revision?.revisions||[]).find(item=>item.id===revision?.correction?.revision&&item.frozen===true)||null;}

function cleanEmbeddedWorkspace(source){const copy=window.DocdesignRevisionManager.clone(source);if(copy.revision){delete copy.revision.correction;delete copy.revision.suspendedWorkspace;copy.revision.viewingRevision=null;}return copy;}

function createHistoricalCorrectionWorkspace(historicalConfig,record,reason,suspendedWorkspace=null){
  const correction=window.DocdesignRevisionManager.clone(historicalConfig),code=normalizeRevisionCode(record.id),later=(historicalConfig.revision.revisions||[]).filter(item=>item.frozen===true&&window.DocdesignRevisionManager.compareCodes(item.id,code)>0).map(item=>item.id).sort(window.DocdesignRevisionManager.compareCodes);
  correction.revision.active=code;correction.revision.frozen=false;correction.revision.workspace=null;correction.revision.viewingRevision=null;
  correction.revision.correction={revision:code,openedAtUtc:new Date().toISOString(),reason:String(reason||'').trim(),laterRevisions:later,recoveryPoint:{createdAtUtc:new Date().toISOString(),reason:String(reason||'').trim(),stateSnapshot:window.DocdesignRevisionManager.clone(record.stateSnapshot||historicalConfig),pdfPath:record.pdfPath||''}};
  if(suspendedWorkspace)correction.revision.suspendedWorkspace=cleanEmbeddedWorkspace(suspendedWorkspace);
  const own=correction.revision.revisions.find(item=>item.id===code);if(own){own.thawRecoveryPoints||=[];own.thawRecoveryPoints.push(window.DocdesignRevisionManager.clone(correction.revision.correction.recoveryPoint));}
  for(const item of correction.revision.revisions||[])if(later.includes(item.id)){item.requiresReviewDueToCorrection=true;item.correctionBaseRevision=code;item.reviewReason=`Revision ${code} wurde nachträglich zur Korrektur geöffnet`;}
  correction.revision.events||=[];correction.revision.events.push({timestampUtc:new Date().toISOString(),revision:code,type:'thaw',message:`Historische Revision ${code} bewusst als Korrektur-Arbeitsstand geöffnet; Original gesichert; spätere Revisionen ${later.join(', ')||'keine'} sind neu zu prüfen`});
  return correction;
}

function mergeCommittedCorrectionIntoWorkspace(committedCorrection,suspendedWorkspace){
  const restored=cleanEmbeddedWorkspace(suspendedWorkspace);restored.revision.revisions=window.DocdesignRevisionManager.clone(committedCorrection.revision.revisions||[]);restored.revision.events=window.DocdesignRevisionManager.clone(committedCorrection.revision.events||[]);restored.revision.colorMap=window.DocdesignRevisionManager.clone(committedCorrection.revision.colorMap||{});return restored;
}

function renderRevisionRecoveryState(){
  const panel=$('revisionRecoveryPanel');if(!panel)return;
  const recovery=config?.revision?.recovery||{status:'unchecked',issues:[],recovered:[]},issues=recovery.issues||[];
  panel.className=`revision-recovery-panel ${recovery.status==='ok'?'ok':recovery.status==='required'?'error':''}${recovery.status==='unchecked'&&!config?.revision?.frozen?' hidden':''}`;
  $('revisionRecoveryBtn').disabled=recovery.status==='checking';
  if(recovery.status==='checking'){$('revisionRecoveryTitle').textContent='Revisionsspeicher wird geprüft …';$('revisionRecoveryMessage').textContent='Snapshots, Metadaten und archivierte PDFs werden anhand der tatsächlichen Projektdateien validiert.';return;}
  if(recovery.status==='required'){$('revisionRecoveryTitle').textContent='Snapshot unvollständig / Recovery erforderlich';$('revisionRecoveryMessage').textContent=revisionRecoveryDiagnosis(issues);return;}
  if(recovery.status==='ok'){$('revisionRecoveryTitle').textContent='Revisionsspeicher geprüft';$('revisionRecoveryMessage').textContent=`${(recovery.recovered||[]).length} Archivstand/-stände anhand vorhandener Snapshots und PDFs validiert.`;return;}
  $('revisionRecoveryTitle').textContent='Revisionsspeicher noch nicht geprüft';$('revisionRecoveryMessage').textContent='Prüft Archivordner, Snapshots, Metadaten und PDFs, ohne historische Daten zu überschreiben.';
}

async function preserveCorrectionRecoveryPdf(candidate){
  const recovery=candidate?.revision?.correction?.recoveryPoint;if(!recovery?.pdfPath||recovery.backupPdfPath)return recovery?.backupPdfPath||'';
  const bytes=await window.statik.readProjectFile(recovery.pdfPath),stamp=new Date().toISOString().replace(/[-:.TZ]/g,'').slice(0,14),code=candidate.revision.correction.revision;
  const backup=await window.statik.writeGeneratedAsset(bytes,`Revision_${code}_Wiederherstellung_${stamp}.pdf`,'pdf');
  recovery.backupPdfPath=backup.sourcePath;recovery.originalPdfPath=recovery.pdfPath;
  const record=(candidate.revision.revisions||[]).find(item=>item.id===code);const point=record?.thawRecoveryPoints?.at(-1);if(point){point.backupPdfPath=recovery.backupPdfPath;point.originalPdfPath=recovery.pdfPath;}
  return recovery.backupPdfPath;
}

function renderRevisionState() {
  const revision = config.revision;
  reconcileFrozenRevisionCatalog(config);
  const workspace=isEditableRevisionWorkspace(revision),correction=isCorrectionRevisionWorkspace(revision),history=revisionViewMode==='history'||Boolean(revision.viewingRevision),readOnly=history||(!workspace&&!correction&&revision.frozen===true);
  if($('centralRevision'))$('centralRevision').value=revision.active||'0';
  $('revisionBadge').textContent = history?`Revision ${revision.active} · eingefroren`:correction?`Korrektur Revision ${revision.active} · bearbeitbar`:workspace?`Arbeitsstand Revision ${revision.active} · bearbeitbar`:`Revision ${revision.active||'0'} · ${revision.frozen?'eingefroren':'bearbeitbar'}`;
  $('revisionModeBanner').className=`revision-mode-banner ${history?'history':workspace?'workspace':''}`;
  $('revisionModeBanner').innerHTML=history?`<strong>Revision ${escapeHtml(revision.active)} – eingefroren</strong><span>Historischer Stand, schreibgeschützt</span>`:correction?`<strong>Korrektur-Arbeitsstand Revision ${escapeHtml(revision.active)} – bearbeitbar</strong><span>Spätere Revisionen ${escapeHtml((revision.correction.laterRevisions||[]).join(', ')||'keine')} sind danach neu zu prüfen</span>`:workspace?`<strong>Arbeitsstand für Revision ${escapeHtml(revision.active)} – bearbeitbar</strong><span>Basis: eingefrorene Revision ${escapeHtml(revision.workspace.baseRevision)}</span>`:`<strong>Revision ${escapeHtml(revision.active||'0')} – ${revision.frozen?'eingefroren':'bearbeitbar'}</strong><span>${revision.frozen?'Historischer Stand':'Erstausgabe vor dem ersten Einfrieren'}</span>`;
  $('activeRevisionId').value = revision.active || '0'; $('revisionDescription').value = revision.description || '';
  $('activeRevisionId').setCustomValidity(isValidRevisionCode(revision.active) ? '' : 'Zulässig sind 0, A-Z oder AA-ZZ.');
  $('activeRevisionId').disabled = readOnly||workspace;
  $('revisionDescription').disabled=readOnly;
  $('freezeRevisionBtn').disabled = readOnly||(workspace&&!revision.workspace.changesReviewed); $('thawRevisionBtn').disabled = !readOnly;
  $('thawRevisionBtn').textContent='Revision wieder zur Bearbeitung öffnen';
  $('detectChangesBtn').disabled = !workspace||history;
  let nextCode = null;
  try { nextCode = nextStandardRevisionCode(revision.active); } catch (_) { }
  $('nextRevisionBtn').disabled = !readOnly||!nextCode||correction;
  $('nextRevisionBtn').textContent = nextCode ? `Arbeitsstand für Revision ${nextCode} anlegen` : 'Keine Revision nach ZZ';
  $('returnWorkspaceBtn').classList.toggle('hidden',!history||!editableWorkspaceBeforeHistory);
  if(editableWorkspaceBeforeHistory)$('returnWorkspaceBtn').textContent=`Zum Arbeitsstand Revision ${editableWorkspaceBeforeHistory.revision?.active||''} zurückkehren`;
  $('revisionReadonlyNote').classList.toggle('hidden', !readOnly);
  $('revisionWorkspaceNote').classList.toggle('hidden',(!workspace&&!correction)||history);
  if(correction)$('revisionWorkspaceNote').textContent=`Bewusster Korrektur-Arbeitsstand für Revision ${revision.active}. Der eingefrorene Originalstand bleibt als Wiederherstellungspunkt erhalten. Spätere Revisionen ${(revision.correction.laterRevisions||[]).join(', ')||'keine'} sind neu zu prüfen.`;
  else if(workspace)$('revisionWorkspaceNote').textContent='Dieser Arbeitsstand ist bearbeitbar. „Änderungen prüfen“ vergleicht ihn gegen die zuletzt eingefrorene historische Revision.';
  for(const id of ['saveBtn','rescanBtn','previewBtn','buildBtn'])if($(id))$(id).disabled=history;
  const pending=revision.pendingChanges||[];
  $('revisionPendingSummary').classList.toggle('hidden',!pending.length);
  $('revisionPendingSummary').innerHTML=pending.length?`<strong>${pending.length} bestätigte Änderung(en) für Revision ${escapeHtml(revision.active)}</strong><span>${pending.filter(item=>item.status==='new').length} neu · ${pending.filter(item=>item.status==='changed').length} geändert · ${pending.filter(item=>item.status==='removed').length} entfallen</span>`:'';
  $('revisionList').innerHTML = (revision.revisions || []).filter(item=>item.frozen===true).slice().sort((a,b)=>window.DocdesignRevisionManager.compareCodes(a.id,b.id)).map(item => `<div class="revision-row"><strong>${escapeHtml(item.id)}</strong><span>${escapeHtml(item.date || '')}</span><span>${escapeHtml(item.description || '')}${item.requiresReviewDueToCorrection?` <em class="revision-review-warning" title="${escapeHtml(item.reviewReason||'Nach historischer Korrektur neu zu prüfen')}">neu zu prüfen</em>`:''}</span><span class="revision-row-actions"><span>eingefroren</span><button class="btn small secondary view-revision-state" type="button" data-revision-id="${escapeHtml(item.id)}">Stand anzeigen</button><button class="btn small danger thaw-revision-state" type="button" data-revision-id="${escapeHtml(item.id)}">Revision wieder zur Bearbeitung öffnen</button>${item.pdfPath?`<button class="btn small secondary view-revision-pdf" type="button" data-revision-id="${escapeHtml(item.id)}">PDF anzeigen</button>`:''}</span></div>`).join('') || '<div class="revision-row">Noch keine eingefrorene Revision</div>';
  $('revisionEventList').innerHTML = [...(revision.events || [])].reverse().map(item => `<div class="revision-event"><span>${escapeHtml(item.timestampUtc || '')}</span><strong>${escapeHtml(item.revision || '')}</strong><span>${escapeHtml(item.type || '')}</span><span>${escapeHtml(item.message || '')}</span></div>`).join('') || '<div class="revision-event">Noch kein Revisionsereignis</div>';
  document.body.classList.toggle('revision-frozen',readOnly);
  renderRevisionRecoveryState();
}

function applyLoadedProject(result, successMessage = 'Projekt geladen') {
  queueNativePreviewUnload();
  config = result.config;
  ensureConfigShape();
  revisionViewMode='current';editableWorkspaceBeforeHistory=null;
  projectRoot = result.projectRoot;
  $('projectFolderInput').value = projectRoot;
  $('projectPath').textContent = projectRoot;
  $('projectPath').title = projectRoot;
  updateCompactProjectSummary();
  populateProjectFields();
  selectedId = config.entries[0]?.id || null;
  selectedIds = selectedId ? new Set([selectedId]) : new Set();
  lastSelectedId = selectedId;
  renderEntries();
  $('saveState').textContent = 'Gespeichert';
  previewOutputUrl = '';
  previewFinalPageModel = null;
  $('previewBody').classList.add('hidden');
  $('previewPlaceholder').classList.remove('hidden');
  $('previewMeta').textContent = 'Noch keine Vorschau für diesen Projektordner erzeugt';
  const warning = result.warnings?.join(' · ');
  setStatus(warning || (result.created ? 'bericht.yaml wurde im ausgewählten Projektordner angelegt' : successMessage), warning ? 'error' : 'ok');
  if(config.uiState?.centralDataMigrationConflicts?.length)setTimeout(resolveCentralDataMigrationConflicts,0);
  else if(config.uiState?.centralDataMigrationNeedsSave)setTimeout(()=>{delete config.uiState.centralDataMigrationNeedsSave;scheduleSave();},0);
  setTimeout(()=>initializeRevisionStoreAfterLoad().catch(error=>{console.error('Revisionsspeicher-Migration fehlgeschlagen',error?.stack||error);setStatus(`Revisionsspeicher konnte nicht vollständig geprüft werden: ${error?.message||error}`,'warning');}),0);
  refreshRecentProjects().catch(()=>{});
}

async function initializeRevisionStoreAfterLoad(){
  const recovery=await recoverRevisionStore({persist:true,showResult:false});
  const validFrozen=(config.revision.revisions||[]).filter(item=>item.frozen===true&&item.stateSnapshot&&item.pdfPath).sort((a,b)=>window.DocdesignRevisionManager.compareCodes(a.id,b.id)),activeRecord=validFrozen.find(item=>item.id===config.revision.active),latestRecord=validFrozen.at(-1);
  if(config.revision?.frozen===true&&activeRecord&&latestRecord&&recovery.status!=='required')await activateNextRevisionWorkspace({automatic:true,baseRevision:latestRecord.id});
  else if(recovery.status==='required')setStatus('Snapshot unvollständig / Revisions-Recovery erforderlich – Details in der Revisionsverwaltung','warning');
  return recovery;
}

function updateCompactProjectSummary() {
  if (!config) return;
  $('compactProjectTitle').textContent = config.project?.projectName || config.project?.title || 'Projekt';
  $('compactProjectMeta').textContent = [config.project?.projectNumber, config.project?.date].filter(Boolean).join(' · ') || '—';
  $('compactFolderName').textContent = projectRoot ? projectRoot.replace(/\\/g,'/').split('/').filter(Boolean).at(-1) || projectRoot : '—';
  $('compactProjectSummary').title = projectRoot || '';
}

function applyTopPanelState() {
  $('projectInfoPanel').classList.toggle('hidden', !projectInfoOpen);
  document.body.classList.toggle('project-info-open', projectInfoOpen);
  $('detailsPanel').classList.toggle('hidden', !reportSettingsOpen);
  document.body.classList.toggle('details-open', reportSettingsOpen);
  $('toggleProjectInfoBtn').classList.toggle('primary', projectInfoOpen);
  $('detailsToggle').classList.toggle('primary', reportSettingsOpen);
}

function toggleProjectInfo() { projectInfoOpen=!projectInfoOpen; localStorage.setItem('docdesign.projectInfoOpen',String(projectInfoOpen)); applyTopPanelState(); }

function formatRecentProjectTime(value) {
  if(!value)return 'Noch nicht geöffnet';
  const date=new Date(value);if(Number.isNaN(date.getTime()))return value;
  return new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short'}).format(date);
}

function renderRecentProjects(result=recentProjectsState) {
  recentProjectsState={projects:Array.isArray(result?.projects)?result.projects:[],projectLibraryRoot:result?.projectLibraryRoot||''};
  $('projectLibraryRootLabel').textContent=recentProjectsState.projectLibraryRoot||'Kein Projekt-Stammverzeichnis gewählt';
  $('projectLibraryRootLabel').title=recentProjectsState.projectLibraryRoot||'';
  const projects=recentProjectsState.projects;
  $('recentProjectsList').innerHTML=projects.length?projects.map(item=>{
    const current=String(item.path||'').toLowerCase()===String(projectRoot||'').toLowerCase();
    const activity=item.lastActivityUtc||item.lastEditedUtc||item.lastOpenedUtc||item.discoveredUtc;
    return `<article class="recent-project-card${item.missing?' missing':''}${current?' current':''}" data-project-path="${escapeHtml(item.path||'')}"><strong title="${escapeHtml(item.name||'Projekt')}">${escapeHtml(item.name||'Projekt')}</strong><small title="${escapeHtml(item.path||'')}">${escapeHtml(item.path||'')}</small><small class="recent-project-time">${item.missing?'<span class="recent-project-status">Pfad fehlt oder wurde verschoben</span>':current?'Aktuell geöffnet':`Zuletzt: ${escapeHtml(formatRecentProjectTime(activity))}`}</small><div class="recent-project-buttons"><button class="btn primary recent-project-open" type="button" ${item.missing||current?'disabled':''}>Öffnen</button><button class="btn ghost danger recent-project-remove" type="button">Entfernen</button></div></article>`;
  }).join(''):'<div class="recent-project-empty">Noch keine Docdesign-Projekte erfasst. Öffne einen Projektordner oder wähle ein Stammverzeichnis und starte „Projekte finden“.</div>';
}

async function refreshRecentProjects() {
  renderRecentProjects(await window.statik.listRecentProjects());
}

async function openRecentProject(path) {
  if(busy)return;clearTimeout(saveTimer);await saveProject(false);setBusy(true,'Projekt wird geöffnet');
  try { applyLoadedProject(await window.statik.openRecentProject(path),'Projekt aus „Zuletzt bearbeitet“ geöffnet'); }
  catch(error){showError('Projekt konnte nicht geöffnet werden',error);await refreshRecentProjects().catch(()=>{});}
  finally{setBusy(false);}
}

async function removeRecentProject(path) {
  try { renderRecentProjects(await window.statik.removeRecentProject(path));setStatus('Projekt wurde nur aus der lokalen Liste entfernt. Der Projektordner bleibt unverändert.'); }
  catch(error){showError('Projekteintrag konnte nicht entfernt werden',error);}
}

async function selectProjectLibraryRoot() {
  try { const result=await window.statik.selectProjectLibraryRoot();if(!result.cancelled){renderRecentProjects(result);setStatus('Projekt-Stammverzeichnis gespeichert. Mit „Projekte finden“ wird nur dieser Ordner durchsucht.');} }
  catch(error){showError('Stammverzeichnis konnte nicht gewählt werden',error);}
}

async function scanProjectLibrary() {
  if(busy)return;setBusy(true,'Docdesign-Projekte werden gesucht');$('busyMessage').textContent='Das gewählte Stammverzeichnis wird begrenzt nach bericht.yaml durchsucht …';
  try { const result=await window.statik.scanProjectLibrary();renderRecentProjects(result);setStatus(`${result.found||0} Docdesign-Projekt(e) im Stammverzeichnis gefunden${result.limitReached?' (Sicherheitsgrenze erreicht)':''}.`,result.limitReached?'warning':'ok'); }
  catch(error){showError('Projekt-Stammverzeichnis konnte nicht durchsucht werden',error);}
  finally{setBusy(false);}
}

async function changeProjectFolder(pathFromInput = null) {
  if (busy) return;
  clearTimeout(saveTimer);
  await saveProject(false);
  setBusy(true, pathFromInput === null ? 'Projektordner auswählen' : 'Projektordner wird gewechselt');
  $('busyMessage').textContent = pathFromInput === null
    ? 'Der Windows-Ordnerauswahldialog wird geöffnet …'
    : 'Der angegebene Ordner und seine Unterordner werden eingelesen …';
  try {
    const result = pathFromInput === null
      ? await window.statik.selectProjectFolder()
      : await window.statik.setProjectFolder(String(pathFromInput).trim());
    if (result.cancelled) {
      setStatus('Ordnerauswahl abgebrochen');
      return;
    }
    applyLoadedProject(result, 'Projektordner gewechselt');
    await refreshRecentProjects();
  } catch (error) {
    showError('Projektordner konnte nicht geöffnet werden', error);
  } finally {
    setBusy(false);
  }
}

function bindProjectFields() {
  for (const [id, [group, key]] of Object.entries(projectBindings)) {
    const element = $(id);
    const eventName = element.type === 'checkbox' ? 'change' : 'input';
    element.addEventListener(eventName, () => {
      let value = element.type === 'checkbox' ? element.checked : element.value;
      if (element.type === 'number') value = Number(value);
      writeBindingValue(group,key,value);
      if(id==='modalDocumentNumber')synchronizeReportDocumentNumber(value);
      if(group==='headerFooter'){ 
        if(key==='enabled'){const selected=config.headerFooter.position==='header'?'header':'footer';config.headerFooter[selected].enabled=Boolean(value);if(!value){config.headerFooter.header.enabled=false;config.headerFooter.footer.enabled=false;}}
        if(key==='position'&&config.headerFooter.enabled!==false){config.headerFooter.header.enabled=value==='header';config.headerFooter.footer.enabled=value!=='header';}
        const selected=config.headerFooter.position==='header'?config.headerFooter.header:config.headerFooter.footer;
        if(key==='showDocumentName')selected.left=value?'{Dokumentname}':'';
        if(key==='showProject')selected.center=value?'{Projektname}':'';
        if(key==='showDate')selected.right=value?'{Datum} · Seite {Seite} von {SeitenGesamt}':'Seite {Seite} von {SeitenGesamt}';
        populateHeaderFooterEditor();
      }
      syncBoundControls(group,key,value,id);
      if (group === 'project') { updateCompactProjectSummary(); populateNamingMask(); invalidatePreview('Projektdaten geändert – Vorschau aktualisieren'); }
      if (group === 'contact') { renderProjectContacts(); invalidatePreview('Kontaktdaten geändert – Vorschau aktualisieren'); }
      if(id==='outputShowCoverPageNumber')config.output.numberCoverPage=Boolean(value);
      if (id === 'outputToc') renderEntries();
      scheduleSave();
    });
  }
  $('centralRevision').addEventListener('input',event=>{
    const value=normalizeRevisionCode(event.target.value);event.target.value=value;
    if(!isValidRevisionCode(value)){event.target.setCustomValidity('Zulässig sind 0, A-Z oder AA-ZZ.');return;}
    event.target.setCustomValidity('');setActiveRevisionCode(value);renderRevisionState();populateNamingMask();invalidatePreview('Revision geändert – Vorschau aktualisieren');scheduleSave();
  });
  $('classificationEnabled').addEventListener('change',event=>{config.documentClassification.enabled=event.target.checked;document.querySelectorAll('[data-classification-component]').forEach(input=>input.disabled=!event.target.checked);invalidatePreview('Dokumentklassifikation geändert – Vorschau aktualisieren');scheduleSave();});
  document.querySelectorAll('[data-classification-component]').forEach(input=>input.addEventListener('change',event=>{config.documentClassification.components[event.target.dataset.classificationComponent]=event.target.checked;invalidatePreview('Dokumentklassifikation geändert – Vorschau aktualisieren');scheduleSave();}));
  document.querySelectorAll('.project-field-enabled').forEach(checkbox => {
    checkbox.addEventListener('change', event => {
      const key = event.target.closest('.project-field-row').dataset.projectKey;
      config.projectFieldSettings.enabled[key] = event.target.checked;
      invalidatePreview('Deckblattfelder geändert – Vorschau aktualisieren');
      scheduleSave();
    });
  });
  document.querySelectorAll('.field-up, .field-down').forEach(button => {
    button.addEventListener('click', event => {
      const row = event.target.closest('.project-field-row');
      moveProjectField(row.dataset.projectKey, event.target.classList.contains('field-up') ? -1 : 1);
    });
  });
  for (const id of ['namingEnabled','namingSyncRevision','namingApplyReport','namingApplySources']) {
    $(id).addEventListener('change', event => {
      const key = {namingEnabled:'enabled',namingSyncRevision:'syncRevision',namingApplyReport:'applyToReport',namingApplySources:'applyToSources'}[id];
      config.documentNaming[key] = event.target.checked; populateNamingMask(); scheduleSave();
    });
  }
  document.querySelectorAll('.naming-row').forEach(row => {
    const key = row.dataset.namingKey;
    row.querySelector('.naming-enabled').addEventListener('change', event => { config.documentNaming.components[key].enabled=event.target.checked; populateNamingMask(); scheduleSave(); });
    row.querySelector('.naming-value').addEventListener('input', event => {
      const component=config.documentNaming.components[key];
      if(component.useCentralValue!==false){
        try{writeCentralDocumentValue(key,event.target.value);event.target.setCustomValidity('');}
        catch(error){event.target.setCustomValidity(error.message);return;}
        const definition=CENTRAL_DOCUMENT_COMPONENTS[key];
        if(definition?.projectKey)syncBoundControls('project',definition.projectKey,centralDocumentValue(key));
        if(key==='revision')renderRevisionState();
        if(key==='description')updateCompactProjectSummary();
      }else component.value=event.target.value;
      $('documentNamePreview').textContent=buildDocumentName()||'—';invalidatePreview('Dokumentdaten geändert – Vorschau aktualisieren');scheduleSave();
    });
    row.querySelector('.naming-up').addEventListener('click', event => { event.preventDefault(); moveNamingComponent(key,-1); });
    row.querySelector('.naming-down').addEventListener('click', event => { event.preventDefault(); moveNamingComponent(key,1); });
    row.querySelector('.naming-override')?.addEventListener('change', event => {
      config.documentNaming.components[key].useCentralValue = !event.target.checked;
      if (event.target.checked && !config.documentNaming.components[key].value) config.documentNaming.components[key].value = centralDocumentValue(key);
      if(!event.target.checked)config.documentNaming.components[key].value='';
      populateNamingMask(); scheduleSave();
    });
  });
  $('coverMode').addEventListener('change', event => {
    const previous = config.cover.mode;
    config.cover.mode = event.target.value;
    if (event.target.value === 'none') {
      if (previous && previous !== 'none') config.cover.lastEnabledMode = previous;
      config.cover.enabled = false;
    } else {
      config.cover.lastEnabledMode = event.target.value;
      config.cover.enabled = true;
    }
    $('customCoverControls').classList.toggle('hidden', event.target.value !== 'custom');
    renderEntries();
    scheduleSave();
  });
  $('selectCoverBtn').addEventListener('click', selectCustomCover);
  $('selectCoverLogoBtn').addEventListener('click', selectCoverLogo);
  $('resetCoverLogoBtn').addEventListener('click', () => { config.cover.logoPath=''; config.cover.logoName=''; $('coverLogoName').value=''; invalidatePreview('Standardlogo wiederhergestellt – Vorschau aktualisieren'); scheduleSave(); });
  const coverObjectIds={logo:'coverObjectLogo',projectFields:'coverObjectProjectFields',divider:'coverObjectDivider',contacts:'coverObjectContacts',footerLine:'coverObjectFooterLine',footerClaim:'coverObjectFooterClaim',footerWeb:'coverObjectFooterWeb'};
  for(const [key,id] of Object.entries(coverObjectIds))$(id).addEventListener('change',event=>{config.cover.objects[key]=event.target.checked;invalidatePreview('Deckblattobjekte geändert – Vorschau aktualisieren');scheduleSave();});
  $('selectProjectImageBtn').addEventListener('click', selectProjectImage);
  $('removeProjectImageBtn').addEventListener('click', () => { config.cover.projectImagePath=''; config.cover.projectImageName=''; $('projectImageName').value=''; invalidatePreview('Projektbild entfernt – Vorschau aktualisieren'); scheduleSave(); });
  $('coverWatermark').addEventListener('change', event => { config.cover.watermark=event.target.checked; invalidatePreview('Wasserzeichen geändert – Vorschau aktualisieren'); scheduleSave(); });
  $('coverImageOpacity').addEventListener('input', event => { config.cover.imageOpacity=Number(event.target.value); $('coverImageOpacityValue').textContent=`${Math.round(Number(event.target.value)*100)} %`; invalidatePreview('Wasserzeichen geändert – Vorschau aktualisieren'); scheduleSave(); });
  $('coverImageScale').addEventListener('change', event => { config.cover.imageScale=event.target.value; invalidatePreview('Projektbild geändert – Vorschau aktualisieren'); scheduleSave(); });
  $('coverImagePosition').addEventListener('change', event => { config.cover.imagePosition=event.target.value; invalidatePreview('Projektbild geändert – Vorschau aktualisieren'); scheduleSave(); });
  $('coverImageGrayscale').addEventListener('change', event => { config.cover.imageGrayscale=event.target.checked; invalidatePreview('Projektbild geändert – Vorschau aktualisieren'); scheduleSave(); });
  for (const [id, [key, type]] of Object.entries(layoutBindings)) {
    const element = $(id);
    const eventName = type === 'checkbox' || element.tagName === 'SELECT' ? 'change' : 'input';
    element.addEventListener(eventName, () => {
      config.layoutDefaults[key] = type === 'checkbox' ? element.checked : type === 'number' ? Number(element.value) : element.value;
      if (id === 'defaultPaperSize') toggleDefaultCustomSize();
      scheduleSave();
    });
  }
  $('defaultFrameColor').addEventListener('input', event => { const value=normalizeHexColor(event.target.value,null); if(value){event.target.classList.remove('invalid');config.layoutDefaults.frameColor=value;$('defaultFrameColorPicker').value=value;scheduleSave();}else event.target.classList.add('invalid'); });
  $('defaultFrameColorPicker').addEventListener('input', event => { const value=event.target.value.toUpperCase();$('defaultFrameColor').value=value;config.layoutDefaults.frameColor=value;scheduleSave(); });
  for (const [id, [key, type]] of Object.entries(headerBindings)) {
    const element = $(id);
    element.addEventListener(type === 'checkbox' ? 'change' : 'change', () => {
      config.headerFooter[key] = type === 'checkbox' ? element.checked : element.value;
      invalidatePreview('Kopf-/Fußzeile geändert – Vorschau aktualisieren');
      scheduleSave();
    });
  }
}

function applyProjectFieldSettings() {
  const list = $('projectFieldList');
  if (!list) return;
  for (const key of config.projectFieldSettings.order) {
    const row = list.querySelector(`[data-project-key="${key}"]`);
    if (!row) continue;
    list.appendChild(row);
    row.querySelector('.project-field-enabled').checked = config.projectFieldSettings.enabled[key] !== false;
  }
}

function moveProjectField(key, direction) {
  const order = config.projectFieldSettings.order;
  const index = order.indexOf(key);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= order.length) return;
  [order[index], order[target]] = [order[target], order[index]];
  applyProjectFieldSettings();
  invalidatePreview('Deckblattreihenfolge geändert – Vorschau aktualisieren');
  scheduleSave();
}

function toggleDefaultCustomSize() {
  const custom = $('defaultPaperSize').value === 'custom';
  $('defaultCustomWidthWrap').classList.toggle('hidden', !custom);
  $('defaultCustomHeightWrap').classList.toggle('hidden', !custom);
}

async function selectCustomCover() {
  if (busy) return;
  setBusy(true, 'Deckblatt auswählen');
  $('busyMessage').textContent = 'PDF- oder Word-Datei wird in das Projekt übernommen …';
  try {
    const result = await window.statik.selectCustomCover();
    if (result.cancelled) { setStatus('Deckblattauswahl abgebrochen'); return; }
    config.cover = { ...config.cover, mode: 'custom', enabled:true, lastEnabledMode:'custom', sourcePath: result.sourcePath, originalName: result.originalName || result.sourcePath };
    $('coverMode').value = 'custom';
    $('coverSourcePath').value = config.cover.originalName;
    $('customCoverControls').classList.remove('hidden');
    const saved = await window.statik.saveProject(config);
    config = saved.config;
    $('saveState').textContent = 'Gespeichert';
    setStatus(`Eigenes Deckblatt gewählt: ${config.cover.originalName}`);
  } catch (error) {
    showError('Deckblatt konnte nicht übernommen werden', error);
  } finally {
    setBusy(false);
  }
}

async function selectCoverLogo() {
  if (busy) return;
  setBusy(true, 'Deckblatt-Logo auswählen');
  try {
    const result = await window.statik.selectCoverLogo();
    if (result.cancelled) return;
    config.cover.logoPath = result.sourcePath;
    config.cover.logoName = result.originalName || result.title || result.sourcePath;
    config.cover.objects.logo = true;
    $('coverLogoName').value = config.cover.logoName;
    $('coverObjectLogo').checked = true;
    const saved = await window.statik.saveProject(config); config = saved.config;
    invalidatePreview('Deckblatt-Logo geändert – Vorschau aktualisieren');
    setStatus(`Deckblatt-Logo übernommen: ${config.cover.logoName}`);
  } catch (error) { showError('Deckblatt-Logo konnte nicht übernommen werden', error); }
  finally { setBusy(false); }
}

async function selectProjectImage() {
  if (busy) return;
  setBusy(true, 'Projektbild auswählen');
  try {
    const result = await window.statik.selectProjectImage();
    if (result.cancelled) return;
    config.cover.projectImagePath = result.sourcePath;
    config.cover.projectImageName = result.originalName || result.sourcePath;
    config.cover.watermark = true;
    $('projectImageName').value = config.cover.projectImageName;
    $('coverWatermark').checked = true;
    const saved = await window.statik.saveProject(config); config = saved.config;
    invalidatePreview('Projektbild geändert – Vorschau aktualisieren');
    setStatus(`Projektbild übernommen: ${config.cover.projectImageName}`);
  } catch (error) { showError('Projektbild konnte nicht übernommen werden', error); }
  finally { setBusy(false); }
}

async function diagnoseSelectedWord() {
  const entry = selectedEntries()[0];
  if (!entry || entry.type !== 'file' || !['doc','docx','docm'].includes(String(entry.fileType || '').toLowerCase())) return;
  setBusy(true, 'Word→PDF Diagnose läuft');
  $('busyMessage').textContent = `Isolierter Test: ${entry.sourcePath}`;
  try {
    const result = await window.statik.diagnoseWord(entry.sourcePath);
    if (result.success) {
      setStatus('Word→PDF Diagnose erfolgreich; Cache wurde aktualisiert');
      await window.statik.showNotice({ title: 'Word→PDF Diagnose erfolgreich', message: `${result.message}\n\nProtokoll: ${result.result?.diagnosticLog || '.Docdesign\\logs\\word'}` });
    } else {
      setStatus('Word→PDF Diagnose fehlgeschlagen', 'error');
      await window.statik.showError({ title: 'Word→PDF Diagnose fehlgeschlagen', message: `${result.message}\n\nPersistente Diagnoseprotokolle: ${result.logFolder || '.Docdesign\\logs\\word'}\n\nPrüfen Sie, ob die DOCX interaktiv in Word geöffnet werden kann. Schließen Sie Reparatur-, Protected-View-, Trust-Center-, Dateiblockierungs- oder Verknüpfungsdialoge und führen Sie den Test erneut aus.` });
    }
  } catch (error) {
    showError('Word→PDF Diagnose konnte nicht ausgeführt werden', error);
  } finally {
    setBusy(false);
  }
}

function openWordLogs() {
  window.statik.openPath('.Docdesign/logs/word').catch(error => showError('Diagnoseprotokolle konnten nicht geöffnet werden', error));
}

function openSelectedWordSource() {
  const entry = selectedEntries()[0];
  if (!entry?.sourcePath) return;
  openSourceEntry(entry);
}

function hideSourceContextMenu(){contextSourceId=null;$('sourceContextMenu')?.classList.add('hidden');}

function showSourceContextMenu(entry,x,y){
  contextSourceId=entry.id;const menu=$('sourceContextMenu');menu.classList.remove('hidden');
  const maxX=Math.max(4,window.innerWidth-menu.offsetWidth-6),maxY=Math.max(4,window.innerHeight-menu.offsetHeight-6);
  menu.style.left=`${Math.max(4,Math.min(x,maxX))}px`;menu.style.top=`${Math.max(4,Math.min(y,maxY))}px`;
  $('contextRelinkSourceBtn').textContent=entry.missing?'Quelle neu zuordnen …':'Andere Quelldatei zuordnen …';
  const image=IMAGE_FILE_TYPES.has(String(entry.fileType||'').toLowerCase());
  $('contextConvertImagePdfBtn').classList.toggle('hidden',!image);$('contextConvertImageWordBtn').classList.toggle('hidden',!image);
  $('contextOpenSourceBtn').focus();
}

async function offerSourceRelink(entry,error){
  const message=`${error?.message||'Die Quelldatei wurde nicht gefunden.'}\n\nGespeicherter Pfad: ${entry.sourcePath}\n\nQuelle jetzt neu zuordnen?`;
  if(window.confirm(message))await relinkSourceEntry(entry);
  else setStatus(`Quelle fehlt: ${entry.sourcePath}`,'error');
}

async function openSourceEntry(entry=selectedEntry()){
  if(!entry||entry.type!=='file'||!entry.sourcePath)return;
  try{await window.statik.openSource(entry.sourcePath);setStatus(`Quelldatei geöffnet: ${entry.sourcePath}`);}
  catch(error){await offerSourceRelink(entry,error);}
}

async function revealSourceEntry(entry=selectedEntry()){
  if(!entry||entry.type!=='file'||!entry.sourcePath)return;
  try{await window.statik.revealSource(entry.sourcePath);setStatus(`Quelle im Explorer markiert: ${entry.sourcePath}`);}
  catch(error){await offerSourceRelink(entry,error);}
}

async function relinkSourceEntry(entry=selectedEntry()){
  if(!entry||entry.type!=='file')return;
  try{
    const result=await window.statik.relinkSource(entry.documentId||entry.id,entry.sourcePath||'');if(result.cancelled)return;
    entry.sourcePath=result.sourcePath;entry.fileType=result.fileType||entry.fileType;entry.missing=false;entry.managedProjectAsset=result.managedProjectAsset===true||entry.managedProjectAsset===true;
    if(!entry.titleManual&&result.originalName)entry.title=result.originalName.replace(/\.[^.]+$/,'');
    invalidatePreview('Quelle neu zugeordnet – Vorschau aktualisieren');renderEntries();await saveProject(false);setStatus(`Quelle neu zugeordnet: ${entry.sourcePath}`);
  }catch(error){showError('Quelle konnte nicht neu zugeordnet werden',error);}
}

function handleEntryDoubleClick(entry){
  hideSourceContextMenu();
  if(entry.type==='heading'){if(headingHasChildren(entry))toggleHeadingCollapsed(entry.id);return;}
  if(entry.type==='file')openSourceEntry(entry);
}

function openProjectDataModal() {
  populateProjectFields();
  $('projectDataModal').classList.remove('hidden');
  $('modalProjectName').focus();
}

function insertProjectFieldLineBreak(event) {
  if (event.key !== 'Enter' || (!event.altKey && !event.shiftKey)) return;
  event.preventDefault();
  const field = event.currentTarget;
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? start;
  field.setRangeText('\n', start, end, 'end');
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

function closeProjectDataModal() {
  $('projectDataModal').classList.add('hidden');
}

async function saveAndCloseProjectData() {
  await saveProject(true);
  closeProjectDataModal();
}

function scheduleSave(delay = 600) {
  if(revisionViewMode==='history'||config?.revision?.viewingRevision)return;
  $('saveState').textContent = 'Nicht gespeicherte Änderungen';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveProject(false), Math.max(0, Number(delay) || 0));
}

async function saveProject(showStatus = true) {
  if (!config || busy) return;
  if(revisionViewMode==='history'||config.revision?.viewingRevision){if(showStatus)setStatus('Historische Revision ist schreibgeschützt; der Arbeitsstand wurde nicht überschrieben','warning');return;}
  clearTimeout(saveTimer);
  try {
    const result = await window.statik.saveProject(config);
    config = result.config;
    $('saveState').textContent = 'Gespeichert';
    if (showStatus) { setStatus('bericht.yaml gespeichert'); refreshRecentProjects().catch(()=>{}); }
  } catch (error) {
    setStatus(`Speichern fehlgeschlagen: ${error.message}`, 'error');
  }
}

async function rescan() {
  if (busy) return;
  if(revisionViewMode==='history'||config?.revision?.viewingRevision){setStatus('Historische Revision ist schreibgeschützt; bitte zum Arbeitsstand zurückkehren','warning');return;}
  setBusy(true, 'Projektordner wird eingelesen');
  $('busyMessage').textContent = 'PDF-, Word- und Bilddateien werden gesucht …';
  try {
    const result = await window.statik.rescanProject(config);
    config = result.config;
    ensureConfigShape();
    if (config.documentNaming?.applyToSources) {
      refreshSourceDocumentNames();
    }
    selectedIds = new Set([...selectedIds].filter(id => config.entries.some(entry => entry.id === id)));
    selectedId = selectedIds.has(selectedId) ? selectedId : [...selectedIds][0] || config.entries[0]?.id || null;
    renderEntries();
    setStatus(result.warnings?.length ? result.warnings.join(' · ') : 'Projektordner neu eingelesen', result.warnings?.length ? 'error' : 'ok');
  } catch (error) {
    showError('Ordnerscan fehlgeschlagen', error);
  } finally {
    setBusy(false);
  }
}

async function releasePdfPreview() {
  await previewReleasePromise.catch(() => {});
  if ($('previewBody').classList.contains('hidden') && !previewOutputUrl) return;
  $('busyMessage').textContent = 'Vorhandene PDF-Vorschau wird freigegeben …';
  $('previewBody').classList.add('hidden');
  $('previewPlaceholder').classList.remove('hidden');
  await queueNativePreviewUnload();
  previewOutputUrl = '';
  lastPreviewPayload = null;
  previewFinalPageModel = null;
}

function invalidatePreview(message = 'Vorschau ist nicht mehr aktuell') {
  queueNativePreviewUnload();
  previewOutputUrl = '';
  lastPreviewPayload = null;
  previewFinalPageModel = null;
  $('previewBody').classList.add('hidden');
  $('previewPlaceholder').classList.remove('hidden');
  $('previewMeta').textContent = message;
}

async function compile(preview) {
  if (busy) return;
  if(revisionViewMode==='history'||config?.revision?.viewingRevision){setStatus('Historische Revision ist schreibgeschützt; archivierte PDF über „PDF anzeigen“ öffnen','warning');return null;}
  const navigationIntent=preview?capturePreviewNavigationIntent():null;
  setBusy(true, preview ? 'Vorschau wird erzeugt' : 'Bericht wird erstellt');
  try {
    if (config.documentNaming?.enabled && config.documentNaming.applyToReport !== false) {
      const generatedName = buildDocumentName();
      if (generatedName) config.output.filename = `${generatedName}.pdf`;
    }
    await releasePdfPreview();
    $('busyMessage').textContent = 'Quellen werden vorbereitet …';
    clearTimeout(saveTimer);
    const saved = await window.statik.saveProject(config);
    config = saved.config;
    const result = await window.statik.compileReport({ config, preview });
    $('previewPlaceholder').classList.add('hidden');
    $('previewBody').classList.remove('hidden');
    previewOutputUrl = result.outputUrl;
    previewNavigation = Array.isArray(result.navigation) ? result.navigation : [];
    previewPageMap = Array.isArray(result.pageMap) ? result.pageMap : [];
    previewObjectMap=Array.isArray(result.objectMap)?result.objectMap:previewPageMap.map(region=>({...region,objectId:region.entryId}));
    previewObjectPageSpans=Array.isArray(result.objectPageSpans)?result.objectPageSpans:[];
    previewFinalPageModel=result.finalPageModel||null;
    let sourceCatalogChanged=false;
    const sourcePageStateByEntry=new Map((result.sourcePageStates||[]).map(state=>[state.entryId,state]));
    const sourceCatalogByEntry=new Map();
    for(const bookmark of result.sourceBookmarkStates||[]){const list=sourceCatalogByEntry.get(bookmark.entryId)||[];list.push({bookmarkId:bookmark.bookmarkId,title:bookmark.title,level:bookmark.level,sourcePage:bookmark.sourcePage});sourceCatalogByEntry.set(bookmark.entryId,list);}
    for(const entry of config.entries.filter(item=>item.type==='file'&&['pdf','doc','docx','docm'].includes(String(item.fileType||'').toLowerCase()))){
      const pageState=sourcePageStateByEntry.get(entry.id);
      if(pageState&&entry.sourcePageCount!==pageState.totalPages){entry.sourcePageCount=pageState.totalPages;sourceCatalogChanged=true;}
      const catalog=sourceCatalogByEntry.get(entry.id)||[];
      if(JSON.stringify(entry.sourceBookmarkCatalog||[])!==JSON.stringify(catalog)){entry.sourceBookmarkCatalog=catalog;sourceCatalogChanged=true;}
      const validIds=new Set(catalog.map(item=>item.bookmarkId));const exclusions=(entry.excludedSourceTocBookmarkIds||[]).filter(id=>validIds.has(id));
      if(JSON.stringify(entry.excludedSourceTocBookmarkIds||[])!==JSON.stringify(exclusions)){entry.excludedSourceTocBookmarkIds=exclusions;sourceCatalogChanged=true;}
    }
    for (const state of result.annotationStates || []) {
      const entry = config.entries.find(item => item.id === state.entryId);
      const annotation = entry?.annotations?.find(item => item.id === state.annotationId);
      if (annotation) annotation.orphan = Boolean(state.orphan);
    }
    const sourceAnnotationSummaryByEntry=new Map();
    for(const state of result.sourceAnnotationStates||[]){const summary=sourceAnnotationSummaryByEntry.get(state.entryId)||{copied:0,missingAppearance:0};summary.copied+=Number(state.copied)||0;summary.missingAppearance+=Number(state.missingAppearance)||0;sourceAnnotationSummaryByEntry.set(state.entryId,summary);}
    for(const entry of config.entries.filter(item=>item.type==='file'&&String(item.fileType||'').toLowerCase()==='pdf'))entry.sourceAnnotationSummary=sourceAnnotationSummaryByEntry.get(entry.id)||{copied:0,missingAppearance:0};
    for (const state of result.logicalPageStates || []) {
      const entry = config.entries.find(item => item.id === state.entryId);
      if (entry) { entry.logicalPages = state.logicalPages; entry.logicalPageCount = state.pageCount; }
    }
    if (result.logicalCounter !== undefined) config.revision.logicalCounter = result.logicalCounter;
    if (sourceCatalogChanged||(result.annotationStates || []).length || (result.sourceAnnotationStates||[]).length || (result.logicalPageStates || []).length) {
      const annotationSaved = await window.statik.saveProject(config);
      config = annotationSaved.config;
      renderInspector();
    }
    previewPageCount = result.pageCount || 1;
    const navigationResolution=preview?resolvePreviewNavigationIntent(navigationIntent,previewObjectMap,structureEntries().map(entry=>entry.id)):{objectId:selectedId,page:1,fallback:false};
    previewCurrentPage=Math.max(1,Math.min(navigationResolution.page||1,previewPageCount));
    if(navigationResolution.fallback&&navigationResolution.objectId)selectStructureObject(navigationResolution.objectId,{reason:navigationResolution.reason,scroll:true});
    else if(navigationResolution.fallback&&navigationResolution.reason)setStatus(navigationResolution.reason,'warning');
    setPreviewContentsOpen(previewContentsOpen);
    renderPreviewNavigation();
    $('previewPageInput').value = previewCurrentPage;
    $('previewPageInput').max = previewPageCount;
    $('previewPageTotal').textContent = `/ ${previewPageCount}`;
    lastPreviewPayload = { url: result.outputUrl, page: previewCurrentPage, pageCount: previewPageCount, pageMap: previewPageMap, objectMap:previewObjectMap, objectPageSpans:previewObjectPageSpans, annotations: allProjectAnnotations(), viewMode: previewViewMode, coverSolo:previewCoverSolo, zoomMode:pdfZoomMode, zoomPercent:pdfZoomPercent };
    renderInspector();
    annotationPreviewMode = false;
    $('pdfStage').classList.remove('hidden');
    $('pdfStage').setAttribute('aria-hidden', 'false');
    $('annotationLayer').classList.add('hidden');
    showPreviewStatus('PDF-Metadaten werden geladen …');
    await ensureNativePreviewReady();
    await window.docdesignPreview.load(lastPreviewPayload);
    $('previewMeta').textContent = `${result.pageCount} Seiten · ${result.outputFilename || (preview ? 'Vorschau.pdf' : config.output.filename)}`;
    $('saveState').textContent = 'Gespeichert';
    if ((result.layoutWarnings || []).length) {
      setStatus(result.layoutWarnings.join(' · '), 'warning');
      await window.statik.showNotice({ title: 'Seitenlayout angepasst', message: result.layoutWarnings.join('\n') });
    }
    if (result.warning) {
      setStatus(result.warning, 'warning');
      await window.statik.showNotice({ title: 'Ausgabedatei war gesperrt', message: result.warning });
    } else {
      setStatus(`${preview ? 'Vorschau' : 'Bericht'} fertig: ${result.pageCount} Seiten`);
    }
    if (!preview && config.output.openAfterBuild !== false) await window.statik.openPath(result.outputPath);
    return result;
  } catch (error) {
    showError(preview ? 'Vorschau fehlgeschlagen' : 'Berichtserstellung fehlgeschlagen', error);
  } finally {
    setBusy(false);
    if (queuedPreviewRefresh) {
      queuedPreviewRefresh = false;
      setTimeout(() => compile(true), 0);
    }
  }
  return null;
}

function requestPreviewRefresh() {
  if (busy) {
    queuedPreviewRefresh = true;
    setStatus('Vorschau-Aktualisierung nach aktuellem Build vorgemerkt', 'warning');
    return;
  }
  const active = document.activeElement;
  if (active && ['INPUT','TEXTAREA','SELECT'].includes(active.tagName)) {
    active.dispatchEvent(new Event('input', { bubbles:true }));
    active.dispatchEvent(new Event('change', { bubbles:true }));
    if (active.id === 'entryPageOverrides') active.blur();
  }
  compile(true);
}

function openRevisionModal() { renderRevisionState(); $('revisionModal').classList.remove('hidden'); }
function closeRevisionModal() { $('revisionModal').classList.add('hidden'); }

function revisionRecord(code=config.revision.active){return(config.revision.revisions||[]).find(item=>item.id===code)||null;}

function affectedPagesForChange(change,pageMapsResult){
  const map=pageMapsResult?.maps?.[change.documentId];
  if(change.status==='removed')return(pageMapsResult?.removed||[]).filter(item=>item.documentId===change.documentId).map(item=>item.label);
  return(map?.pages||[]).filter(page=>change.status==='new'||page.status!=='unchanged').map(page=>page.label);
}

function renderChangeReview(){
  const state=pendingChangeReview;if(!state)return;
  $('changeReviewTarget').innerHTML=`<strong>Revision ${escapeHtml(state.targetCode)}</strong><span>${state.changes.length} erkannte Änderung(en) - erst die Bestätigung übernimmt diesen Stand.</span>`;
  $('changeOverallDescription').value=state.overallDescription||'';
  $('changeReviewList').innerHTML=state.changes.map((item,index)=>`<article class="change-review-row" data-change-index="${index}"><div class="change-review-head"><span class="change-status ${item.status}">${item.status==='new'?'Neu':item.status==='removed'?'Entfallen':'Geändert'}</span><strong>${escapeHtml(item.title)}</strong></div><small>${escapeHtml(item.sourcePath||item.previousPath||item.documentId)}</small><label>Einzelbeschreibung<textarea class="change-description" rows="2" ${item.notRequired?'disabled':''}>${escapeHtml(item.description||'')}</textarea></label><label class="check"><input class="change-not-required" type="checkbox" ${item.notRequired?'checked':''}> Beschreibung bewusst nicht erforderlich</label><div class="change-pages">Betroffene Seiten: ${escapeHtml((item.affectedPages||[]).join(', ')||'werden beim ersten Build zugeordnet')}</div></article>`).join('');
  validateChangeReviewUi();
}

function validateChangeReviewUi(){
  if(!pendingChangeReview)return false;
  const overall=$('changeOverallDescription').value.trim(),missing=pendingChangeReview.changes.filter(item=>!item.notRequired&&!String(item.description||'').trim()).length,ok=Boolean(overall)&&missing===0;
  $('changeReviewValidation').textContent=ok?'Alle Änderungen sind beschrieben. Die neue Arbeitsrevision kann angelegt werden.':`${overall?'': 'Gesamtbeschreibung fehlt. '}${missing?`${missing} Einzelbeschreibung(en) fehlen.`:''}`;
  $('confirmChangeReviewBtn').disabled=!ok;return ok;
}

async function cancelChangeReview(){
  const state=pendingChangeReview;pendingChangeReview=null;$('changeReviewModal').classList.add('hidden');
  if(state?.originalConfig){config=state.originalConfig;await window.statik.saveProject(config);ensureConfigShape();populateProjectFields();renderEntries();renderRevisionState();}
  setStatus('Änderungsübernahme abgebrochen - eingefrorene Revision bleibt unverändert','warning');
}

async function activateNextRevisionWorkspace({automatic=false,baseRevision=null}={}){
  if(revisionViewMode==='history'&&editableWorkspaceBeforeHistory)return returnToEditableWorkspace();
  if(isEditableRevisionWorkspace())return true;
  const base=normalizeRevisionCode(baseRevision||config.revision?.active||'0'),record=(config.revision?.revisions||[]).find(item=>item.id===base&&item.frozen===true);
  if(!record){if(!automatic)await window.statik.showNotice({title:'Keine eingefrorene Basis',message:'Ein Arbeitsstand kann erst aus einer erfolgreich eingefrorenen Revision erzeugt werden.'});return false;}
  const workspace=createEditableRevisionWorkspace(base===config.revision.active?config:historicalRevisionSnapshot(record,config),base);
  if(!workspace){if(!automatic)await window.statik.showNotice({title:'Keine weitere Revision',message:'Auf Revision ZZ folgt keine weitere Standardrevision.'});return false;}
  config=(await window.statik.saveProject(workspace)).config;ensureConfigShape();revisionViewMode='current';editableWorkspaceBeforeHistory=null;
  populateProjectFields();renderEntries();renderRevisionState();invalidatePreview(`Arbeitsstand für Revision ${config.revision.active} angelegt – Vorschau aktualisieren`);setStatus(`Arbeitsstand für Revision ${config.revision.active} ist bearbeitbar; eingefrorene Revision ${base} bleibt unverändert`);
  return true;
}

async function showHistoricalRevision(code){
  const record=(config.revision?.revisions||[]).find(item=>item.id===code&&item.frozen===true);if(!record)return false;
  if(revisionViewMode!=='history'){
    if(isEditableRevisionWorkspace()){config=(await window.statik.saveProject(config)).config;ensureConfigShape();editableWorkspaceBeforeHistory=window.DocdesignRevisionManager.clone(config);}
    else editableWorkspaceBeforeHistory=null;
  }
  config=historicalRevisionSnapshot(record,editableWorkspaceBeforeHistory||config);ensureConfigShape();revisionViewMode='history';
  populateProjectFields();renderEntries();renderRevisionState();invalidatePreview(`Historische Revision ${code} – archivierte PDF über „PDF anzeigen“ öffnen`);setStatus(`Revision ${code} ist eingefroren und schreibgeschützt`,'warning');return true;
}

function returnToEditableWorkspace(){
  if(!editableWorkspaceBeforeHistory)return false;
  config=window.DocdesignRevisionManager.clone(editableWorkspaceBeforeHistory);ensureConfigShape();revisionViewMode='current';editableWorkspaceBeforeHistory=null;
  populateProjectFields();renderEntries();renderRevisionState();invalidatePreview(`Arbeitsstand Revision ${config.revision.active} wieder aktiv – Vorschau aktualisieren`);setStatus(`Arbeitsstand für Revision ${config.revision.active} ist wieder bearbeitbar`);return true;
}

async function prepareNextRevision(){
  if(revisionViewMode==='history'||!isEditableRevisionWorkspace()){await window.statik.showNotice({title:'Kein bearbeitbarer Arbeitsstand',message:'Bitte zuerst den Arbeitsstand der nächsten Revision aktivieren.'});return;}
  const baseRecord=workspaceBaseRecord(),baseline=baseRecord?.baselineManifest;if(!baseline){await window.statik.showNotice({title:'Kein Revisionsbasisstand',message:`Die eingefrorene Basisrevision ${config.revision.workspace.baseRevision} besitzt kein vollständiges Änderungsmanifest.`});return;}
  setBusy(true,'Änderungen werden ermittelt');
  const originalConfig=window.DocdesignRevisionManager.clone(config);
  try{
    const rescanned=await window.statik.rescanProject(config),candidate=rescanned.config;ensureCandidateShape(candidate);
    const compileCandidate=window.DocdesignRevisionManager.clone(candidate);
    compileCandidate.revision.capturePageFingerprints=true;
    for(const entry of compileCandidate.entries||[])if(entry.type==='file'&&entry.missing)entry.include=false;
    $('busyMessage').textContent='Dokumentseiten und Verknüpfungen werden analysiert …';
    const provisional=await window.statik.compileReport({config:compileCandidate,preview:true});
    const currentManifest=await window.DocdesignRevisionManager.manifest(candidate,window.statik.readProjectFile,provisional.documentPageStates||[]);
    const changes=window.DocdesignRevisionManager.diffManifests(baseline,currentManifest);
    if(!changes.length){config=originalConfig;await window.statik.saveProject(config);await window.statik.showNotice({title:'Keine Änderungen',message:'Gegenüber der eingefrorenen Revision wurden keine neuen, geänderten oder entfallenen Dokumente erkannt.'});return;}
    const targetCode=config.revision.workspace.targetRevision,maps=window.DocdesignRevisionManager.buildRevisionPageMaps(baseline,provisional.documentPageStates||[],targetCode,config.revision.reservedPageLabels||[]);
    for(const item of changes)item.affectedPages=affectedPagesForChange(item,maps);
    pendingChangeReview={originalConfig,candidateConfig:candidate,currentManifest,provisional,pageMapsResult:maps,targetCode,changes,overallDescription:''};
    renderChangeReview();$('changeReviewModal').classList.remove('hidden');
  }catch(error){config=originalConfig;await window.statik.saveProject(config).catch(()=>{});showError('Änderungen konnten nicht geprüft werden',error);}
  finally{setBusy(false);}
}

function ensureCandidateShape(candidate){const live=config;config=candidate;ensureConfigShape();config=candidate;const result=config;config=live;return result;}

async function confirmChangeReview(){
  if(!pendingChangeReview||!validateChangeReviewUi())return;
  const state=pendingChangeReview;
  try{
    window.DocdesignRevisionManager.validateDescriptions($('changeOverallDescription').value,state.changes);
    config=state.candidateConfig;ensureConfigShape();
    config.revision.active=state.targetCode;config.revision.frozen=false;
    config.revision.description=$('changeOverallDescription').value.trim();
    config.revision.pendingChanges=state.changes;
    config.revision.pageLabelsByDocument=state.pageMapsResult.maps;
    config.revision.reservedPageLabels=state.pageMapsResult.reservedLabels;
    config.revision.workspace={...(config.revision.workspace||{}),baseRevision:state.originalConfig.revision.workspace.baseRevision,targetRevision:state.targetCode,changesReviewed:true,reviewedAtUtc:new Date().toISOString()};
    const findings=window.DocdesignRevisionManager.remapAnnotations(config,config.revision.pageLabelsByDocument);
    const baseSnapshot=(config.revision.revisions||[]).find(item=>item.id===config.revision.workspace.baseRevision&&item.frozen===true)?.stateSnapshot||null;
    markEntriesForRevision(config,state.changes,state.targetCode,baseSnapshot);
    config.revision.events||=[];config.revision.events.push({timestampUtc:new Date().toISOString(),revision:state.targetCode,type:'revision-prepared',message:`${state.changes.length} Änderungen bestätigt; ${findings.length} Annotation(en) zu prüfen`});
    const saved=await window.statik.saveProject(config);config=saved.config;pendingChangeReview=null;
    $('changeReviewModal').classList.add('hidden');renderRevisionState();populateNamingMask();renderEntries();closeRevisionModal();invalidatePreview(`Revision ${state.targetCode} geprüft – Vorschau aktualisieren`);setStatus(`Arbeitsstand Revision ${state.targetCode}: ${state.changes.length} Änderung(en) bestätigt; jetzt kann die Revision eingefroren werden`);
  }catch(error){showError('Neue Revision konnte nicht angelegt werden',error);}
}

function createRevisionFreezeCandidate(sourceConfig,revisionCode,description){
  const candidate=window.DocdesignRevisionManager.clone(sourceConfig);
  candidate.revision.active=revisionCode;candidate.revision.description=description;candidate.revision.frozen=false;
  const pending={id:revisionCode,date:candidate.project.date,description,changes:window.DocdesignRevisionManager.clone(candidate.revision.pendingChanges||[]),frozen:false,pending:true};
  if(sourceConfig.revision?.correction){const previous=(sourceConfig.revision.revisions||[]).find(item=>item.id===revisionCode);pending.thawRecoveryPoints=window.DocdesignRevisionManager.clone(previous?.thawRecoveryPoints||[]);pending.correctsHistoricalRevision=true;pending.correctionReason=sourceConfig.revision.correction.reason||'';}
  candidate.revision.revisions=[...(candidate.revision.revisions||[]).filter(item=>item.id!==pending.id),pending];
  return{candidate,pending};
}

function finalizeRevisionFreezeCandidate(candidate,pending,baselineManifest,result){
  pending.baselineManifest=baselineManifest;pending.frozen=true;pending.pending=false;
  pending.pdfPath=`Revisionen/Rev_${candidate.revision.active}/${String(result.outputPath).split(/[\\/]/).at(-1)}`;
  candidate.revision.frozen=true;candidate.revision.pendingChanges=[];
  candidate.revision.events||=[];candidate.revision.events.push({timestampUtc:new Date().toISOString(),revision:candidate.revision.active,type:'freeze',message:`Revision ${candidate.revision.active} dauerhaft archiviert`});
  pending.stateSnapshot=window.DocdesignRevisionManager.cleanSnapshot(candidate);
  if(candidate.revision.correction){delete pending.stateSnapshot.revision.correction;delete pending.stateSnapshot.revision.suspendedWorkspace;}
  return candidate;
}

async function freezeActiveRevision() {
  if (config.revision.frozen) return;
  if(isEditableRevisionWorkspace()&&!config.revision.workspace.changesReviewed){showError('Revision ist noch nicht geprüft',new Error(`Bitte zuerst „Änderungen prüfen“ ausführen und die Änderungen für Revision ${config.revision.active} beschreiben und bestätigen.`));return;}
  const correctionMode=isCorrectionRevisionWorkspace(),suspendedWorkspace=correctionMode?config.revision.suspendedWorkspace||null:null;
  const description = config.revision.active === '0' ? 'Erstausgabe' : $('revisionDescription').value.trim();
  try{window.DocdesignRevisionManager.validateDescriptions(description,config.revision.active==='0'?[]:(config.revision.pendingChanges||[]));}catch(error){showError('Revision ist noch nicht vollständig beschrieben',error);return;}
  let revisionCode,phase='Revision validieren';
  try { revisionCode = normalizeRevisionCode($('activeRevisionId').value || '0');if(!isValidRevisionCode(revisionCode))throw new Error('Ungültige Revision. Zulässig sind 0, A-Z oder AA-ZZ.'); }
  catch (error) { $('activeRevisionId').setCustomValidity(error.message); $('activeRevisionId').reportValidity(); return; }
  $('activeRevisionId').value = revisionCode; $('activeRevisionId').setCustomValidity('');
  const originalConfig=window.DocdesignRevisionManager.clone(config);
  const {candidate,pending}=createRevisionFreezeCandidate(config,revisionCode,description);
  setBusy(true,'Revision wird eingefroren');
  try {
    if(correctionMode){phase='Wiederherstellungspunkt sichern';$('busyMessage').textContent='Originale eingefrorene PDF wird als Wiederherstellungspunkt gesichert …';await preserveCorrectionRecoveryPdf(candidate);}
    phase='Revisions-PDF vollständig erzeugen';
    candidate.revision.capturePageFingerprints=true;
    if(candidate.documentNaming?.enabled&&candidate.documentNaming.applyToReport!==false){const generatedName=buildDocumentName(null,candidate);if(generatedName)candidate.output.filename=`${generatedName}.pdf`;}
    await releasePdfPreview();
    $('busyMessage').textContent='Revisions-PDF, Frontmatter, Links und Annotationen werden erzeugt …';
    const result=await window.statik.compileReport({config:candidate,preview:false});
    if(!result?.outputPath||!result?.pageCount)throw new Error('Die Revisions-PDF wurde nicht vollständig erzeugt.');
    delete candidate.revision.capturePageFingerprints;

    phase='Revisionsmanifest und Snapshot vorbereiten';
    $('busyMessage').textContent='Revisionsmanifest und Snapshot werden validiert …';
    const baselineManifest=await window.DocdesignRevisionManager.manifest(candidate,window.statik.readProjectFile,result.documentPageStates||[]);
    if(correctionMode){const previousManifest=correctionRecord(originalConfig.revision)?.baselineManifest,correctionChanges=previousManifest?window.DocdesignRevisionManager.diffManifests(previousManifest,baselineManifest):[];pending.changes=correctionChanges.map(change=>({...change,description:`Korrektur Revision ${revisionCode}`,notRequired:false}));markEntriesForRevision(candidate,correctionChanges,revisionCode,originalConfig.revision.correction?.recoveryPoint?.stateSnapshot||null);}
    finalizeRevisionFreezeCandidate(candidate,pending,baselineManifest,result);

    phase='Temp-Archiv atomar committen';
    $('busyMessage').textContent='PDF, Snapshot und Revisionsdaten werden transaktional archiviert …';
    const frozen = await window.statik.freezeRevision({config:candidate,outputPath:result.outputPath,description});
    config=frozen.config;ensureConfigShape();
    const frozenCode=config.revision.active,frozenRecord=(config.revision.revisions||[]).find(item=>item.id===frozenCode&&item.frozen===true);
    config.revision.recovery={status:frozenRecord?.stateSnapshot&&frozenRecord?.pdfPath?'ok':'unchecked',issues:[],recovered:frozenRecord?[{revision:frozenCode,snapshotPath:`Revisionen/Rev_${frozenCode}/bericht.snapshot.json`,pdfPath:frozenRecord.pdfPath}]:[],checkedAtUtc:new Date().toISOString()};
    let workspace;if(correctionMode&&suspendedWorkspace)workspace=mergeCommittedCorrectionIntoWorkspace(config,suspendedWorkspace);else{const latest=(config.revision.revisions||[]).filter(item=>item.frozen===true).sort((a,b)=>window.DocdesignRevisionManager.compareCodes(a.id,b.id)).at(-1);workspace=createEditableRevisionWorkspace(config,latest?.id||frozenCode);}
    if(workspace){config=(await window.statik.saveProject(workspace)).config;ensureConfigShape();revisionViewMode='current';editableWorkspaceBeforeHistory=null;renderRevisionState();populateNamingMask();renderEntries();closeRevisionModal();invalidatePreview(`Revision ${frozenCode} archiviert – Arbeitsstand Revision ${config.revision.active} bereit`);setStatus(correctionMode?`Korrektur Revision ${frozenCode} eingefroren; normaler Arbeitsstand Revision ${config.revision.active} wiederhergestellt`:`Revision ${frozenCode} eingefroren; Arbeitsstand für Revision ${config.revision.active} ist bearbeitbar`);}
    else{renderRevisionState();populateNamingMask();renderEntries();closeRevisionModal();setStatus(`Revision ${frozenCode} eingefroren und archiviert`);}
  } catch(error) {
    console.error(`Revision ${revisionCode} konnte in Phase „${phase}“ nicht eingefroren werden.`,error?.stack||error);
    config=originalConfig;ensureConfigShape();renderRevisionState();populateNamingMask();renderEntries();
    const message=`Phase: ${phase}\n\n${error?.message||String(error)}${error?.stack&&!String(error.stack).includes(String(error.message||''))?`\n\n${error.stack}`:''}`;
    showError('Revision konnte nicht eingefroren werden',new Error(message));
  }
  finally { if(config?.revision)delete config.revision.capturePageFingerprints;setBusy(false); }
}

async function thawActiveRevision() {
  const selectedCode=normalizeRevisionCode(config.revision?.viewingRevision||config.revision?.active||'0');
  let record;
  try{record=await resolveFrozenRevisionByCode(selectedCode);}catch(error){showError('Revisionsspeicher konnte nicht geprüft werden',new Error(`Revision ${selectedCode}: ${error?.message||String(error)}`));return false;}
  if(!record){const issues=(config.revision?.recovery?.issues||[]).filter(item=>item.revision===selectedCode),diagnosis=revisionRecoveryDiagnosis(issues)||`Erwarteter Snapshot: Revisionen/Rev_${selectedCode}/bericht.snapshot.json\nErwarteter Archivordner: Revisionen/Rev_${selectedCode}/`;showError('Snapshot unvollständig / Recovery erforderlich',new Error(`Revision ${selectedCode} kann nicht geöffnet werden, weil kein vollständiger archivierter Snapshot mit zugehöriger PDF gefunden wurde.\n\n${diagnosis}\n\nEs wurden keine historischen Daten verändert. Verwende „Revisionsspeicher prüfen / Recovery“, nachdem die Archivdateien wiederhergestellt wurden.`));renderRevisionRecoveryState();return false;}
  const later=(config.revision.revisions||[]).filter(item=>item.frozen===true&&window.DocdesignRevisionManager.compareCodes(item.id,selectedCode)>0).map(item=>item.id).sort(window.DocdesignRevisionManager.compareCodes);
  const laterText=later.length?`\n\nWARNUNG: Die späteren Revisionen ${later.join(', ')} bauen zeitlich auf diesem Stand auf und werden als „neu zu prüfen“ markiert.`:'';
  if (!window.confirm(`Revision ${selectedCode} ist ein eingefrorener historischer Stand.\n\nDieser Sonderbefehl öffnet genau diese Revision in einem getrennten Korrektur-Arbeitsstand. Der eingefrorene Originalstand bleibt als Sicherungs-/Wiederherstellungspunkt erhalten.${laterText}\n\nRevision wirklich zur Bearbeitung öffnen?`)) return false;
  const reason = window.prompt('Pflichtangabe - Grund für das Wiederöffnen/Korrigieren:', 'Korrektur nach versehentlichem Einfrieren');if(reason===null||!reason.trim())return;
  try {
    const suspended=editableWorkspaceBeforeHistory||config.revision.suspendedWorkspace||null,historical=historicalRevisionSnapshot(record,config),correction=createHistoricalCorrectionWorkspace(historical,record,reason.trim(),suspended);
    await preserveCorrectionRecoveryPdf(correction);
    const nativeResult=await window.statik.thawRevision({config:correction,reason:reason.trim(),revision:selectedCode,correctionMode:true});
    if(!nativeResult?.config)throw new Error('Der native Host hat keinen geöffneten Revisionsstand zurückgegeben.');
    config=nativeResult.config;ensureConfigShape();revisionViewMode='current';editableWorkspaceBeforeHistory=null;
    renderRevisionState();populateNamingMask();renderEntries();closeRevisionModal();invalidatePreview(`Korrektur-Arbeitsstand Revision ${config.revision.active} – Vorschau aktualisieren`);setStatus(`Historische Revision ${config.revision.active} bewusst zur Korrektur geöffnet; Original bleibt als Wiederherstellungspunkt erhalten${later.length?`; ${later.join(', ')} neu zu prüfen`:''}`,'warning');return true;
  }
  catch(error){console.error(`Auftauen Revision ${selectedCode} fehlgeschlagen`,error?.stack||error);showError('Revision konnte nicht zur Bearbeitung geöffnet werden',new Error(`Revision ${selectedCode}: ${error?.message||String(error)}`));return false;}
}

async function createNextRevision() {
  await activateNextRevisionWorkspace();
}

async function viewRevisionPdf(code){const record=revisionRecord(code);if(!record?.pdfPath)return;try{await window.statik.openPath(record.pdfPath);setStatus(`Archivierte Revision ${code} schreibgeschützt geöffnet`);}catch(error){showError('Archivierte Revision konnte nicht geöffnet werden',error);}}

async function openHelp(){
  const path='help/Docdesign_Benutzerhandbuch_5.2.0.pdf';
  try{const response=await fetch(path,{cache:'no-store'});if(!response.ok)throw new Error(`Handbuchdatei fehlt (${response.status}).`);$('helpFrame').src=path;$('helpModal').classList.remove('hidden');setStatus('Benutzerhandbuch geöffnet');}
  catch(error){showError('Hilfe / Dokumentation nicht verfügbar',new Error(`Das mitgelieferte PDF-Handbuch wurde nicht gefunden oder konnte nicht geladen werden.\n\nErwarteter Programmpfad: ui/${path}\n\n${error.message}`));}
}
function closeHelp(){$('helpModal').classList.add('hidden');$('helpFrame').src='about:blank';}

async function replaceSelectedSource() {
  const entry=selectedEntries()[0];if(!entry||entry.type!=='file'||selectedEntries().length!==1)return;
  const description=window.prompt('Änderungsbeschreibung für den Dokumentaustausch:','Dokument ersetzt');if(description===null)return;
  try {
    const result=await window.statik.selectReplacement(entry.documentId||entry.id);if(result.cancelled)return;
    entry.versionHistory ||= [];entry.versionHistory.push({timestampUtc:new Date().toISOString(),revision:config.revision.active,sourcePath:entry.sourcePath,description});
    entry.sourcePath=result.sourcePath;entry.fileType=result.fileType;entry.missing=false;entry.replacementDescription=description;
    config.revision.events ||= [];config.revision.events.push({timestampUtc:new Date().toISOString(),revision:config.revision.active,type:'document-replacement',message:`${entry.title}: ${description}`,documentId:entry.documentId||entry.id});
    invalidatePreview('Dokument ersetzt – Annotationen werden beim nächsten Build geprüft');renderEntries();scheduleSave();setStatus(`${entry.title} ersetzt; ursprüngliche Version bleibt im Verlauf`);
  } catch(error){showError('Dokument konnte nicht ersetzt werden',error);}
}

async function showError(title, error) {
  const message = error?.message || String(error);
  setStatus(message.split('\n')[0], 'error');
  try { await window.statik.showError({ title, message }); } catch (_) { /* Statusleiste bleibt sichtbar. */ }
}

function addHeading() {
  const after = config.entries.findIndex(e => e.id === selectedId);
  const entry = { id: uuid('heading'), type: 'heading', title: 'Neues Kapitel', level: 1, include: true, toc: true, showTitle: true, headingNewPage: false, headingKeepWithNext: true, autoGenerated: false };
  config.entries.splice(after >= 0 ? after + 1 : config.entries.length, 0, entry);
  selectedId = entry.id;
  selectedIds = new Set([entry.id]);
  lastSelectedId = entry.id;
  renderEntries();
  scheduleSave();
  $('entryTitle').focus();
  $('entryTitle').select();
}

function createTextEntry(current=null) {
  return {
    id: uuid('comment'), type: 'comment', title: 'Text', text: '', textMode: 'text', textUseGbdStyle: true,
    level: current ? Math.min(10, Number(current.level || 1) + (current.type === 'heading' ? 1 : 0)) : 1,
    include: true, showTitle: true, toc: true, newPage: true, autoGenerated: false
  };
}

function addComment() {
  const current = selectedEntry();
  const after = config.entries.findIndex(e => e.id === selectedId);
  const entry = createTextEntry(current);
  config.entries.splice(after >= 0 ? after + 1 : config.entries.length, 0, entry);
  selectedId = entry.id;
  selectedIds = new Set([entry.id]);
  lastSelectedId = entry.id;
  renderEntries();
  scheduleSave();
  $('entryText').focus();
}

const IMAGE_FILE_TYPES=new Set(['png','jpg','jpeg','bmp','tif','tiff']);
const IMAGE_PAPER_MM={A0:[841,1189],A1:[594,841],A2:[420,594],A3:[297,420],A4:[210,297],A5:[148,210],A6:[105,148]};

function imageEntryFromAsset(asset,title,level){
  const entry={id:uuid('image'),documentId:uuid('document'),type:'file',sourcePath:asset.sourcePath,title:title||asset.title,titleManual:true,include:true,ignored:false,showTitle:true,toc:true,missing:false,newPage:true,autoGenerated:true,fileType:String(asset.fileType||'png').toLowerCase(),clipboardAsset:Boolean(asset.clipboardAsset),managedProjectAsset:true,level,layout:{}};
  entry.generatedDocumentName=config.documentNaming?.applyToSources?buildDocumentName(entry):'';return entry;
}

function resolvedImageDocumentSize(options,info){
  let width,height,margin=10;
  if(options.paper==='fit'){
    width=Math.max(25,Math.min(2000,Number(info.width||1)/Number(info.dpiX||96)*25.4));
    height=Math.max(25,Math.min(2000,Number(info.height||1)/Number(info.dpiY||96)*25.4));margin=0;
  }else if(options.paper==='custom'){width=Math.max(25,Math.min(2000,Number(options.width)||210));height=Math.max(25,Math.min(2000,Number(options.height)||297));}
  else [width,height]=IMAGE_PAPER_MM[options.paper]||IMAGE_PAPER_MM.A4;
  const imageLandscape=Number(info.width||1)>Number(info.height||1),orientation=options.orientation==='auto'?(imageLandscape?'landscape':'portrait'):options.orientation;
  if((orientation==='landscape'&&height>width)||(orientation==='portrait'&&width>height))[width,height]=[height,width];
  return {widthMm:width,heightMm:height,marginMm:margin};
}

async function createImageDocument(asset,options){
  const info=asset.width?asset:await window.statik.imageInfo(asset.sourcePath),size=resolvedImageDocumentSize(options,info);
  if(options.mode==='word')return window.statik.createImageWordDocument({sourcePath:asset.sourcePath,filename:options.name,pageWidthMm:size.widthMm,pageHeightMm:size.heightMm,marginMm:size.marginMm});
  const pngBytes=await window.statik.imagePngBytes(asset.sourcePath),document=await PDFLib.PDFDocument.create(),image=await document.embedPng(pngBytes),pt=72/25.4,page=document.addPage([size.widthMm*pt,size.heightMm*pt]);
  const margin=size.marginMm*pt,availableWidth=Math.max(1,page.getWidth()-2*margin),availableHeight=Math.max(1,page.getHeight()-2*margin),scale=Math.min(availableWidth/image.width,availableHeight/image.height),width=image.width*scale,height=image.height*scale;
  page.drawImage(image,{x:(page.getWidth()-width)/2,y:(page.getHeight()-height)/2,width,height});
  document.setTitle(options.name);document.setCreator('Docdesign');document.setProducer('Docdesign 5.1.0 / pdf-lib');
  const bytes=await document.save({useObjectStreams:false});return window.statik.writeGeneratedAsset(bytes,`${options.name}.pdf`,'pdf');
}

async function insertImageAsset(asset,options,existingEntry=null){
  const current=existingEntry||selectedEntry(),level=existingEntry?Number(existingEntry.level||1):(current?Math.min(10,Number(current.level||1)+(current.type==='heading'?1:0)):1);
  let result=asset;
  if(options.mode!=='image')result=await createImageDocument(asset,options);
  result.clipboardAsset=asset.clipboardAsset;
  const entry=imageEntryFromAsset(result,options.name,level);
  if(entry.fileType==='pdf'){entry.importSourceAnnotations=true;entry.sourceAnnotationMode='preserve';}
  let index=existingEntry?config.entries.indexOf(existingEntry):config.entries.findIndex(item=>item.id===selectedId);
  if(existingEntry&&options.disposition==='replace')config.entries.splice(index,1,entry);else config.entries.splice(index>=0?index+1:config.entries.length,0,entry);
  selectedId=entry.id;selectedIds=new Set([entry.id]);lastSelectedId=entry.id;
  invalidatePreview(`${options.mode==='image'?'Bildobjekt':'Dokumentobjekt'} eingefügt – Vorschau aktualisieren`);renderEntries();
  const saved=await window.statik.saveProject(config);config=saved.config;$('saveState').textContent='Gespeichert';
  setStatus(options.mode==='image'?`${options.name} als Bildobjekt eingefügt`:`${options.name} als ${options.mode==='pdf'?'annotierbares PDF':'Word-Dokument'} dauerhaft angelegt`);
}

async function pasteImageFromClipboard(){
  if(busy)return;const now=new Date(),pad=value=>String(value).padStart(2,'0'),defaultName=`Screenshot ${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())} ${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  const options=await requestImageInsertOptions(defaultName);if(!options){setStatus('Einfügen aus Zwischenablage abgebrochen');return;}
  setBusy(true,'Bild aus Zwischenablage einfügen');$('busyMessage').textContent='Windows-Zwischenablage wird gelesen; das Original wird verlustfrei als PNG gespeichert …';
  try{const asset=await window.statik.importClipboardImage(options.name);if(!asset.success){await window.statik.showNotice({title:'Kein Bild in der Zwischenablage',message:asset.message});return;}asset.clipboardAsset=true;await insertImageAsset(asset,options);}
  catch(error){showError('Bild konnte nicht aus der Zwischenablage eingefügt werden',error);}finally{setBusy(false);}
}

async function insertImageFile(){
  if(busy)return;setBusy(true,'Bilddatei auswählen');
  try{const asset=await window.statik.importImageFile();if(asset.cancelled)return;setBusy(false);const options=await requestImageInsertOptions(asset.title);if(!options)return;setBusy(true,'Bilddatei einfügen');await insertImageAsset(asset,options);}
  catch(error){showError('Bilddatei konnte nicht eingefügt werden',error);}finally{setBusy(false);}
}

async function convertExistingImage(entry,forcedMode){
  if(!entry||entry.type!=='file'||!IMAGE_FILE_TYPES.has(String(entry.fileType||'').toLowerCase()))return;
  const options=await requestImageInsertOptions(entry.title||'Bilddokument',{forcedMode,conversion:true});if(!options)return;
  setBusy(true,forcedMode==='pdf'?'Annotierbares PDF wird angelegt':'Word-Dokument wird angelegt');
  try{await insertImageAsset({sourcePath:entry.sourcePath,title:entry.title,fileType:entry.fileType,managedProjectAsset:true},options,entry);}catch(error){showError('Bild konnte nicht umgewandelt werden',error);}finally{setBusy(false);}
}

function requestImageInsertOptions(defaultName,context={}){
  if(clipboardNameResolver)return Promise.resolve(null);$('clipboardImageName').value=defaultName;
  const remembered=localStorage.getItem('docdesign.imageInsertMode.v1')||'image',mode=context.forcedMode||remembered;$('imageInsertMode').value=mode;$('imageInsertMode').disabled=Boolean(context.forcedMode);
  $('imageInsertDispositionWrap').classList.toggle('hidden',!context.conversion);$('imageInsertDisposition').value='replace';
  $('imageDocumentOptions').classList.toggle('hidden',mode==='image');$('imageDocumentCustomSize').classList.toggle('hidden',$('imageDocumentPaper').value!=='custom');
  $('clipboardNameModal').classList.remove('hidden');setTimeout(()=>{$('clipboardImageName').focus();$('clipboardImageName').select();},0);
  return new Promise(resolve=>{clipboardNameResolver=resolve;});
}

function finishClipboardName(accepted){
  if(!clipboardNameResolver)return;const resolve=clipboardNameResolver;clipboardNameResolver=null;$('clipboardNameModal').classList.add('hidden');
  if(!accepted){resolve(null);return;}const mode=$('imageInsertMode').value,name=$('clipboardImageName').value.trim()||'Bilddokument';localStorage.setItem('docdesign.imageInsertMode.v1',mode);
  resolve({name,mode,paper:$('imageDocumentPaper').value,orientation:$('imageDocumentOrientation').value,width:Number($('imageDocumentWidth').value)||210,height:Number($('imageDocumentHeight').value)||297,disposition:$('imageInsertDisposition').value});
}

async function removeSelected() {
  const entries = [...selectedIds].map(id => config.entries.find(entry => entry.id === id)).filter(Boolean);
  if (!entries.length) return;
  if (entries.length > 1 && !window.confirm(`${entries.length} ausgewählte Elemente aus dem Bericht entfernen?\n\nDie Quelldateien bleiben unverändert und können jederzeit wieder aktiviert werden.`)) return;
  const affectedSources = entries.filter(entry => entry.type === 'file' || entry.autoGenerated);
  const removableCustom = new Set(entries.filter(entry => entry.type !== 'file' && !entry.autoGenerated).map(entry => entry.id));
  for (const entry of affectedSources) {
    entry.include = false;
    entry.ignored = false;
  }
  if (removableCustom.size) config.entries = config.entries.filter(entry => !removableCustom.has(entry.id));
  const firstIndex = Math.max(0, config.entries.findIndex(entry => entries.some(old => old.id === entry.id)));
  selectedId = config.entries[firstIndex]?.id || config.entries.at(-1)?.id || null;
  selectedIds = selectedId ? new Set([selectedId]) : new Set();
  invalidatePreview('Elemente entfernt – Vorschau wird aktualisiert');
  renderEntries();
  clearTimeout(saveTimer);
  try {
    const saved = await window.statik.saveProject(config);
    config = saved.config;
    $('saveState').textContent = 'Gespeichert';
    setStatus(`${entries.length} Element${entries.length === 1 ? '' : 'e'} aus dem Bericht entfernt; Quelldatei${entries.length === 1 ? '' : 'en'} unverändert`);
    if (entriesForEffectiveReport().some(entry => entry.include !== false && (entry.type === 'file' || entry.type === 'comment'))) await compile(true);
  } catch (error) {
    showError('Entfernen konnte nicht gespeichert werden', error);
  }
}

function ignoreSelected() {
  const sources = [...selectedIds].map(id => config.entries.find(entry => entry.id === id)).filter(entry => entry?.type === 'file');
  if (!sources.length) return;
  for (const entry of sources) { entry.ignored = true; entry.include = false; }
  selectedIds.clear();
  selectedId = null;
  invalidatePreview('Quellen ignoriert – Vorschau aktualisieren');
  renderEntries();
  scheduleSave();
  setStatus(`${sources.length} Quelle${sources.length === 1 ? '' : 'n'} ausgeblendet; Dateien unverändert`);
}

async function init() {
  initializeUiZoom();
  initializePdfZoom();
  initializeWorkspaceSplitters();
  initializeCollapsibleSections();
  bindPointerSortEvents();
  applyTopPanelState();
  document.querySelectorAll('#projectFieldList textarea').forEach(field => field.addEventListener('keydown', insertProjectFieldLineBreak));
  bindProjectFields();
  bindGlobalPageNumbering();
  bindTypography();
  bindOfficeAndHeaderFooter();
  bindProjectContacts();
  bindInspector();
  $('formatBrushBtn').addEventListener('click',openFormatBrushModal);
  $('closeFormatBrushBtn').addEventListener('click',closeFormatBrushModal);
  $('cancelFormatBrushBtn').addEventListener('click',closeFormatBrushModal);
  $('activateFormatBrushBtn').addEventListener('click',activateFormatBrush);
  $('formatBrushAll').addEventListener('change',event=>{document.querySelectorAll('[data-format-brush-group]').forEach(input=>{input.checked=event.target.checked;});});
  document.querySelectorAll('[data-format-brush-group]').forEach(input=>input.addEventListener('change',()=>{$('formatBrushAll').checked=[...document.querySelectorAll('[data-format-brush-group]')].every(item=>item.checked);}));
  $('formatBrushApplyBtn').addEventListener('click',()=>applyActiveFormatBrush());
  $('formatBrushUndoBtn').addEventListener('click',undoFormatBrush);
  $('formatBrushCancelBtn').addEventListener('click',()=>{if(formatBrushState.active)cancelFormatBrush(false);else{formatBrushState.lastUndo=null;renderFormatBrushUi();}});
  $('formatBrushModal').addEventListener('click',event=>{if(event.target===$('formatBrushModal'))closeFormatBrushModal();});
  $('contextOpenSourceBtn').addEventListener('click',()=>{const entry=structureEntryById(contextSourceId);hideSourceContextMenu();openSourceEntry(entry);});
  $('contextRevealSourceBtn').addEventListener('click',()=>{const entry=structureEntryById(contextSourceId);hideSourceContextMenu();revealSourceEntry(entry);});
  $('contextRelinkSourceBtn').addEventListener('click',()=>{const entry=structureEntryById(contextSourceId);hideSourceContextMenu();relinkSourceEntry(entry);});
  $('contextConvertImagePdfBtn').addEventListener('click',()=>{const entry=structureEntryById(contextSourceId);hideSourceContextMenu();convertExistingImage(entry,'pdf');});
  $('contextConvertImageWordBtn').addEventListener('click',()=>{const entry=structureEntryById(contextSourceId);hideSourceContextMenu();convertExistingImage(entry,'word');});
  document.addEventListener('click',event=>{if(!$('sourceContextMenu').contains(event.target))hideSourceContextMenu();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'){hideSourceContextMenu();if(!$('formatBrushModal').classList.contains('hidden'))closeFormatBrushModal();else if(formatBrushState.active)cancelFormatBrush(false);}});
  $('entryList').addEventListener('scroll',hideSourceContextMenu,{passive:true});
  $('detailsToggle').addEventListener('click', () => {
    reportSettingsOpen=!reportSettingsOpen;
    localStorage.setItem('docdesign.reportSettingsOpen',String(reportSettingsOpen));
    applyTopPanelState();
  });
  $('toggleProjectInfoBtn').addEventListener('click', toggleProjectInfo);
  $('compactProjectSummary').addEventListener('click', toggleProjectInfo);
  $('selectProjectFolderHeaderBtn').addEventListener('click', () => changeProjectFolder(null));
  $('projectDataHeaderBtn').addEventListener('click', openProjectDataModal);
  $('projectDataBtn').addEventListener('click', openProjectDataModal);
  $('closeProjectDataBtn').addEventListener('click', closeProjectDataModal);
  $('saveProjectDataBtn').addEventListener('click', saveAndCloseProjectData);
  $('projectDataModal').addEventListener('click', event => { if (event.target === $('projectDataModal')) closeProjectDataModal(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !$('projectDataModal').classList.contains('hidden')) closeProjectDataModal(); });
  $('saveBtn').addEventListener('click', () => saveProject(true));
  $('selectProjectFolderBtn').addEventListener('click', () => changeProjectFolder(null));
  $('openProjectFolderBtn').addEventListener('click', () => window.statik.openProjectFolder().catch(error => showError('Projektordner konnte nicht geöffnet werden', error)));
  $('selectProjectLibraryRootBtn').addEventListener('click', selectProjectLibraryRoot);
  $('scanProjectLibraryBtn').addEventListener('click', scanProjectLibrary);
  $('recentProjectsList').addEventListener('click',event=>{
    const card=event.target.closest('.recent-project-card');if(!card)return;
    if(event.target.closest('.recent-project-open'))openRecentProject(card.dataset.projectPath);
    else if(event.target.closest('.recent-project-remove'))removeRecentProject(card.dataset.projectPath);
  });
  $('applyProjectFolderBtn').addEventListener('click', () => changeProjectFolder($('projectFolderInput').value));
  $('projectFolderInput').addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      changeProjectFolder(event.target.value);
    }
  });
  $('rescanBtn').addEventListener('click', rescan);
  $('helpBtn').addEventListener('click',openHelp);
  $('closeHelpBtn').addEventListener('click',closeHelp);
  $('helpModal').addEventListener('click',event=>{if(event.target===$('helpModal'))closeHelp();});
  $('closeCompatibilityBtn').addEventListener('click',closeCompatibilityReference);
  $('compatibilityModal').addEventListener('click',event=>{if(event.target===$('compatibilityModal'))closeCompatibilityReference();});
  $('testLatexProfileBtn').addEventListener('click',testLatexProfile);
  $('copyAiPromptBtn').addEventListener('click',copyCompatibilityPrompt);
  $('revisionBtn').addEventListener('click', openRevisionModal);
  $('closeRevisionBtn').addEventListener('click', closeRevisionModal);
  $('revisionRecoveryBtn').addEventListener('click',()=>recoverRevisionStore({persist:true,showResult:true}).catch(error=>showError('Revisions-Recovery fehlgeschlagen',error)));
  $('freezeRevisionBtn').addEventListener('click', freezeActiveRevision);
  $('thawRevisionBtn').addEventListener('click', thawActiveRevision);
  $('detectChangesBtn').addEventListener('click', prepareNextRevision);
  $('nextRevisionBtn').addEventListener('click', createNextRevision);
  $('returnWorkspaceBtn').addEventListener('click',returnToEditableWorkspace);
  $('revisionList').addEventListener('click',event=>{const stateButton=event.target.closest('.view-revision-state'),thawButton=event.target.closest('.thaw-revision-state'),pdfButton=event.target.closest('.view-revision-pdf');if(thawButton)showHistoricalRevision(thawButton.dataset.revisionId).then(ok=>{if(ok)return thawActiveRevision();}).catch(error=>showError('Historische Revision konnte nicht geöffnet werden',error));else if(stateButton)showHistoricalRevision(stateButton.dataset.revisionId).catch(error=>showError('Historische Revision konnte nicht angezeigt werden',error));else if(pdfButton)viewRevisionPdf(pdfButton.dataset.revisionId);});
  $('cancelChangeReviewBtn').addEventListener('click',cancelChangeReview);
  $('confirmChangeReviewBtn').addEventListener('click',confirmChangeReview);
  $('changeOverallDescription').addEventListener('input',event=>{if(pendingChangeReview)pendingChangeReview.overallDescription=event.target.value;validateChangeReviewUi();});
  $('changeReviewList').addEventListener('input',event=>{const row=event.target.closest('[data-change-index]');if(!row||!pendingChangeReview)return;const item=pendingChangeReview.changes[Number(row.dataset.changeIndex)];if(event.target.classList.contains('change-description'))item.description=event.target.value;validateChangeReviewUi();});
  $('changeReviewList').addEventListener('change',event=>{const row=event.target.closest('[data-change-index]');if(!row||!pendingChangeReview||!event.target.classList.contains('change-not-required'))return;const item=pendingChangeReview.changes[Number(row.dataset.changeIndex)];item.notRequired=event.target.checked;const textarea=row.querySelector('.change-description');textarea.disabled=item.notRequired;validateChangeReviewUi();});
  $('activeRevisionId').addEventListener('input', event => {
    if (config.revision.frozen) return;
    const code = normalizeRevisionCode(event.target.value);
    event.target.value = code;
    const valid = isValidRevisionCode(code);
    event.target.setCustomValidity(valid ? '' : 'Zulässig sind nur 0, A-Z oder AA-ZZ; A1 ist nicht erlaubt.');
    if (valid) { setActiveRevisionCode(code); populateNamingMask(); scheduleSave(); renderRevisionState(); }
  });
  $('revisionDescription').addEventListener('input', event => {config.revision.description=event.target.value;scheduleSave();});
  $('previewBtn').addEventListener('click', requestPreviewRefresh);
  $('buildBtn').addEventListener('click', () => compile(false));
  $('openOutputBtn').addEventListener('click', () => window.statik.openOutputFolder().catch(error => showError('Ausgabeordner', error)));
  $('togglePreviewContentsBtn').addEventListener('click', () => setPreviewContentsOpen(!previewContentsOpen));
  $('closePreviewContentsBtn').addEventListener('click', () => setPreviewContentsOpen(false));
  $('previewSourceBookmarksVisible').checked=previewSourceBookmarksVisible;
  $('previewSourceBookmarksVisible').addEventListener('change',event=>{previewSourceBookmarksVisible=event.target.checked;localStorage.setItem('docdesign.previewSourceBookmarksVisible.v1',String(previewSourceBookmarksVisible));renderPreviewNavigation();});
  $('annotationModeBtn').addEventListener('click', () => setAnnotationPreviewMode(!annotationPreviewMode).catch(error => showError('Annotationseditor konnte nicht geöffnet werden', error)));
  $('previewViewMode').value = previewViewMode;
  $('previewCoverSolo').checked=previewCoverSolo;
  $('previewCoverSoloWrap').classList.toggle('hidden',!previewViewMode.includes('double'));
  $('previewViewMode').addEventListener('change', event => {
    const requestedMode = event.target.value;
    if (annotationPreviewMode) setAnnotationPreviewMode(false).then(() => applyPreviewViewMode(requestedMode)).catch(error => showError('PDF-Ansicht konnte nicht gewechselt werden', error));
    else applyPreviewViewMode(requestedMode).catch(error => showError('PDF-Ansicht konnte nicht gewechselt werden', error));
  });
  $('previewCoverSolo').addEventListener('change',event=>{previewCoverSolo=event.target.checked;localStorage.setItem('docdesign.previewCoverSolo.v1',String(previewCoverSolo));if(previewOutputUrl)window.docdesignPreview.setViewMode(previewViewMode,true,previewCoverSolo).catch(error=>showError('Doppelseitenansicht',error));});
  $('previewPrevBtn').addEventListener('click', () => navigatePreviewStep(-1));
  $('previewNextBtn').addEventListener('click', () => navigatePreviewStep(1));
  $('previewPageInput').addEventListener('change', event => navigatePreviewPage(event.target.value));
  $('pdfStage').addEventListener('click',handlePreviewObjectClick);
  for (const [id,tool] of [['annotationSelectBtn','select'],['annotationTextBtn','text'],['annotationNoteBtn','note'],['annotationHighlightBtn','highlight'],['annotationRectBtn','rectangle'],['annotationArrowBtn','arrow'],['annotationFreehandBtn','freehand']]) $(id).addEventListener('click', () => setAnnotationTool(tool));
  window.addEventListener('docdesign-annotation-change', event => persistAnnotationChange(event.detail));
  window.addEventListener('docdesign-annotation-message', event => setStatus(event.detail.message, 'warning'));
  window.addEventListener('docdesign-preview-loading', event => {
    const detail = event.detail || {};
    showPreviewStatus(detail.phase || 'PDF wird geladen …');
  });
  window.addEventListener('docdesign-preview-error', event => {
    const detail = event.detail || {};
    const diagnostics = [detail.message, detail.page ? `Seite: ${detail.page}${detail.pageCount ? ` / ${detail.pageCount}` : ''}` : '', detail.stack].filter(Boolean).join('\n\n');
    showPreviewStatus(`PDF-Vorschau fehlgeschlagen${detail.phase ? `: ${detail.phase}` : ''}`, diagnostics, true);
    setStatus('PDF-Vorschau konnte nicht gerendert werden', 'error');
  });
  window.addEventListener('docdesign-preview-page-rendered', event => {
    hidePreviewStatus();
    previewCurrentPage = event.detail.page;
    $('previewPageInput').value = previewCurrentPage;
    renderPreviewNavigation();
    setStatus(`PDF-Seite ${previewCurrentPage} von ${event.detail.pageCount} angezeigt`);
  });
  $('retryPreviewBtn').addEventListener('click', retryPreviewLoad);
  setPreviewContentsOpen(previewContentsOpen);
  setAnnotationTool('select');
  $('addHeadingBtn').addEventListener('click', addHeading);
  $('addCommentBtn').addEventListener('click', addComment);
  $('insertImageFileBtn').addEventListener('click',insertImageFile);
  $('pasteImageBtn').addEventListener('click', pasteImageFromClipboard);
  $('imageInsertMode').addEventListener('change',event=>$('imageDocumentOptions').classList.toggle('hidden',event.target.value==='image'));
  $('imageDocumentPaper').addEventListener('change',event=>$('imageDocumentCustomSize').classList.toggle('hidden',event.target.value!=='custom'));
  $('clipboardNameForm').addEventListener('submit', event => { event.preventDefault(); finishClipboardName(true); });
  $('cancelClipboardBtn').addEventListener('click', () => finishClipboardName(false));
  $('clipboardNameModal').addEventListener('click', event => { if (event.target === $('clipboardNameModal')) finishClipboardName(false); });
  $('removeBtn').addEventListener('click', removeSelected);
  $('ignoreBtn').addEventListener('click', ignoreSelected);
  $('wordDiagnosticBtn').addEventListener('click', diagnoseSelectedWord);
  $('replaceSourceBtn').addEventListener('click', replaceSelectedSource);
  $('openWordSourceBtn').addEventListener('click', openSelectedWordSource);
  $('openWordLogsBtn').addEventListener('click', openWordLogs);
  $('sourceFilter').addEventListener('change', () => renderEntries());
  document.addEventListener('keydown', event => {
    if (busy) return;
    const activeElement = document.activeElement;
    const tag = activeElement?.tagName;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v' && !['INPUT','TEXTAREA','SELECT'].includes(tag)) {
      event.preventDefault();
      pasteImageFromClipboard();
      return;
    }
    if(handleStructureKeyboardShortcut(event,$('entryList'),true))return;
    if (tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && activeElement.type !== 'checkbox')) return;
    if (event.key === 'Delete') {
      event.preventDefault();
      removeSelected();
    }
  });
  window.addEventListener('keydown', event => {
    if (event.key !== 'F5') return;
    event.preventDefault();
    event.stopPropagation();
    requestPreviewRefresh();
  }, true);
  window.statik.onProgress(message => { $('busyMessage').textContent = message; });

  try {
    const result = await window.statik.loadProject();
    applyLoadedProject(result);
    loadInstalledFonts();
  } catch (error) {
    showError('Projekt konnte nicht geladen werden', error);
  }
}

window.Docdesign507TestHooks={
  setConfig(value){config=value;},getConfig(){return config;},ensureConfigShape,centralDocumentValue,writeCentralDocumentValue,
  contactRoleCompany,writeContactRoleCompany,readBindingValue,writeBindingValue,buildDocumentName,applyCentralDataMigrationChoice,resolveCentralDataMigrationConflicts,
  entryHeaderFooterMode,entryHeaderFooterEnabled,applyEntryHeaderFooterMode,applyEntryHeaderFooterEnabled
};
window.Docdesign508TestHooks=window.Docdesign507TestHooks;
window.Docdesign509TestHooks={...window.Docdesign508TestHooks,entrySubtreeEnd,entryIdsForMove,moveEntriesForDrop};
window.Docdesign510TestHooks={...window.Docdesign509TestHooks,bindPointerSortEvents,bindPointerSortRow,beginPointerSortCandidate,pointerSortMove,finishPointerSort,pointerSortTargetAt,adjacentMovePlan,moveSelectionStep,
  setSelection(ids,primary){selectedIds=new Set(ids||[]);selectedId=primary||[...selectedIds][0]||null;lastSelectedId=selectedId;},pointerState(){return pointerSortState;}};
window.Docdesign510TestHooks={...window.Docdesign510TestHooks,resolvedImageDocumentSize,imageEntryFromAsset,createImageDocument};
window.Docdesign511TestHooks={...window.Docdesign510TestHooks,selectionAfterClick,applySelectionState,selectEntry,selectAllVisibleMovable,handleStructureKeyboardShortcut,changeStructureCheckbox,preserveSelectionForContext,preserveSelectionAfterCollapse,handleEntryDoubleClick,applyPropertyToEntries,applyLayoutToEntries,commonValue,parentHeadingIdsForEntry,navigationObjectId,objectRegionAt,capturePreviewNavigationIntent,resolvePreviewNavigationIntent,selectStructureObject,
  selectionState(){return{selectedIds:new Set(selectedIds),selectedId,lastSelectedId};},
  setSelection(ids,primary,anchor=primary){selectedIds=new Set(ids||[]);selectedId=primary||[...selectedIds][0]||null;lastSelectedId=anchor||selectedId;}};
window.Docdesign512TestHooks={...window.Docdesign511TestHooks,defaultPageNumberingSettings,normalizePageNumberingSettings,formatVisiblePageLabel,pageNumberingParents,effectivePageNumberingForEntry,entryPageNumberingScope,applyEntryPageNumberingScope,updateEntryPageNumbering};
window.Docdesign522TestHooks={...window.Docdesign512TestHooks,frontMatterEntries,physicalPagesForObject,headingDescendantIds,resolveStructurePreviewTarget,shouldNavigateStructureClick,navigateStructureEntryPreview};
window.Docdesign524TestHooks={...window.Docdesign522TestHooks,createRevisionFreezeCandidate,finalizeRevisionFreezeCandidate};
window.Docdesign525TestHooks={...window.Docdesign524TestHooks,isEditableRevisionWorkspace,createEditableRevisionWorkspace,historicalRevisionSnapshot,workspaceBaseRecord};
window.Docdesign526TestHooks={...window.Docdesign525TestHooks,isCorrectionRevisionWorkspace,revisionColor,ensureRevisionColor,revisionTagForEntry,markEntriesForRevision,annotateHistoricalRemovals,createHistoricalCorrectionWorkspace,mergeCommittedCorrectionIntoWorkspace,cleanEmbeddedWorkspace,correctionRecord,preserveCorrectionRecoveryPdf};
window.Docdesign527TestHooks={...window.Docdesign526TestHooks,reconcileFrozenRevisionCatalog,inferredFrozenPdfPath,thawActiveRevision};
window.Docdesign528TestHooks={...window.Docdesign527TestHooks,revisionDiscoveryCodes,readRevisionJson,projectFileExists,discoverArchivedRevision,recoverRevisionStore,resolveFrozenRevisionByCode,revisionRecoveryDiagnosis,renderRevisionRecoveryState,initializeRevisionStoreAfterLoad};
window.Docdesign532TestHooks={...window.Docdesign528TestHooks,captureFormatBrushPayload,applyFormatBrushPayload,snapshotFormatBrushTarget,restoreFormatBrushSnapshot,brushLayoutCompatible,brushIdentityCompatible,brushImageCompatible,FORMAT_BRUSH_LAYOUT_KEYS,FORMAT_BRUSH_FRAME_KEYS,FORMAT_BRUSH_CROP_KEYS};
window.Docdesign533TestHooks={...window.Docdesign532TestHooks,entryWidthPresetValue,layoutEstimateText};
window.Docdesign534TestHooks={...window.Docdesign533TestHooks,branchActivityMap,entriesForEffectiveReport,headingDescendants,headingActivationState,setStructureIncluded,createTextEntry};
if(!window.__DOCDESIGN_TEST__)init();
