import * as pdfjsLib from './pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.mjs';
window.DocdesignPdfJs = pdfjsLib;

const $ = id => document.getElementById(id);
const canvas = $('pdfCanvas');
const surface = $('pdfPageSurface');
const stage = $('pdfStage');
const layer = $('annotationLayer');
const ctx = canvas.getContext('2d', { alpha: false });
let documentTask = null;
let pdf = null;
let url = '';
let currentPage = 1;
let pageCount = 0;
let pageMap = [];
let annotations = [];
let tool = 'select';
let selectedId = null;
let interaction = null;
let renderSerial = 0;
let renderTask = null;
let resizeTimer = null;
let documentLoadSerial = 0;

function isRenderCancellation(error) {
  const name=String(error?.name||''),message=String(error?.message||error||'');
  return name==='RenderingCancelledException'||name==='AbortException'||
    /rendering\s+cancel(?:led|ed)(?:,?\s*page\s*\d+)?/i.test(message)||
    /render\s*task\s*(?:was\s*)?cancel(?:led|ed)/i.test(message);
}

function isStaleGeneration(generation) { return generation !== renderGeneration; }

async function settleCancelledTask(task) {
  if (!task) return;
  try { task.cancel?.(); } catch (_) {}
  try { await task.promise; } catch (error) { if (!isRenderCancellation(error)) throw error; }
}

async function cancelSingleRender() {
  ++renderSerial;
  const active=renderTask;renderTask=null;
  try { await settleCancelledTask(active); }
  catch(error){if(!isRenderCancellation(error))throw error;}
}

const clamp = v => Math.max(0, Math.min(1, Number(v) || 0));
const uid = () => `annotation-${Date.now()}-${Math.random().toString(16).slice(2)}`;

function emit(name, detail) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

function currentRegions() {
  return pageMap.filter(region => Number(region.finalPage) === currentPage);
}

function annotationsForCurrentPage() {
  const regions = currentRegions();
  return annotations.filter(annotation => regions.some(region => region.entryId === annotation.entryId && (annotation.logicalPage ? region.logicalPage === annotation.logicalPage : Number(region.sourcePage) === Number(annotation.sourcePage))));
}

function annotationRegion(annotation) {
  return currentRegions().find(region => region.entryId === annotation.entryId && (annotation.logicalPage ? region.logicalPage === annotation.logicalPage : Number(region.sourcePage) === Number(annotation.sourcePage)));
}

function finalRect(annotation) {
  const region = annotationRegion(annotation);
  if (!region) return null;
  const yStart=Number(region.sourceYStart||0), yEnd=Number(region.sourceYEnd||1), range=Math.max(.0001,yEnd-yStart);
  return {
    x: (region.x + clamp(annotation.x) * region.width) * surface.clientWidth,
    y: (region.y + clamp((clamp(annotation.y)-yStart)/range) * region.height) * surface.clientHeight,
    width: Math.max(8, clamp(annotation.width ?? .18) * region.width * surface.clientWidth),
    height: Math.max(8, clamp(annotation.height ?? .08)/range * region.height * surface.clientHeight),
    region
  };
}

function svg(tag, attrs = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

function renderAnnotationVisual(group, annotation, rect) {
  const type = annotation.type || 'text';
  if (type === 'highlight') {
    group.appendChild(svg('rect', { x: rect.x, y: rect.y, width: rect.width, height: rect.height, fill: '#ffeb3b', 'fill-opacity': '.35', stroke: '#e1b800', 'stroke-width': '1' }));
  } else if (type === 'rectangle') {
    group.appendChild(svg('rect', { x: rect.x, y: rect.y, width: rect.width, height: rect.height, fill: 'none', stroke: '#b10508', 'stroke-width': '3' }));
  } else if (type === 'arrow') {
    const x2 = rect.x + rect.width, y2 = rect.y + rect.height;
    group.appendChild(svg('line', { x1: rect.x, y1: rect.y, x2, y2, stroke: '#b10508', 'stroke-width': '3' }));
    const angle = Math.atan2(rect.height, rect.width), len = 14;
    const p1 = `${x2},${y2}`;
    const p2 = `${x2 - len * Math.cos(angle - .5)},${y2 - len * Math.sin(angle - .5)}`;
    const p3 = `${x2 - len * Math.cos(angle + .5)},${y2 - len * Math.sin(angle + .5)}`;
    group.appendChild(svg('polygon', { points: `${p1} ${p2} ${p3}`, fill: '#b10508' }));
  } else if (type === 'freehand') {
    const ys=Number(rect.region.sourceYStart||0),ye=Number(rect.region.sourceYEnd||1),yr=Math.max(.0001,ye-ys);
    const points = (annotation.points || []).map(point => `${rect.region.x * surface.clientWidth + point.x * rect.region.width * surface.clientWidth},${rect.region.y * surface.clientHeight + ((point.y-ys)/yr) * rect.region.height * surface.clientHeight}`).join(' ');
    group.appendChild(svg('polyline', { points, fill: 'none', stroke: '#b10508', 'stroke-width': '3', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  } else {
    const note = type === 'note';
    group.appendChild(svg('rect', { x: rect.x, y: rect.y, width: rect.width, height: rect.height, rx: '3', fill: note ? '#fff1bf' : '#ffffff', 'fill-opacity': '.94', stroke: '#b10508', 'stroke-width': note ? '2.5' : '1.5' }));
    const foreign = svg('foreignObject', { x: rect.x + 5, y: rect.y + 4, width: Math.max(1, rect.width - 10), height: Math.max(1, rect.height - 8) });
    const div = document.createElement('div');
    div.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    div.style.cssText = 'font:12px Arial,sans-serif;color:#111;white-space:pre-wrap;overflow:hidden;line-height:1.2;';
    div.textContent = annotation.text || 'Kommentar';
    foreign.appendChild(div); group.appendChild(foreign);
  }
}

function renderAnnotations() {
  layer.innerHTML = '';
  layer.setAttribute('viewBox', `0 0 ${surface.clientWidth || 1} ${surface.clientHeight || 1}`);
  for (const annotation of annotationsForCurrentPage()) {
    const rect = finalRect(annotation); if (!rect) continue;
    if (annotation.visible === false && tool !== 'select') continue;
    const group = svg('g', { class: `annotation${selectedId === annotation.id ? ' selected' : ''}${annotation.orphan ? ' orphan' : ''}`, 'data-id': annotation.id, opacity: annotation.visible === false ? '.18' : '1' });
    renderAnnotationVisual(group, annotation, rect);
    group.appendChild(svg('rect', { class: 'annotation-outline', x: rect.x, y: rect.y, width: rect.width, height: rect.height }));
    const hit = svg('rect', { x: rect.x, y: rect.y, width: rect.width, height: rect.height, fill: 'transparent', 'pointer-events': 'all' });
    hit.addEventListener('pointerdown', event => beginMove(event, annotation, rect));
    hit.addEventListener('click', event => { event.stopPropagation(); selectAnnotation(annotation.id); });
    group.appendChild(hit);
    if (selectedId === annotation.id) {
      const handle = svg('rect', { x: rect.x + rect.width - 6, y: rect.y + rect.height - 6, width: 12, height: 12, fill: '#1f78d1', cursor: 'nwse-resize' });
      handle.addEventListener('pointerdown', event => beginResize(event, annotation, rect));
      group.appendChild(handle);
    }
    layer.appendChild(group);
  }
  updateEditor();
}

function findAnnotation(id) { return annotations.find(item => item.id === id); }

function selectAnnotation(id) { selectedId = id; renderAnnotations(); }

function updateEditor() {
  const annotation = findAnnotation(selectedId);
  $('annotationEditor').classList.toggle('hidden', !annotation);
  if (!annotation) return;
  $('annotationText').value = annotation.text || '';
  $('annotationText').disabled = !['text', 'note'].includes(annotation.type);
  $('annotationVisible').checked = annotation.visible !== false;
  $('annotationPrint').checked = annotation.print !== false;
  $('annotationOrphanState').classList.toggle('hidden', !annotation.orphan);
}

function emitChange(annotation, action = 'update') {
  emit('docdesign-annotation-change', { action, annotation: structuredClone(annotation) });
}

function relativePointer(event, region) {
  const bounds = surface.getBoundingClientRect();
  const fx = (event.clientX - bounds.left) / bounds.width;
  const fy = (event.clientY - bounds.top) / bounds.height;
  const localY=clamp((fy-region.y)/region.height), yStart=Number(region.sourceYStart||0), yEnd=Number(region.sourceYEnd||1);
  return { x: clamp((fx - region.x) / region.width), y: yStart + localY * (yEnd-yStart) };
}

function beginMove(event, annotation) {
  if (tool !== 'select') return;
  event.preventDefault(); event.stopPropagation(); selectAnnotation(annotation.id);
  const region = annotationRegion(annotation); if (!region) return;
  const start = relativePointer(event, region), original = { x: annotation.x, y: annotation.y };
  interaction = { type: 'move', annotation, region, start, original };
  event.currentTarget.setPointerCapture(event.pointerId);
}

function beginResize(event, annotation) {
  event.preventDefault(); event.stopPropagation();
  const region = annotationRegion(annotation); if (!region) return;
  const start = relativePointer(event, region), original = { width: annotation.width, height: annotation.height };
  interaction = { type: 'resize', annotation, region, start, original };
  event.currentTarget.setPointerCapture(event.pointerId);
}

function regionAt(event) {
  const bounds = surface.getBoundingClientRect();
  const x = (event.clientX - bounds.left) / bounds.width, y = (event.clientY - bounds.top) / bounds.height;
  return currentRegions().find(region => x >= region.x && x <= region.x + region.width && y >= region.y && y <= region.y + region.height);
}

function beginCreate(event) {
  if (tool === 'select' || event.target.closest('.annotation')) return;
  const region = regionAt(event);
  if (!region) { emit('docdesign-annotation-message', { message: 'An dieser Stelle ist kein Quellobjekt hinterlegt.' }); return; }
  event.preventDefault();
  const point = relativePointer(event, region);
  const annotation = {
    id: uid(), entryId: region.entryId, sourcePage: region.sourcePage, logicalPage:region.logicalPage || null, type: tool,
    x: point.x, y: point.y, width: .01, height: .01,
    text: ['text','note'].includes(tool) ? 'Kommentar' : '', visible: true, print: true,
    sourcePageWidth: region.sourceWidth, sourcePageHeight: region.sourceHeight,
    orphan: false, points: tool === 'freehand' ? [point] : undefined
  };
  annotations.push(annotation); selectedId = annotation.id;
  interaction = { type: 'create', annotation, region, start: point };
  layer.setPointerCapture(event.pointerId); renderAnnotations();
}

layer.addEventListener('pointerdown', beginCreate);
layer.addEventListener('pointermove', event => {
  if (!interaction) return;
  const p = relativePointer(event, interaction.region), a = interaction.annotation;
  if (interaction.type === 'move') {
    a.x = clamp(interaction.original.x + p.x - interaction.start.x);
    a.y = clamp(interaction.original.y + p.y - interaction.start.y);
  } else if (interaction.type === 'resize') {
    a.width = Math.max(.01, clamp(interaction.original.width + p.x - interaction.start.x));
    a.height = Math.max(.01, clamp(interaction.original.height + p.y - interaction.start.y));
  } else if (a.type === 'freehand') {
    a.points.push(p);
    const xs = a.points.map(x => x.x), ys = a.points.map(x => x.y);
    a.x = Math.min(...xs); a.y = Math.min(...ys); a.width = Math.max(...xs) - a.x; a.height = Math.max(...ys) - a.y;
  } else {
    a.x = Math.min(interaction.start.x, p.x); a.y = Math.min(interaction.start.y, p.y);
    a.width = Math.max(.01, Math.abs(p.x - interaction.start.x)); a.height = Math.max(.01, Math.abs(p.y - interaction.start.y));
  }
  renderAnnotations();
});
layer.addEventListener('pointerup', () => {
  if (!interaction) return;
  const annotation = interaction.annotation;
  interaction = null;
  emitChange(annotation, 'upsert'); renderAnnotations();
  if (['text','note'].includes(annotation.type)) { $('annotationText').focus(); $('annotationText').select(); }
});

$('annotationText').addEventListener('input', event => { const a = findAnnotation(selectedId); if (a) { a.text = event.target.value; emitChange(a); renderAnnotations(); } });
$('annotationVisible').addEventListener('change', event => { const a = findAnnotation(selectedId); if (a) { a.visible = event.target.checked; emitChange(a); renderAnnotations(); } });
$('annotationPrint').addEventListener('change', event => { const a = findAnnotation(selectedId); if (a) { a.print = event.target.checked; emitChange(a); } });
$('deleteAnnotationBtn').addEventListener('click', () => { const a = findAnnotation(selectedId); if (!a) return; annotations = annotations.filter(x => x.id !== a.id); selectedId = null; emitChange(a, 'delete'); renderAnnotations(); });
$('closeAnnotationEditorBtn').addEventListener('click', () => { selectedId = null; renderAnnotations(); });

const continuousRoot = $('pdfContinuous');
let viewMode = 'continuous-single';
let coverSolo = true;
let pdfZoomMode = 'page';
let pdfZoomPercent = 100;
let continuousObserver = null;
let continuousSlots = [];
let continuousSpreads = [];
let continuousTasks = new Map();
let continuousRequestTokens = new Map();
let renderedPages = new Map();
let pageAspects = new Map();
let pageBaseSizes = new Map();
let firstPageAspect = 1 / Math.sqrt(2);
let firstPageSize = { width: 595, height: 842 };
let scrollFrame = 0;
let renderGeneration = 0;
let navigationLockPage = 0;
let navigationLockUntil = 0;
const MAX_RENDERED_PAGES = 12;

function renderPixelRatio() {
  return Math.max(1, window.devicePixelRatio || 1);
}

function isDoubleMode() { return viewMode === 'continuous-double' || viewMode === 'paged-double'; }
function isContinuousMode() { return viewMode === 'continuous-single' || viewMode === 'continuous-double'; }
function spreadPagesFor(pageNumber) {
  pageNumber=Math.max(1,Math.min(Number(pageNumber)||1,pageCount||1));
  if(!isDoubleMode())return [pageNumber];
  if(coverSolo){if(pageNumber===1)return [1];const start=pageNumber%2===0?pageNumber:pageNumber-1;return [start,start+1].filter(n=>n<=pageCount);}
  const start=pageNumber%2===1?pageNumber:pageNumber-1;return [start,start+1].filter(n=>n<=pageCount);
}
function scaleForPages(pageNumbers,primaryBase=null) {
  const sizes=pageNumbers.map((number,index)=>pageBaseSizes.get(number)||(index===0&&primaryBase?primaryBase:firstPageSize));
  if(pdfZoomMode==='custom')return Math.max(.1,Math.min(5,pdfZoomPercent/100));
  const gap=pageNumbers.length>1?12:0,availableWidth=Math.max(120,stage.clientWidth-34-gap),availableHeight=Math.max(120,stage.clientHeight-28);
  const totalWidth=sizes.reduce((sum,size)=>sum+size.width,0),maxHeight=Math.max(...sizes.map(size=>size.height));
  if(pdfZoomMode==='width')return Math.max(.1,Math.min(5,availableWidth/totalWidth));
  return Math.max(.1,Math.min(5,Math.min(availableWidth/totalWidth,availableHeight/maxHeight)));
}

async function renderSinglePage() {
  if (!pdf) return;
  const serial = ++renderSerial, generation = renderGeneration, requestedPage=currentPage;
  const previous=renderTask;renderTask=null;
  try { await settleCancelledTask(previous); }
  catch(error){if(!isStaleGeneration(generation)){emit('docdesign-preview-error',{phase:'Vorherigen Seitenrender beenden',message:error?.message||String(error),stack:error?.stack||'',page:requestedPage,pageCount,url});throw error;}return;}
  if(serial!==renderSerial||isStaleGeneration(generation)||!pdf)return;
  let page;
  try { page = await pdf.getPage(requestedPage); }
  catch (error) { if(isRenderCancellation(error)||serial!==renderSerial||isStaleGeneration(generation))return;emit('docdesign-preview-error', { phase:'Seite laden', message:error?.message||String(error), stack:error?.stack||'', page:requestedPage, pageCount, url }); throw error; }
  if(serial!==renderSerial||isStaleGeneration(generation)||!pdf)return;
  const base = page.getViewport({ scale: 1 });pageBaseSizes.set(requestedPage,{width:base.width,height:base.height});
  const scale = scaleForPages([requestedPage],base);
  const viewport = page.getViewport({ scale });
  const ratio = renderPixelRatio();
  canvas.width = Math.floor(viewport.width * ratio); canvas.height = Math.floor(viewport.height * ratio);
  canvas.style.width = `${viewport.width}px`; canvas.style.height = `${viewport.height}px`;
  surface.style.width = `${viewport.width}px`; surface.style.height = `${viewport.height}px`;
  if (serial !== renderSerial || isStaleGeneration(generation)) return;
  let localTask=null;
  try {
    localTask = page.render({ canvasContext: ctx, viewport, transform: ratio === 1 ? null : [ratio,0,0,ratio,0,0] });
    renderTask=localTask;
    await localTask.promise;
  } catch (error) {
    if (!isRenderCancellation(error)&&serial===renderSerial&&!isStaleGeneration(generation)) {
      emit('docdesign-preview-error', { phase:'Seite rendern', message:error?.message||String(error), stack:error?.stack||'', page:requestedPage, pageCount, url });
      throw error;
    }
    return;
  } finally {
    if (renderTask===localTask) renderTask = null;
  }
  if (serial !== renderSerial || isStaleGeneration(generation)) return;
  renderAnnotations();
}

function createPageSlot(pageNumber) {
  const slot=document.createElement('section');slot.className='pdf-continuous-page';slot.dataset.page=String(pageNumber);slot.setAttribute('aria-label',`PDF-Seite ${pageNumber}`);
  const badge=document.createElement('span');badge.className='pdf-continuous-page-number';badge.textContent=String(pageNumber);
  const placeholder=document.createElement('div');placeholder.className='pdf-continuous-placeholder';placeholder.textContent=`Seite ${pageNumber}`;
  slot.append(badge,placeholder);continuousSlots[pageNumber-1]=slot;return slot;
}

function spreadList() {
  if(!isDoubleMode())return Array.from({length:pageCount},(_,index)=>[index+1]);
  const spreads=[];let page=1;if(coverSolo&&pageCount){spreads.push([1]);page=2;}
  for(;page<=pageCount;page+=2)spreads.push([page,...(page+1<=pageCount?[page+1]:[])]);return spreads;
}

function layoutSpread(spread) {
  const pages=JSON.parse(spread.dataset.pages||'[]');const scale=scaleForPages(pages);
  let maxHeight=0,totalWidth=0;
  for(const pageNumber of pages){const size=pageBaseSizes.get(pageNumber)||firstPageSize;const slot=continuousSlots[pageNumber-1];if(!slot)continue;const width=size.width*scale,height=size.height*scale;slot.style.width=`${width}px`;slot.style.minHeight=`${height}px`;maxHeight=Math.max(maxHeight,height);totalWidth+=width;}
  spread.style.width=`${Math.max(1,totalWidth+(pages.length-1)*12)}px`;spread.style.minHeight=`${Math.max(120,maxHeight)}px`;
}

function layoutContinuousSlots() { for(const spread of continuousSpreads)layoutSpread(spread); }

async function clearContinuousViewer() {
  if (continuousObserver) { continuousObserver.disconnect(); continuousObserver = null; }
  if (scrollFrame) { cancelAnimationFrame(scrollFrame); scrollFrame = 0; }
  const records=[...continuousTasks.values()];
  continuousRequestTokens.clear();
  for (const record of records) try { record.cancel?.(); } catch (_) {}
  await Promise.allSettled(records.map(record=>record.promise));
  continuousTasks.clear();
  for(const state of renderedPages.values())state.canvas?.remove();
  renderedPages.clear(); pageAspects.clear(); pageBaseSizes.clear(); continuousSlots=[];continuousSpreads=[];
  continuousRoot.innerHTML='';continuousRoot.classList.remove('paged-mode');
}

async function buildContinuousViewer(generation=renderGeneration) {
  await clearContinuousViewer();if(!pdf||!pageCount||isStaleGeneration(generation))return;
  const fragment=document.createDocumentFragment();
  for(const pages of spreadList()){
    const spread=document.createElement('div');spread.className='pdf-spread';spread.dataset.pages=JSON.stringify(pages);for(const pageNumber of pages)spread.appendChild(createPageSlot(pageNumber));fragment.appendChild(spread);continuousSpreads.push(spread);
  }
  continuousRoot.appendChild(fragment);layoutContinuousSlots();
  continuousObserver=new IntersectionObserver(entries=>{if(isStaleGeneration(generation))return;for(const entry of entries)if(entry.isIntersecting){const pages=JSON.parse(entry.target.dataset.pages||'[]');pages.forEach(page=>renderContinuousPage(page).catch(error=>reportContinuousError(error,page,generation)));}scheduleCurrentPageFromScroll();},{root:stage,rootMargin:'1400px 0px',threshold:[0,.01,.25,.5,.75]});
  continuousSpreads.forEach(spread=>continuousObserver.observe(spread));scheduleCurrentPageFromScroll();
}

async function buildPagedSpread(pageNumber,generation=renderGeneration) {
  await clearContinuousViewer();if(!pdf||isStaleGeneration(generation))return;
  continuousRoot.classList.add('paged-mode');const pages=spreadPagesFor(pageNumber);const spread=document.createElement('div');spread.className='pdf-spread paged';spread.dataset.pages=JSON.stringify(pages);for(const number of pages)spread.appendChild(createPageSlot(number));continuousRoot.appendChild(spread);continuousSpreads=[spread];layoutSpread(spread);return Promise.all(pages.map(number=>renderContinuousPage(number,true)));
}

function reportContinuousError(error,page=currentPage,generation=renderGeneration) {
  if (isRenderCancellation(error)||isStaleGeneration(generation)) return;
  emit('docdesign-preview-error', { phase:'Fortlaufende Seite rendern', message:error?.message||String(error), stack:error?.stack||'', page, pageCount, url });
}

async function trimContinuousPages(focusPage) {
  if (renderedPages.size <= MAX_RENDERED_PAGES) return;
  const candidates = [...renderedPages.entries()]
    .filter(([pageNumber]) => Math.abs(pageNumber - focusPage) > 3)
    .sort((a,b) => a[1].lastUsed - b[1].lastUsed);
  while (renderedPages.size > MAX_RENDERED_PAGES && candidates.length) {
    const [pageNumber, state] = candidates.shift();
    const active=continuousTasks.get(pageNumber);
    if(active){try{active.cancel?.();}catch(_){}await Promise.allSettled([active.promise]);if(continuousTasks.get(pageNumber)===active)continuousTasks.delete(pageNumber);}
    else await settleCancelledTask(state.task).catch(error=>reportContinuousError(error,pageNumber,renderGeneration));
    state.canvas.remove(); renderedPages.delete(pageNumber);
    const slot = continuousSlots[pageNumber - 1];
    if (slot && !slot.querySelector('.pdf-continuous-placeholder')) {
      const placeholder = document.createElement('div'); placeholder.className = 'pdf-continuous-placeholder'; placeholder.textContent = `Seite ${pageNumber}`; slot.appendChild(placeholder);
    }
  }
}

async function renderContinuousPage(pageNumber, force = false) {
  if (!pdf || viewMode === 'paged-single') return;
  pageNumber = Math.max(1, Math.min(Number(pageNumber) || 1, pageCount));
  const existing = renderedPages.get(pageNumber);
  if (existing && !force) { existing.lastUsed = performance.now(); return existing.canvas; }
  if (continuousTasks.has(pageNumber) && !force) return continuousTasks.get(pageNumber).promise;
  const generation = renderGeneration,token=Symbol(`page-${pageNumber}`);
  continuousRequestTokens.set(pageNumber,token);
  const slot = continuousSlots[pageNumber - 1];
  if (!slot) return;
  const previous=continuousTasks.get(pageNumber);
  const work = (async () => {
    if(previous){try{previous.cancel?.();}catch(_){}await Promise.allSettled([previous.promise]);}
    if(continuousRequestTokens.get(pageNumber)!==token||isStaleGeneration(generation)||viewMode==='paged-single'||!pdf)return;
    let page;
    try{page=await pdf.getPage(pageNumber);}catch(error){if(isRenderCancellation(error)||isStaleGeneration(generation)||continuousRequestTokens.get(pageNumber)!==token)return;throw error;}
    if (continuousRequestTokens.get(pageNumber)!==token||isStaleGeneration(generation) || viewMode === 'paged-single'||!pdf) return;
    const base = page.getViewport({ scale: 1 });
    const aspect = base.width / base.height; pageAspects.set(pageNumber, aspect);pageBaseSizes.set(pageNumber,{width:base.width,height:base.height});
    const scale = scaleForPages(spreadPagesFor(pageNumber),base);
    const viewport = page.getViewport({ scale });
    slot.style.width = `${viewport.width}px`; slot.style.minHeight = `${viewport.height}px`;
    let state = renderedPages.get(pageNumber);
    if (!state) {
      const pageCanvas = document.createElement('canvas'); pageCanvas.className = 'pdf-continuous-canvas'; pageCanvas.dataset.page = String(pageNumber);
      slot.querySelector('.pdf-continuous-placeholder')?.remove(); slot.appendChild(pageCanvas);
      state = { canvas: pageCanvas, task: null, lastUsed: performance.now() }; renderedPages.set(pageNumber, state);
    } else {
      state.lastUsed = performance.now();
    }
    if(continuousRequestTokens.get(pageNumber)!==token||isStaleGeneration(generation))return;
    const ratio = renderPixelRatio();
    state.canvas.width = Math.floor(viewport.width * ratio); state.canvas.height = Math.floor(viewport.height * ratio);
    state.canvas.style.width = `${viewport.width}px`; state.canvas.style.height = `${viewport.height}px`;
    const context = state.canvas.getContext('2d', { alpha:false });
    state.scale=scale;const localTask=page.render({ canvasContext:context, viewport, transform: ratio === 1 ? null : [ratio,0,0,ratio,0,0] });state.task=localTask;
    try{await localTask.promise;}catch(error){if(isRenderCancellation(error)||isStaleGeneration(generation)||continuousRequestTokens.get(pageNumber)!==token)return;throw error;}finally{if(state.task===localTask)state.task=null;}
    if(continuousRequestTokens.get(pageNumber)!==token||isStaleGeneration(generation))return;
    state.lastUsed = performance.now();
    const spread=slot.closest('.pdf-spread');if(spread){layoutSpread(spread);const desired=scaleForPages(JSON.parse(spread.dataset.pages||'[]'));for(const other of JSON.parse(spread.dataset.pages||'[]')){const otherState=renderedPages.get(other);if(other!==pageNumber&&otherState&&Math.abs((otherState.scale||0)-desired)>.002&&!continuousTasks.has(other))setTimeout(()=>renderContinuousPage(other,true).catch(error=>reportContinuousError(error,other,generation)),0);}}await trimContinuousPages(currentPage);
    return state.canvas;
  })();
  const record={generation,token,promise:work,cancel:() => { const state=renderedPages.get(pageNumber); try { state?.task?.cancel(); } catch (_) {} }};
  continuousTasks.set(pageNumber,record);
  try { return await work; }
  finally { if(continuousTasks.get(pageNumber)===record)continuousTasks.delete(pageNumber);if(continuousRequestTokens.get(pageNumber)===token)continuousRequestTokens.delete(pageNumber); }
}

function visibleContinuousPage() {
  if (!continuousSlots.length) return currentPage;
  const bounds = stage.getBoundingClientRect();
  const targetY = bounds.top + Math.min(bounds.height * .34, 240);
  let best = currentPage, bestDistance = Number.POSITIVE_INFINITY;
  for (const slot of continuousSlots) {
    const rect = slot.getBoundingClientRect();
    if (rect.bottom < bounds.top || rect.top > bounds.bottom) continue;
    const distance = targetY < rect.top ? rect.top-targetY : targetY > rect.bottom ? targetY-rect.bottom : 0;
    if (distance < bestDistance) { bestDistance = distance; best = Number(slot.dataset.page); }
  }
  return best;
}

function scheduleCurrentPageFromScroll() {
  if (!isContinuousMode() || scrollFrame) return;
  scrollFrame = requestAnimationFrame(() => {
    scrollFrame = 0;
    if (navigationLockPage && performance.now() < navigationLockUntil) return;
    navigationLockPage = 0;
    const pageNumber = visibleContinuousPage();
    if (pageNumber !== currentPage) {
      currentPage = pageNumber;
      emit('docdesign-preview-page-rendered', { page:currentPage, pageCount, reason:'scroll' });
    }
    const generation=renderGeneration;renderContinuousPage(pageNumber).catch(error=>reportContinuousError(error,pageNumber,generation));
  });
}

async function goToContinuousPage(pageNumber, targetId = '') {
  const generation=renderGeneration;
  const slot = continuousSlots[pageNumber - 1];
  if (!slot) return pageNumber;
  navigationLockPage = pageNumber; navigationLockUntil = performance.now() + 350;
  const align = () => { stage.scrollTop = Math.max(0, slot.offsetTop - continuousRoot.offsetTop - 4); };
  align();
  await renderContinuousPage(pageNumber);
  if(isStaleGeneration(generation)||!slot.isConnected)return pageNumber;
  align();
  currentPage = pageNumber;
  emit('docdesign-preview-page-rendered', { page:currentPage, pageCount, targetId, reason:'navigation' });
  setTimeout(() => { if (!isStaleGeneration(generation)&&slot.isConnected&&isContinuousMode() && navigationLockPage === pageNumber) { align(); navigationLockPage = 0; scheduleCurrentPageFromScroll(); } }, 360);
  return currentPage;
}

async function setViewMode(value, preservePage = true, nextCoverSolo = coverSolo) {
  const next=['continuous-single','continuous-double','paged-double','paged-single'].includes(value)?value:'continuous-single';
  const page = preservePage ? currentPage : 1;
  const generation=++renderGeneration;
  await cancelSingleRender();
  viewMode = next;coverSolo=nextCoverSolo!==false;
  continuousRoot.classList.toggle('hidden', viewMode === 'paged-single');
  surface.classList.toggle('hidden', viewMode !== 'paged-single');
  if (!pdf) return viewMode;
  if (isContinuousMode()) {
    await buildContinuousViewer(generation);if(isStaleGeneration(generation))return viewMode;
    await goToContinuousPage(page);
  } else if(viewMode==='paged-double') {
    currentPage=page;await buildPagedSpread(page,generation);if(!isStaleGeneration(generation))emit('docdesign-preview-page-rendered',{page:currentPage,pageCount,reason:'mode'});
  } else {
    await clearContinuousViewer();if(isStaleGeneration(generation))return viewMode;currentPage = page; stage.scrollTo({ top:0, left:0, behavior:'auto' });
    await renderSinglePage();if(!isStaleGeneration(generation))emit('docdesign-preview-page-rendered', { page:currentPage, pageCount, reason:'mode' });
  }
  return viewMode;
}

stage.addEventListener('scroll', scheduleCurrentPageFromScroll, { passive:true });
let wheelPagingLock=false;
stage.addEventListener('wheel',event=>{
  if(event.ctrlKey){event.preventDefault();window.docdesignPreview?.adjustZoom(event.deltaY<0?1:-1);return;}
  if(viewMode==='paged-double'||viewMode==='paged-single'){
    event.preventDefault();if(wheelPagingLock||Math.abs(event.deltaY)<2)return;wheelPagingLock=true;window.docdesignPreview?.step(event.deltaY>0?1:-1).finally(()=>setTimeout(()=>wheelPagingLock=false,120));
  }
},{passive:false});
window.addEventListener('wheel',event=>{if(event.ctrlKey&&!stage.contains(event.target))event.preventDefault();},{capture:true,passive:false});
for(const name of ['gesturestart','gesturechange','gestureend'])window.addEventListener(name,event=>{if(stage.contains(event.target))event.preventDefault();},{capture:true,passive:false});

window.docdesignPreview = {
  async load(payload) {
    const loadSerial=++documentLoadSerial,localUrl=payload.url;
    url = localUrl; pageMap = payload.pageMap || []; annotations = payload.annotations || [];
    viewMode=['continuous-single','continuous-double','paged-double','paged-single'].includes(payload.viewMode)?payload.viewMode:'continuous-single';coverSolo=payload.coverSolo!==false;
    pdfZoomMode=['page','width','custom'].includes(payload.zoomMode)?payload.zoomMode:'page';pdfZoomPercent=Math.max(25,Math.min(300,Number(payload.zoomPercent)||100));
    emit('docdesign-preview-loading', { phase:'PDF-Metadaten laden', url });
    try {
      ++renderGeneration;await cancelSingleRender();await clearContinuousViewer();
      const previousDocument=documentTask;documentTask=null;pdf=null;
      if (previousDocument) { try { await previousDocument.destroy(); } catch (error) { if(!isRenderCancellation(error)&&loadSerial===documentLoadSerial)throw error; } }
      if(loadSerial!==documentLoadSerial)return;
      const localDocumentTask=pdfjsLib.getDocument({ url:localUrl, disableRange:false, disableAutoFetch:true, disableStream:true, rangeChunkSize:1048576, isEvalSupported:false });
      documentTask=localDocumentTask;
      const loadedPdf=await localDocumentTask.promise;
      if(loadSerial!==documentLoadSerial){try{await localDocumentTask.destroy();}catch(_){}return;}
      pdf=loadedPdf;pageCount = pdf.numPages;
      if (payload.pageCount && Number(payload.pageCount) !== pageCount) throw new Error(`Seitenzahl stimmt nicht überein: erwartet ${payload.pageCount}, PDF.js liest ${pageCount}.`);
      currentPage = Math.max(1, Math.min(payload.page || currentPage, pageCount));
      const first = await pdf.getPage(currentPage); const firstBase = first.getViewport({scale:1}); firstPageAspect = firstBase.width/firstBase.height;firstPageSize={width:firstBase.width,height:firstBase.height};pageBaseSizes.set(currentPage,firstPageSize);
      emit('docdesign-preview-loading', { phase:`Seite ${currentPage} von ${pageCount} anzeigen`, pageCount });
      await setViewMode(viewMode, true, coverSolo);
      if(loadSerial!==documentLoadSerial)return;
      emit('docdesign-preview-zoom-changed',{mode:pdfZoomMode,percent:pdfZoomPercent});
      emit('docdesign-preview-page-rendered', { page:currentPage, pageCount, reason:'load' });
    } catch (error) {
      if(isRenderCancellation(error)||loadSerial!==documentLoadSerial)return;
      emit('docdesign-preview-error', { phase:'PDF laden', message:error?.message||String(error), stack:error?.stack||'', page:currentPage, pageCount, url });
      throw error;
    }
  },
  async goToPage(page, targetId = '') {
    currentPage = Math.max(1, Math.min(Number(page) || 1, pageCount || 1)); selectedId = null;
    if (isContinuousMode()) return goToContinuousPage(currentPage, targetId);
    if(viewMode==='paged-double'){const generation=++renderGeneration;await buildPagedSpread(currentPage,generation);if(!isStaleGeneration(generation))emit('docdesign-preview-page-rendered',{page:currentPage,pageCount,targetId,reason:'navigation'});return currentPage;}
    stage.scrollTo({ top:0, left:0, behavior:'auto' }); await renderSinglePage();
    emit('docdesign-preview-page-rendered', { page:currentPage, pageCount, targetId, reason:'navigation' }); return currentPage;
  },
  setTool(value) { tool = value || 'select'; selectedId = null; if (viewMode === 'paged-single') renderAnnotations(); },
  setAnnotations(value) { annotations = Array.isArray(value) ? structuredClone(value) : []; if (viewMode === 'paged-single') renderAnnotations(); },
  setViewMode,
  getViewMode() { return viewMode; },
  async setZoom(mode,percent=pdfZoomPercent,preservePage=true){const page=preservePage?currentPage:1,generation=++renderGeneration;pdfZoomMode=['page','width'].includes(mode)?mode:'custom';pdfZoomPercent=Math.max(25,Math.min(300,Number(percent)||100));emit('docdesign-preview-zoom-changed',{mode:pdfZoomMode,percent:pdfZoomPercent});if(!pdf)return;await cancelSingleRender();if(isContinuousMode()){await buildContinuousViewer(generation);if(!isStaleGeneration(generation))await goToContinuousPage(page);}else if(viewMode==='paged-double'){await buildPagedSpread(page,generation);}else{await clearContinuousViewer();if(!isStaleGeneration(generation))await renderSinglePage();}},
  async adjustZoom(direction){let base=pdfZoomMode==='custom'?pdfZoomPercent:Math.round(scaleForPages(spreadPagesFor(currentPage))*100);return this.setZoom('custom',base+(direction>0?10:-10),true);},
  getZoom(){return {mode:pdfZoomMode,percent:pdfZoomPercent};},
  async step(direction){if(viewMode==='paged-double'){const pair=spreadPagesFor(currentPage),target=direction>0?Math.min(pageCount,pair.at(-1)+1):Math.max(1,pair[0]-1);return this.goToPage(target);}return this.goToPage(currentPage+(direction>0?1:-1));},
  getStats() { if (isContinuousMode())trimContinuousPages(currentPage).catch(error=>reportContinuousError(error,currentPage,renderGeneration)); return { viewMode,coverSolo,zoomMode:pdfZoomMode,zoomPercent:pdfZoomPercent,pageCount, currentPage, renderedPages:renderedPages.size, renderedPageNumbers:[...renderedPages.keys()].sort((a,b)=>a-b), pendingPages:continuousTasks.size }; },
  async resize() {
    if (isContinuousMode()) {
      layoutContinuousSlots();
      const generation=renderGeneration;for (const pageNumber of [...renderedPages.keys()]) renderContinuousPage(pageNumber, true).catch(error=>reportContinuousError(error,pageNumber,generation));
    } else if(viewMode==='paged-double'){const generation=++renderGeneration;await buildPagedSpread(currentPage,generation);}else await renderSinglePage();
  },
  async unload() {
    ++documentLoadSerial;++renderGeneration;await cancelSingleRender();await clearContinuousViewer();
    if (documentTask) { try { await documentTask.destroy(); } catch (error) { if(!isRenderCancellation(error))throw error; } }
    documentTask = null; pdf = null; url = ''; currentPage = 1; pageCount = 0;
    pageMap = []; annotations = []; selectedId = null; interaction = null;
    canvas.width = 1; canvas.height = 1; canvas.style.width = '1px'; canvas.style.height = '1px';
    surface.style.width = '1px'; surface.style.height = '1px'; layer.innerHTML = '';
  }
};

new ResizeObserver(() => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (pdf) window.docdesignPreview.resize().catch(error=>reportContinuousError(error,currentPage,renderGeneration)); }, 120);
}).observe(stage);
window.addEventListener('docdesign-ui-scale-changed', () => { if (pdf) window.docdesignPreview.resize().catch(error=>reportContinuousError(error,currentPage,renderGeneration)); });
continuousRoot.classList.remove('hidden'); surface.classList.add('hidden');
window.DocdesignPreview521TestHooks={isRenderCancellation,getGeneration:()=>renderGeneration,getDocumentLoadSerial:()=>documentLoadSerial};
emit('docdesign-preview-ready', {});
