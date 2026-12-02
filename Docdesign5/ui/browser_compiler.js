'use strict';

(() => {
  const { PDFDocument, StandardFonts, rgb, degrees, PDFName, PDFHexString, PDFString, PDFArray, PDFDict, PDFRef, PDFNumber, PDFObjectCopier, decodePDFRawStream } = PDFLib;
  const MM = 72 / 25.4;
  const PAPER_MM = {
    A0: [841, 1189], A1: [594, 841], A2: [420, 594], A3: [297, 420],
    A4: [210, 297], A5: [148, 210], A6: [105, 148],
    Letter: [215.9, 279.4], Legal: [215.9, 355.6]
  };
  const CD = {
    red: rgb(177 / 255, 5 / 255, 8 / 255),
    redPrint: rgb(155 / 255, 20 / 255, 26 / 255),
    cool: rgb(168 / 255, 169 / 255, 171 / 255),
    warm: rgb(237 / 255, 234 / 255, 228 / 255),
    ink: rgb(18 / 255, 18 / 255, 18 / 255),
    muted: rgb(104 / 255, 105 / 255, 108 / 255)
  };
  let sourceNavigationModulePromise=null;
  async function inspectSourceNavigation(bytes){
    if(window.DocdesignSourceNavigation?.inspectPdfNavigation)return window.DocdesignSourceNavigation.inspectPdfNavigation(bytes);
    sourceNavigationModulePromise||=import('./source_navigation.mjs');
    return (await sourceNavigationModulePromise).inspectPdfNavigation(bytes);
  }

  const clamp = (value, min, max, fallback) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  const mmToPt = mm => Number(mm) * MM;
  function hexRgb(value, fallback = '#B10508') {
    let text=String(value||fallback).trim();if(!text.startsWith('#'))text='#'+text;
    if(/^#[0-9a-f]{3}$/i.test(text))text='#'+[...text.slice(1)].map(x=>x+x).join('');
    if(!/^#[0-9a-f]{6}$/i.test(text))text=fallback;
    return rgb(parseInt(text.slice(1,3),16)/255,parseInt(text.slice(3,5),16)/255,parseInt(text.slice(5,7),16)/255);
  }

  function pdfText(value) {
    return String(value || '')
      .replace(/[–—]/g, '-').replace(/→/g, '->').replace(/←/g, '<-')
      .replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/Δ/g, 'Delta').replace(/Ω/g, 'Ohm')
      .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•˜™š›œžŸ]/g, '?');
  }

  function wrapText(text, font, size, maxWidth) {
    const paragraphs = pdfText(text).replace(/\r/g, '').split('\n');
    const lines = [];
    for (const paragraph of paragraphs) {
      if (!paragraph.trim()) { lines.push(''); continue; }
      const words = paragraph.split(/\s+/);
      let line = '';
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, size) <= maxWidth || !line) line = candidate;
        else { lines.push(line); line = word; }
      }
      if (line) lines.push(line);
    }
    return lines;
  }

  function wrapTextHard(text, font, size, maxWidth) {
    const lines=[];
    for(const softLine of wrapText(text,font,size,maxWidth)){
      if(!softLine||font.widthOfTextAtSize(softLine,size)<=maxWidth){lines.push(softLine);continue;}
      let chunk='';
      for(const character of [...softLine]){
        const candidate=chunk+character;
        if(chunk&&font.widthOfTextAtSize(candidate,size)>maxWidth){lines.push(chunk);chunk=character;}
        else chunk=candidate;
      }
      if(chunk)lines.push(chunk);
    }
    return lines;
  }

  async function docWithFonts() {
    const pdf = await PDFDocument.create();
    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    return { pdf, regular, bold };
  }

  function layoutDefaults(config) {
    const source = config.layoutDefaults || {};
    return {
      layoutMode: source.layoutMode === 'automatic' ? 'automatic' : 'legacy',
      paperSize: source.paperSize || 'A4',
      customWidthMm: clamp(source.customWidthMm, 25, 2000, 210),
      customHeightMm: clamp(source.customHeightMm, 25, 2000, 297),
      orientation: source.orientation || 'portrait',
      itemsPerPage: [1, 2, 4].includes(Number(source.itemsPerPage)) ? Number(source.itemsPerPage) : 1,
      arrangement: source.arrangement === 'horizontal' ? 'horizontal' : 'vertical',
      marginMm: clamp(source.marginMm, 0, 100, 12),
      gapMm: clamp(source.gapMm, 0, 100, 6),
      horizontalGapMm: clamp(source.horizontalGapMm, 0, 100, source.gapMm ?? 6),
      verticalGapMm: clamp(source.verticalGapMm, 0, 100, source.gapMm ?? 6),
      objectMarginTopMm: clamp(source.objectMarginTopMm, 0, 100, 0),
      objectMarginBottomMm: clamp(source.objectMarginBottomMm, 0, 100, 0),
      objectMarginLeftMm: clamp(source.objectMarginLeftMm, 0, 100, 0),
      objectMarginRightMm: clamp(source.objectMarginRightMm, 0, 100, 0),
      widthMode: source.widthMode === 'fixed' ? 'fixed' : 'percent',
      widthPercent: clamp(source.widthPercent, 5, 100, 100),
      widthMm: clamp(source.widthMm, 5, 2000, 100),
      heightMode: ['content','remaining','percent','fixed'].includes(source.heightMode) ? source.heightMode : 'content',
      heightPercent: clamp(source.heightPercent, 5, 100, 100),
      heightMm: clamp(source.heightMm, 5, 2000, 100),
      newPagePerObject: source.newPagePerObject !== false,
      frameEnabled: source.frameEnabled === true,
      frameThicknessMm: clamp(source.frameThicknessMm, .1, 5, .5),
      frameColor: source.frameColor || '#B10508'
    };
  }

  function pageSize(layout, originalSize = null) {
    let widthMm;
    let heightMm;
    if (layout.paperSize === 'original' && originalSize) {
      let width = originalSize.width;
      let height = originalSize.height;
      if (layout.orientation === 'portrait' && width > height) [width, height] = [height, width];
      if (layout.orientation === 'landscape' && width < height) [width, height] = [height, width];
      return [width, height];
    }
    if (String(layout.paperSize).toLowerCase() === 'custom') {
      widthMm = clamp(layout.customWidthMm, 25, 2000, 210);
      heightMm = clamp(layout.customHeightMm, 25, 2000, 297);
    } else {
      [widthMm, heightMm] = PAPER_MM[layout.paperSize] || PAPER_MM.A4;
    }
    let width = mmToPt(widthMm);
    let height = mmToPt(heightMm);
    if (layout.orientation === 'landscape' && width < height) [width, height] = [height, width];
    if (layout.orientation === 'portrait' && width > height) [width, height] = [height, width];
    return [width, height];
  }

  function nonInherited(value, fallback) {
    return value === undefined || value === null || value === '' || value === 'inherit' ? fallback : value;
  }

  function pageRotationGeometry(page) {
    const raw=page.getSize(),angle=((Number(page.getRotation?.().angle)||0)%360+360)%360,quarter=angle===90||angle===270;
    const point=(x,y)=>angle===90?{x:y,y:raw.width-x}:angle===180?{x:raw.width-x,y:raw.height-y}:angle===270?{x:raw.height-y,y:x}:{x,y};
    return {raw,angle,display:{width:quarter?raw.height:raw.width,height:quarter?raw.width:raw.height},point};
  }

  function resolveLayout(entry, pageNumber, config) {
    const defaults = layoutDefaults(config);
    const object = entry.layout || {};
    const override = (entry.pageOverrides && (entry.pageOverrides[String(pageNumber)] || entry.pageOverrides[pageNumber])) || {};
    const get = (key, fallback) => nonInherited(override[key], nonInherited(object[key], fallback));
    const count = Number(get('itemsPerPage', defaults.itemsPerPage));
    const resolvedLayoutMode=get('layoutMode',defaults.layoutMode)==='automatic'?'automatic':'legacy';
    const newPageDefault = resolvedLayoutMode==='automatic'?'continue':defaults.newPagePerObject ? 'always' : 'continue';
    const headerDefaults = config.headerFooter || {};
    const bandDefault={enabled:false,left:'',center:'',right:'',leftAlign:'left',centerAlign:'center',rightAlign:'right',fontSize:7.5,color:'#68696C',marginMm:6,lineEnabled:true,lineColor:'#B10508',lineThickness:.75};
    const headerConfig={...bandDefault,...(headerDefaults.header||{}),...(object.header||{}),...(override.header||{})};
    const footerConfig={...bandDefault,enabled:true,left:'{Dokumentname}',center:'{Projektname}',right:'{Datum} · Seite {Seite} von {SeitenGesamt}',...(headerDefaults.footer||{}),...(object.footer||{}),...(override.footer||{})};
    const objectIdentity=entry.headerFooterOverride||{};
    const individualIdentity=objectIdentity.mode==='individual';
    if(individualIdentity){
      if(object.header?.enabled===undefined&&override.header?.enabled===undefined)headerConfig.enabled=objectIdentity.headerEnabled===true;
      if(object.footer?.enabled===undefined&&override.footer?.enabled===undefined)footerConfig.enabled=objectIdentity.footerEnabled===true;
    }else{
      const identityEnabled=Boolean(get('headerFooter',headerDefaults.enabled!==false));
      const legacyPosition=nonInherited(override.headerFooterPosition,nonInherited(object.headerFooterPosition,null));
      if(!identityEnabled){headerConfig.enabled=false;footerConfig.enabled=false;}
      else if(legacyPosition){headerConfig.enabled=legacyPosition==='header';footerConfig.enabled=legacyPosition!=='header';}
    }
    const defaultDocumentName = entry.title || entry.sourcePath || 'Inhalt';
    const defaultProjectName = config.project?.projectName || config.project?.constructionObject || config.project?.title || '';
    return {
      layoutMode: resolvedLayoutMode,
      paperSize: get('paperSize', defaults.paperSize),
      customWidthMm: clamp(get('customWidthMm', defaults.customWidthMm), 25, 2000, defaults.customWidthMm),
      customHeightMm: clamp(get('customHeightMm', defaults.customHeightMm), 25, 2000, defaults.customHeightMm),
      orientation: get('orientation', defaults.orientation),
      itemsPerPage: [1, 2, 4].includes(count) ? count : defaults.itemsPerPage,
      arrangement: get('arrangement', defaults.arrangement) === 'horizontal' ? 'horizontal' : 'vertical',
      marginMm: clamp(get('marginMm', defaults.marginMm), 0, 100, defaults.marginMm),
      gapMm: clamp(get('gapMm', defaults.gapMm), 0, 100, defaults.gapMm),
      horizontalGapMm: clamp(get('horizontalGapMm', defaults.horizontalGapMm), 0, 100, defaults.horizontalGapMm),
      verticalGapMm: clamp(get('verticalGapMm', defaults.verticalGapMm), 0, 100, defaults.verticalGapMm),
      objectMarginTopMm: clamp(get('objectMarginTopMm', defaults.objectMarginTopMm), 0, 100, defaults.objectMarginTopMm),
      objectMarginBottomMm: clamp(get('objectMarginBottomMm', defaults.objectMarginBottomMm), 0, 100, defaults.objectMarginBottomMm),
      objectMarginLeftMm: clamp(get('objectMarginLeftMm', defaults.objectMarginLeftMm), 0, 100, defaults.objectMarginLeftMm),
      objectMarginRightMm: clamp(get('objectMarginRightMm', defaults.objectMarginRightMm), 0, 100, defaults.objectMarginRightMm),
      newPage: get('newPage', newPageDefault),
      position: get('position', 'auto'),
      fit: get('fit', 'contain'),
      scaleMode: get('scaleMode', 'fit'),
      originalOverflow: get('originalOverflow', 'expand') === 'clip' ? 'clip' : 'expand',
      pageBreakAfter: Boolean(get('pageBreakAfter', false)),
      fullWidth: Boolean(get('fullWidth', false)),
      widthMode: get('widthMode', defaults.widthMode) === 'fixed' ? 'fixed' : 'percent',
      widthPercent: clamp(get('widthPercent', get('fullWidth', false) ? 100 : defaults.widthPercent), 5, 100, defaults.widthPercent),
      widthMm: clamp(get('widthMm', defaults.widthMm), 5, 2000, defaults.widthMm),
      heightMode: ['content','remaining','percent','fixed'].includes(get('heightMode', defaults.heightMode)) ? get('heightMode', defaults.heightMode) : get('heightMode', 'inherit'),
      heightPercent: clamp(get('heightPercent', 100 / Math.max(1, count)), 5, 100, 100 / Math.max(1, count)),
      heightMm: clamp(get('heightMm', defaults.heightMm), 5, 2000, defaults.heightMm),
      horizontalAlign: ['auto','left','center','right'].includes(get('horizontalAlign', 'auto')) ? get('horizontalAlign', 'auto') : 'auto',
      flowPlacement: ['flow','new-row','new-page','remaining'].includes(get('flowPlacement', 'flow')) ? get('flowPlacement', 'flow') : 'flow',
      multiPageMode: get('multiPageMode', 'individual') === 'block' ? 'block' : 'individual',
      cropUnit: get('cropUnit', 'percent'),
      cropLeft: Math.max(0, Number(get('cropLeft', 0)) || 0),
      cropRight: Math.max(0, Number(get('cropRight', 0)) || 0),
      cropTop: Math.max(0, Number(get('cropTop', 0)) || 0),
      cropBottom: Math.max(0, Number(get('cropBottom', 0)) || 0),
      frameEnabled: Boolean(get('frameEnabled', defaults.frameEnabled || false)),
      frameThicknessMm: clamp(get('frameThicknessMm', defaults.frameThicknessMm || .5), .1, 5, .5),
      frameColor: get('frameColor', defaults.frameColor || '#B10508'),
      longContentMode: get('longContentMode', 'off'),
      longSensitivity: get('longSensitivity', 'normal'),
      longBreaks: get('longBreaks', ''),
      longMinScale: clamp(get('longMinScale', .8), .5, 1, .8),
      pageSpecificNewPage: override.newPage === 'always',
      headerFooter: Boolean(headerConfig.enabled||footerConfig.enabled),
      headerFooterPosition: get('headerFooterPosition', headerDefaults.position || 'footer'),
      headerConfig,
      footerConfig,
      headerEnabled:Boolean(headerConfig.enabled),
      footerEnabled:Boolean(footerConfig.enabled),
      documentName: get('documentName', defaultDocumentName),
      projectName: get('projectName', defaultProjectName),
      reportDate: get('reportDate', config.project?.date || ''),
      showHeaderDocumentName: Boolean(get('showDocumentName', headerDefaults.showDocumentName !== false)),
      showHeaderProject: Boolean(get('showProject', headerDefaults.showProject !== false)),
      showHeaderDate: Boolean(get('showDate', headerDefaults.showDate !== false))
    };
  }

  function slotRects(layout, width, height) {
    const margin = Math.min(mmToPt(layout.marginMm), width * .22, height * .22);
    const gap = Math.min(mmToPt(layout.gapMm), width * .15, height * .15);
    const identityBand = layout.headerFooter ? clamp(Math.min(width, height) * .035, 14, 30, 18) : 0;
    const footerBand = layout.footerEnabled ? identityBand + mmToPt(clamp(layout.footerConfig?.marginMm,0,40,6)) : 0;
    const headerBand = layout.headerEnabled ? identityBand + mmToPt(clamp(layout.headerConfig?.marginMm,0,40,6)) : 0;
    const inner = {
      x: margin,
      y: margin + footerBand,
      width: Math.max(10, width - 2 * margin),
      height: Math.max(10, height - 2 * margin - footerBand - headerBand)
    };
    const full = { ...inner, key: 'full' };
    if (layout.itemsPerPage === 4) {
      const w = (inner.width - gap) / 2, h = (inner.height - gap) / 2;
      return [
        { x: inner.x, y: inner.y + h + gap, width: w, height: h, key: 'top-left' },
        { x: inner.x + w + gap, y: inner.y + h + gap, width: w, height: h, key: 'top-right' },
        { x: inner.x, y: inner.y, width: w, height: h, key: 'bottom-left' },
        { x: inner.x + w + gap, y: inner.y, width: w, height: h, key: 'bottom-right' }
      ];
    }
    if (layout.itemsPerPage === 2) {
      if (layout.arrangement === 'horizontal') {
        const w = (inner.width - gap) / 2;
        return [
          { x: inner.x, y: inner.y, width: w, height: inner.height, key: 'left' },
          { x: inner.x + w + gap, y: inner.y, width: w, height: inner.height, key: 'right' }
        ];
      }
      const h = (inner.height - gap) / 2;
      return [
        { x: inner.x, y: inner.y + h + gap, width: inner.width, height: h, key: 'top' },
        { x: inner.x, y: inner.y, width: inner.width, height: h, key: 'bottom' }
      ];
    }
    return [full];
  }

  function explicitRect(position, layout, width, height) {
    const base = { ...layout };
    if (['top', 'bottom'].includes(position)) { base.itemsPerPage = 2; base.arrangement = 'vertical'; }
    else if (['left', 'right'].includes(position)) { base.itemsPerPage = 2; base.arrangement = 'horizontal'; }
    else if (['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(position)) base.itemsPerPage = 4;
    else return { ...slotRects({ ...layout, itemsPerPage: 1 }, width, height)[0], key: 'full' };
    return slotRects(base, width, height).find(rect => rect.key === position);
  }

  function automaticColumnWidth(fullWidth, percent, gap) {
    const value = clamp(percent, 5, 100, 100);
    const columns = Math.max(1, Math.round(100 / value));
    return Math.max(5, (fullWidth - Math.max(0, columns - 1) * gap) * value / 100);
  }

  function createAutomaticFlowState(full, completedHeight = 0) {
    return { full:{...full}, completedHeight:Math.max(0,completedHeight), rowUsedWidth:0, rowHeight:0, rowItems:0, rowIndex:1 };
  }

  function automaticFlowUsedHeight(state) {
    return Math.max(0, state.completedHeight + (state.rowItems ? state.rowHeight : 0));
  }

  function beginAutomaticFlowRow(state, verticalGap) {
    if (state.rowItems) state.completedHeight += state.rowHeight + Math.max(0, verticalGap);
    state.rowUsedWidth=0;state.rowHeight=0;state.rowItems=0;state.rowIndex+=1;
  }

  function placeAutomaticFlowItem(state, spec) {
    const full=state.full,hGap=Math.max(0,Number(spec.horizontalGap)||0),vGap=Math.max(0,Number(spec.verticalGap)||0);
    if(spec.forceNewRow&&state.rowItems)beginAutomaticFlowRow(state,vGap);
    let width=Math.min(full.width,Math.max(5,Number(spec.width)||full.width));
    let gapBefore=state.rowItems?hGap:0;
    if(spec.fillRemainingWidth)width=Math.max(5,full.width-state.rowUsedWidth-gapBefore);
    if(state.rowItems&&state.rowUsedWidth+gapBefore+width>full.width+.5){beginAutomaticFlowRow(state,vGap);gapBefore=0;if(spec.fillRemainingWidth)width=full.width;}
    const remainingHeight=Math.max(0,full.height-state.completedHeight);
    const rawReservedHeight=Math.max(0,Number(spec.reservedHeight)||0);
    if(rawReservedHeight>remainingHeight+.5)return{needsNewPage:true};
    const reservedHeight=Math.min(remainingHeight,rawReservedHeight);
    let height;
    if(spec.fillRemainingHeight)height=remainingHeight;
    else if(Number.isFinite(Number(spec.heightPercent)))height=reservedHeight+Math.max(0,remainingHeight-reservedHeight)*clamp(spec.heightPercent,5,100,100)/100;
    else height=Math.max(5,Number(spec.height)||remainingHeight);
    if(height>remainingHeight+.5)return{needsNewPage:true};
    height=Math.min(height,remainingHeight);
    let x=full.x+state.rowUsedWidth+gapBefore;
    if(!state.rowItems){
      if(spec.horizontalAlign==='center')x=full.x+(full.width-width)/2;
      else if(spec.horizontalAlign==='right')x=full.x+full.width-width;
    }
    const y=full.y+full.height-state.completedHeight-height;
    const outer={x,y,width,height,key:`auto-r${state.rowIndex}-c${state.rowItems+1}`,row:state.rowIndex,column:state.rowItems+1};
    state.rowUsedWidth=Math.max(state.rowUsedWidth,x-full.x+width);state.rowHeight=Math.max(state.rowHeight,height);state.rowItems+=1;
    return{needsNewPage:false,outer};
  }

  function insetAutomaticRect(outer, layout) {
    const left=mmToPt(layout.objectMarginLeftMm),right=mmToPt(layout.objectMarginRightMm),top=mmToPt(layout.objectMarginTopMm),bottom=mmToPt(layout.objectMarginBottomMm);
    return{x:outer.x+left,y:outer.y+bottom,width:Math.max(5,outer.width-left-right),height:Math.max(5,outer.height-top-bottom),key:outer.key,row:outer.row,column:outer.column};
  }

  function objectPrefaceText(entry){return entry?.prefaceEnabled===true?String(entry.prefaceText||'').trim():'';}

  function objectDecorationMetrics(entry,width,height,visibleTitle,titleBold,titleRegular){
    const safeWidth=Math.max(25,width),safeHeight=Math.max(25,height);
    const titleVisible=entry.showTitle!==false&&Boolean(visibleTitle);
    const titleSize=clamp(safeWidth*.045,8.5,15,11);
    const titleLines=titleVisible?wrapText(visibleTitle,titleBold,titleSize,Math.max(25,safeWidth-4)).slice(0,3):[];
    const titleHeight=titleLines.length?Math.max(20,titleLines.length*titleSize*1.22+11):0;
    const preface=objectPrefaceText(entry),prefaceSize=8.8,prefaceLineHeight=11.4;
    const prefaceLines=preface?wrapText(preface,titleRegular,prefaceSize,Math.max(25,safeWidth-10)):[];
    const prefaceHeight=prefaceLines.length?prefaceLines.length*prefaceLineHeight+10:0;
    return{titleSize,titleLines,titleHeight,preface,prefaceSize,prefaceLineHeight,prefaceLines,prefaceHeight,totalHeight:titleHeight+prefaceHeight};
  }

  function activeEntriesForReport(entries){
    const active=[],headingStack=[];
    for(const entry of entries||[]){
      const level=Math.max(1,Number(entry.level)||1);
      while(headingStack.length&&headingStack.at(-1).level>=level)headingStack.pop();
      const ownActive=entry.include!==false&&entry.ignored!==true;
      const ancestorsActive=headingStack.every(item=>item.active);
      const effectiveActive=ownActive&&ancestorsActive;
      if(effectiveActive)active.push(entry);
      if(entry.type==='heading')headingStack.push({level,active:effectiveActive});
    }
    return active;
  }

  function layoutSignature(layout, size) {
    const flowKey=layout.layoutMode==='automatic'?['automatic',layout.marginMm,layout.horizontalGapMm,layout.verticalGapMm]:['legacy',layout.itemsPerPage,layout.arrangement,layout.marginMm,layout.gapMm];
    return [size[0].toFixed(2), size[1].toFixed(2), ...flowKey, layout.scaleMode, layout.originalOverflow, layout.headerFooter, JSON.stringify(layout.headerConfig||{}), JSON.stringify(layout.footerConfig||{}), layout.projectName, layout.reportDate, layout.showHeaderDocumentName, layout.showHeaderProject, layout.showHeaderDate].join('|');
  }

  async function fetchAsset(name) {
    const response = await fetch(`assets/${name}`);
    if (!response.ok) throw new Error(`Programmgrafik fehlt: ${name}`);
    return new Uint8Array(await response.arrayBuffer());
  }

  async function preparePngBytes(bytes, grayscale) {
    if (!grayscale) return bytes;
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0); bitmap.close();
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < image.data.length; i += 4) {
      const gray = Math.round(image.data[i] * .299 + image.data[i+1] * .587 + image.data[i+2] * .114);
      image.data[i] = image.data[i+1] = image.data[i+2] = gray;
    }
    context.putImageData(image, 0, 0);
    return new Uint8Array(await (await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))).arrayBuffer());
  }

  async function createAutomaticCover(config, size, api) {
    const { pdf, regular, bold } = await docWithFonts();
    const page = pdf.addPage(size);
    const [width, height] = size;
    const p = config.project || {};
    const fieldSettings = config.projectFieldSettings || {};
    const fieldEnabled = { title: true, projectName: true, projectNumber: true, constructionObject: true, owner: true, client: true, architect: true, structuralEngineer: true, author: true, reviewer: true, location: true, documentNumber: true, phase: true, date: true, additionalInfo: true, ...(fieldSettings.enabled || {}) };
    const fieldOrder = fieldSettings.order || ['title','projectName','projectNumber','constructionObject','owner','client','architect','structuralEngineer','author','reviewer','location','documentNumber','phase','date','additionalInfo'];
    const coverObjects={logo:true,projectFields:true,divider:true,contacts:true,footerLine:true,footerClaim:true,footerWeb:true,...(config.cover?.objects||{})};
    page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(1, 1, 1) });
    if (config.cover?.projectImagePath && config.cover?.watermark !== false && api?.imagePngBytes) {
      const raw = await api.imagePngBytes(config.cover.projectImagePath);
      const prepared = await preparePngBytes(new Uint8Array(raw), config.cover.imageGrayscale === true);
      const projectImage = await pdf.embedPng(prepared);
      const mode = config.cover.imageScale || 'fill';
      const scale = mode === 'original' ? 1 : mode === 'contain' ? Math.min(width/projectImage.width, height/projectImage.height) : Math.max(width/projectImage.width, height/projectImage.height);
      const iw = projectImage.width * scale, ih = projectImage.height * scale;
      const position = config.cover.imagePosition || 'center';
      let ix = (width-iw)/2, iy = (height-ih)/2;
      if (position.includes('left')) ix = 0; if (position.includes('right')) ix = width-iw;
      if (position === 'top' || position.startsWith('top-')) iy = height-ih;
      if (position === 'bottom' || position.startsWith('bottom-')) iy = 0;
      page.drawImage(projectImage, { x: ix, y: iy, width: iw, height: ih, opacity: clamp(config.cover.imageOpacity, .03, .65, .15) });
    }

    const left = Math.max(36, width * .085);
    let logoWidth=0,logoHeight=0;
    if(coverObjects.logo!==false){
      let logoBytes;
      if(config.cover?.logoPath&&api?.imagePngBytes){
        try{logoBytes=new Uint8Array(await api.imagePngBytes(config.cover.logoPath));}
        catch(error){console.warn('Projektlogo konnte nicht gelesen werden; Standardlogo wird verwendet.',error);}
      }
      if(!logoBytes)logoBytes=await fetchAsset('gbd-logo-red.png');
      const logo = await pdf.embedPng(logoBytes);
      logoWidth = Math.min(width * .18, 110);
      logoHeight = logo.height * logoWidth / logo.width;
      page.drawImage(logo, { x: left, y: height - Math.max(42, height * .08) - logoHeight, width: logoWidth, height: logoHeight });
    }
    const office=window.DocdesignResolveOfficeProfile?.(config)||{};const officeSettings=config.officeProfile||{};const officeFields={name:true,descriptor:true,address:true,phone:true,email:true,web:true,companyRegister:true,vatId:true,activity:true,author:false,...(officeSettings.fields||{})};
    if(officeSettings.coverBlockEnabled!==false){
      const lines=[];
      if(officeFields.name!==false&&office.name)lines.push({text:office.name,bold:true});
      if(officeFields.descriptor!==false&&office.descriptor)lines.push({text:office.descriptor});
      if(officeFields.address!==false&&office.address)for(const line of String(office.address).split(/\r?\n/))if(line.trim())lines.push({text:line.trim()});
      if(officeFields.phone!==false&&office.phone)lines.push({text:office.phone});
      if(officeFields.email!==false&&office.email)lines.push({text:office.email});
      if(officeFields.web!==false&&office.web)lines.push({text:office.web});
      if(officeFields.companyRegister!==false&&office.companyRegister)lines.push({text:office.companyRegister});
      if(officeFields.vatId!==false&&office.vatId)lines.push({text:`UID ${office.vatId.replace(/^UID\s*/i,'')}`});
      if(officeFields.activity!==false&&office.activity&&office.activity!==office.descriptor)lines.push({text:office.activity});
      if(officeFields.author===true&&p.author)lines.push({text:p.author});
      const officeRight=width-left;
      const officeWidth=Math.min(235,width*.42);
      const officeLeft=officeRight-officeWidth;
      const fontSize=clamp(Math.min(width,height)/100,6.5,8.7,7.4),lineHeight=fontSize*1.3;
      let officeY=height-Math.max(42,height*.08)-fontSize;
      // Keep the established top position. On unusually narrow formats, move
      // the block below the logo only when their horizontal protection areas
      // would otherwise collide.
      if(coverObjects.logo!==false&&officeLeft<left+logoWidth+14)officeY-=logoHeight+lineHeight;
      for(const line of lines){
        const lineFont=line.bold?bold:regular;
        for(const wrapped of wrapTextHard(line.text,lineFont,fontSize,officeWidth)){
          const textWidth=lineFont.widthOfTextAtSize(wrapped,fontSize);
          page.drawText(wrapped,{x:Math.max(officeLeft,officeRight-textWidth),y:officeY,size:fontSize,font:lineFont,color:line.bold?CD.red:CD.ink});
          officeY-=lineHeight;
        }
        if(line.bold)officeY-=2;
      }
    }

    let y = height * .58;
    const titleSize = Math.max(20, Math.min(34, Math.min(width, height) * .045));
    if (coverObjects.projectFields!==false && fieldEnabled.title !== false && String(p.title || '').trim()) {
      const titleLines = wrapText(p.title, bold, titleSize, width - 2 * left);
      for (const line of titleLines.slice(0, 4)) {
        page.drawText(line, { x: left, y, size: titleSize, font: bold, color: CD.ink });
        y -= titleSize * 1.18;
      }
    }
    if (coverObjects.projectFields!==false && fieldEnabled.projectName !== false && String(p.projectName || '').trim()) {
      y -= 4;
      const subtitleSize = Math.max(11, titleSize * .48);
      for (const line of wrapText(p.projectName, regular, subtitleSize, width - 2 * left).slice(0, 3)) {
        page.drawText(line, { x: left, y, size: subtitleSize, font: regular, color: CD.muted });
        y -= subtitleSize * 1.35;
      }
    }
    if(coverObjects.divider!==false)page.drawLine({ start: { x: left, y: y - 12 }, end: { x: Math.min(width - left, left + width * .24), y: y - 12 }, thickness: 2.5, color: CD.red });

    const classificationSettings=config.documentClassification||{};
    const classificationEnabled=classificationSettings.enabled!==false;
    const classificationFlags={discipline:true,documentType:true,documentNumber:true,phase:false,revision:false,...(classificationSettings.components||{})};
    const classificationDefinitions={
      discipline:['FB',p.discipline],documentType:['DOC TYP',p.documentType],documentNumber:['DOC #',p.documentNumber],phase:['LP',p.phase],revision:['REV',config.revision?.active]
    };
    const classificationItems=classificationEnabled?Object.entries(classificationDefinitions).filter(([key,[,value]])=>classificationFlags[key]!==false&&String(value||'').trim()).map(([key,[label,value]])=>({key,label,value:String(value).trim()})):[];
    if(classificationItems.length){
      const blockTop=y-30,blockHeight=34,blockWidth=Math.min(width-2*left,Math.max(210,classificationItems.length*78));
      const gap=Math.max(7,Math.min(14,blockWidth*.018)),cellWidth=(blockWidth-gap*(classificationItems.length-1))/classificationItems.length;
      page.drawRectangle({x:left,y:blockTop-blockHeight,width:blockWidth,height:blockHeight,color:rgb(1,1,1),opacity:.92,borderColor:CD.cool,borderWidth:.45});
      classificationItems.forEach((item,index)=>{
        const x=left+index*(cellWidth+gap)+(index?0:0),labelSize=6.2,valueSize=11.2;
        if(index)page.drawLine({start:{x:x-gap/2,y:blockTop-blockHeight+5},end:{x:x-gap/2,y:blockTop-5},thickness:.35,color:CD.cool});
        page.drawText(item.label,{x:x+4,y:blockTop-10,size:labelSize,font:bold,color:CD.red});
        const shown=fitSingleLine(item.value,bold,valueSize,Math.max(20,cellWidth-8));
        if(shown)page.drawText(shown,{x:x+4,y:blockTop-25,size:valueSize,font:bold,color:CD.ink});
      });
      y=blockTop-blockHeight-5;
    }

    const resolvedContacts=window.DocdesignResolveProjectContacts?.(config)||[];
    const contactsById=new Map(resolvedContacts.map(row=>[row.id,row]));
    const fieldDefinitions = {
      projectNumber: ['PROJEKTNUMMER', p.projectNumber],
      constructionObject: ['BAUVORHABEN / OBJEKT', p.constructionObject],
      owner: ['BAUHERR', contactsById.get('owner')?.company],
      client: ['AUFTRAGGEBER', contactsById.get('client')?.company],
      architect: ['ARCHITEKT', contactsById.get('architect')?.company],
      structuralEngineer: ['STATIK / TRAGWERKSPLANUNG', contactsById.get('structuralEngineer')?.company],
      author: ['BEARBEITUNG', p.author],
      reviewer: ['PRÜFINGENIEUR / PRÜFER', contactsById.get('reviewer')?.company],
      location: ['STANDORT / BAUORT', p.location],
      documentNumber: ['BERICHTSDOKUMENTENNUMMER', p.documentNumber],
      phase: ['LEISTUNGSPHASE', p.phase],
      date: ['DATUM', p.date],
      additionalInfo: ['ZUSATZANGABEN', p.additionalInfo]
    };
    const classifiedFieldKeys=new Set(classificationItems.map(item=>item.key).filter(key=>['documentNumber','phase'].includes(key)));
    const fields = coverObjects.projectFields===false?[]:fieldOrder
      .filter(key => !['title','projectName'].includes(key) && !classifiedFieldKeys.has(key) && fieldEnabled[key] !== false && fieldDefinitions[key])
      .map(key => fieldDefinitions[key])
      .filter(([, value]) => String(value || '').trim());
    const labelX = left;
    const valueX = Math.min(width * .34, left + 125);
    if(fields.length){
      y = Math.min(y - 70, height * .34);
      const availableHeight = Math.max(50, y - 58);
      const metaSize = clamp(Math.min(width, height) / 90, 7.2, 10.2, 8.5);
      const valueLineHeight = metaSize * 1.24;
      const preparedFields = fields.map(([label, value]) => {
        const lines = wrapText(String(value || '').replace(/\r\n?/g, '\n'), regular, metaSize, Math.max(80, width - valueX - left));
        return { label, lines: lines.length ? lines : [''] };
      });
      const requiredHeight = preparedFields.reduce((sum, field) => sum + Math.max(metaSize + 5, field.lines.length * valueLineHeight + 5), 0);
      const heightScale = requiredHeight > availableHeight ? Math.max(.62, availableHeight / requiredHeight) : 1;
      const renderedSize = metaSize * heightScale;
      const renderedLineHeight = valueLineHeight * heightScale;
      for (const field of preparedFields) {
        const { label, lines } = field;
        if (y < 52) break;
        page.drawText(label, { x: labelX, y, size: Math.max(5.8, (metaSize - 1.1) * heightScale), font: bold, color: CD.red });
        lines.forEach((line, index) => {
          if (line) page.drawText(line, { x: valueX, y: y - 1 - index * renderedLineHeight, size: renderedSize, font: regular, color: CD.ink });
        });
        y -= Math.max(renderedSize + 5, lines.length * renderedLineHeight + 5);
      }
    }
    const contactRows=resolvedContacts.filter(row=>row.enabled!==false);
    if(coverObjects.contacts!==false&&contactRows.length&&y>68){
      const columns=config.projectContacts?.columns||{};const fieldLabels={contact:'ANSPRECHPARTNER',address:'ADRESSE',email:'E-MAIL',phone:'TELEFON',website:'WEB',note:'NOTIZ'};
      const activeFields=['contact','address','email','phone','website','note'].filter(key=>columns[key]!==false&&contactRows.some(row=>row.fields?.[key]!==false&&String(row[key]||'').trim()));
      const tableColumns=[{key:'company',label:'ROLLE / FIRMA',weight:1.45},...activeFields.map(key=>({key,label:fieldLabels[key],weight:key==='address'?1.45:key==='note'?1.25:1}))];
      const tableWidth=width-2*left,totalWeight=tableColumns.reduce((sum,column)=>sum+column.weight,0),xPositions=[];let x=left;
      for(const column of tableColumns){const columnWidth=tableWidth*column.weight/totalWeight;xPositions.push({x,width:columnWidth,...column});x+=columnWidth;}
      const tableFont=clamp(Math.min(width,height)/118,5.2,7.1,6.1),lineHeight=tableFont*1.22;
      const sectionLabelSize=Math.max(6.2,tableFont);
      // The role/company column is self-explanatory. Keep the cover as clean as
      // the supplied gbd reference: red section title, then a deliberate gap,
      // then the participant rows without a redundant table-header band.
      y-=12;
      page.drawText('PROJEKTBETEILIGTE',{x:left,y,size:sectionLabelSize,font:bold,color:CD.red});
      y-=sectionLabelSize+7;
      for(const row of contactRows){
        const cells=xPositions.map(column=>{
          if(column.key==='company'){
            const role=String(row.role||'').trim();
            const company=row.fields?.company!==false&&columns.company!==false?String(row.company||'').trim():'';
            const roleLines=role?wrapText(role,bold,tableFont,Math.max(20,column.width-8)).slice(0,3):[];
            const companyLines=company?company.split(/\r?\n/).flatMap(part=>wrapText(part,regular,tableFont,Math.max(20,column.width-8))).slice(0,4):[];
            const blocks=[...roleLines.map(text=>({text,font:bold})),...companyLines.map(text=>({text,font:regular}))];
            return {blocks,gap:roleLines.length&&companyLines.length?1.5:0};
          }
          const value=row.fields?.[column.key]!==false?String(row[column.key]||'').trim():'';
          return {blocks:value.split(/\r?\n/).flatMap(part=>wrapText(part,regular,tableFont,Math.max(20,column.width-8))).slice(0,4).map(text=>({text,font:regular})),gap:0};
        });
        const rowHeight=Math.max(20,...cells.map(cell=>cell.blocks.length*lineHeight+cell.gap+8));if(y-rowHeight<48)break;
        for(let index=0;index<xPositions.length;index++){
          const column=xPositions[index],cell=cells[index];
          page.drawRectangle({x:column.x,y:y-rowHeight,width:column.width,height:rowHeight,color:rgb(1,1,1),opacity:.92,borderColor:CD.cool,borderWidth:.35});
          let textY=y-5-tableFont;
          cell.blocks.forEach((block,lineIndex)=>{if(block.text)page.drawText(block.text,{x:column.x+4,y:textY,size:tableFont,font:block.font,color:CD.ink});textY-=lineHeight;if(index===0&&cell.gap&&lineIndex+1<cell.blocks.length&&block.font===bold&&cell.blocks[lineIndex+1].font===regular)textY-=cell.gap;});
        }
        y-=rowHeight;
      }
    }
    if(coverObjects.footerLine!==false)page.drawLine({ start: { x: left, y: 40 }, end: { x: width - left, y: 40 }, thickness: .6, color: CD.cool });
    if(coverObjects.footerClaim!==false)page.drawText('constructive thinking', { x: left, y: 24, size: 8.5, font: bold, color: CD.ink });
    const url = office.web || 'www.gbd.group';
    if(coverObjects.footerWeb!==false)page.drawText(url, { x: width - left - regular.widthOfTextAtSize(url, 8.5), y: 24, size: 8.5, font: regular, color: CD.ink });
    return pdf;
  }

  function richColor(value, fallback = CD.ink) {
    const text=String(value||'').trim().toLowerCase();
    const names={black:'#000000',white:'#ffffff',red:'#ff0000',blue:'#0000ff',green:'#008000',gray:'#808080',grey:'#808080',yellow:'#ffff00',orange:'#ffa500',purple:'#800080',transparent:''};
    const normalized=names[text] ?? text;
    if (/^#[0-9a-f]{3}$/i.test(normalized)) return hexRgb(normalized);
    if (/^#[0-9a-f]{6}$/i.test(normalized)) return hexRgb(normalized);
    const match=normalized.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    return match ? rgb(Math.min(255,+match[1])/255,Math.min(255,+match[2])/255,Math.min(255,+match[3])/255) : fallback;
  }

  function richSize(value, fallback) {
    const match=String(value||'').match(/^([\d.]+)(px|pt|em|rem|%)$/i); if(!match)return fallback;
    const n=Number(match[1]),unit=match[2].toLowerCase();
    if(unit==='pt')return clamp(n,5,40,fallback); if(unit==='px')return clamp(n*.75,5,40,fallback);
    if(unit==='%' )return clamp(fallback*n/100,5,40,fallback); return clamp(fallback*n,5,40,fallback);
  }

  async function createTextPages(entry, boxWidth, boxHeight, config) {
    const pdf=await PDFDocument.create();
    const typography={fontFamily:'Arial',fontSize:10,fontStyle:'normal',color:'#121212',lineHeight:1.36,monospaceFont:'Courier New',...(config?.typography||{}),...(entry.textTypography||{})};
    const family=String(typography.fontFamily||'Arial').toLowerCase();
    const serif=/times|georgia|serif/.test(family),mono=/courier|consolas|mono/.test(family);
    const standard=serif
      ? {regular:StandardFonts.TimesRoman,bold:StandardFonts.TimesRomanBold,italic:StandardFonts.TimesRomanItalic,boldItalic:StandardFonts.TimesRomanBoldItalic}
      : mono
      ? {regular:StandardFonts.Courier,bold:StandardFonts.CourierBold,italic:StandardFonts.CourierOblique,boldItalic:StandardFonts.CourierBoldOblique}
      : {regular:StandardFonts.Helvetica,bold:StandardFonts.HelveticaBold,italic:StandardFonts.HelveticaOblique,boldItalic:StandardFonts.HelveticaBoldOblique};
    const fonts={
      regular:await pdf.embedFont(standard.regular), bold:await pdf.embedFont(standard.bold),
      italic:await pdf.embedFont(standard.italic), boldItalic:await pdf.embedFont(standard.boldItalic),
      code:await pdf.embedFont(StandardFonts.Courier), codeBold:await pdf.embedFont(StandardFonts.CourierBold)
    };
    const model=window.DocdesignRichText?.toBlocks(entry.text||'',entry.textMode||'text',entry.textUseGbdStyle!==false)
      || {blocks:[{type:'paragraph',runs:[{text:entry.text||''}],style:{}}],gbdStyle:true};
    const pad=Math.max(12,Math.min(28,Math.min(boxWidth,boxHeight)*.055));
    const contentWidth=Math.max(40,boxWidth-2*pad),contentBottom=pad,contentTop=boxHeight-pad;
    let page=null,y=0,pageIndex=-1;
    const naturalHeights=[];
    const finishPage=()=>{if(pageIndex>=0)naturalHeights[pageIndex]=clamp(contentTop-y+2*pad,Math.min(boxHeight,2*pad+10),boxHeight,boxHeight);};
    const addPage=()=>{finishPage();page=pdf.addPage([boxWidth,boxHeight]);pageIndex+=1;page.drawRectangle({x:0,y:0,width:boxWidth,height:boxHeight,color:rgb(1,1,1)});y=contentTop;return page;};
    const ensure=height=>{if(!page||y-height<contentBottom)addPage();};
    const fontFor=run=>{const defaultBold=typography.fontStyle==='bold',defaultItalic=typography.fontStyle==='italic';const bold=run.bold||defaultBold,italic=run.italic||defaultItalic;return run.code?(bold?fonts.codeBold:fonts.code):(bold&&italic?fonts.boldItalic:bold?fonts.bold:italic?fonts.italic:fonts.regular);};
    const lineRuns=(runs,baseSize,maxWidth)=>{
      const lines=[];let line=[],width=0;
      const push=()=>{lines.push({runs:line,width});line=[];width=0;};
      for(const run of runs?.length?runs:[{text:''}]){
        const size=richSize(run.fontSize,baseSize),font=fontFor(run),parts=String(run.text||'').split(/(\s+|\n)/);
        for(const part of parts){
          if(!part)continue;if(part.includes('\n')){for(let j=0;j<part.split('\n').length-1;j++)push();continue;}
          const tokenWidth=font.widthOfTextAtSize(pdfText(part),size);
          if(line.length&&width+tokenWidth>maxWidth&&!/^\s+$/.test(part))push();
          if(!line.length&&/^\s+$/.test(part))continue;
           line.push({text:pdfText(part),font,size,color:run.link?rgb(.08,.28,.65):richColor(run.color,richColor(typography.color,CD.ink)),underline:run.underline||Boolean(run.link),link:run.link});width+=tokenWidth;
        }
      }
      if(line.length||!lines.length)push();return lines;
    };
    const drawLine=(line,x,lineY,align='left')=>{
      let start=x;if(align==='center')start=x+(contentWidth-line.width)/2;else if(align==='right')start=x+contentWidth-line.width;
      for(const run of line.runs){page.drawText(run.text,{x:start,y:lineY,size:run.size,font:run.font,color:run.color});const w=run.font.widthOfTextAtSize(run.text,run.size);if(run.underline)page.drawLine({start:{x:start,y:lineY-1},end:{x:start+w,y:lineY-1},thickness:.45,color:run.color});start+=w;}
    };
    const styleBox=(style,x,top,width,height)=>{
      const bg=style?.['background-color']||style?.background;const border=style?.border||style?.['border-width'];
      if(bg)page.drawRectangle({x,y:top-height,width,height,color:richColor(bg,rgb(1,1,1)),opacity:.94});
      if(border)page.drawRectangle({x,y:top-height,width,height,borderColor:richColor(style['border-color']||'#777777',CD.cool),borderWidth:clamp(parseFloat(border)||.7,.3,5,.7),color:rgb(1,1,1),opacity:0,borderOpacity:1});
    };
    const drawTextBlock=(block,baseSize,options={})=>{
      const cssLength=(value,fallback=0)=>{const m=String(value||'').match(/-?[\d.]+/);return m?clamp(Number(m[0])*(String(value).includes('px')?.75:1),-20,80,fallback):fallback;};
      const indent=(options.indent||0)+cssLength(block.style?.['padding-left']),marker=options.marker||'',available=contentWidth-indent-cssLength(block.style?.['padding-right']);
      const lines=lineRuns(block.runs,baseSize,Math.max(25,available-(marker?18:0)));const factor=clamp(typography.lineHeight,1,2.5,1.36);const lineHeight=Math.max(baseSize*factor,...lines.map(line=>Math.max(baseSize,...line.runs.map(r=>r.size))*factor));
      const before=options.before??cssLength(block.style?.['margin-top'],baseSize*.35)+cssLength(block.style?.['padding-top']),after=options.after??cssLength(block.style?.['margin-bottom'],baseSize*.55)+cssLength(block.style?.['padding-bottom']),total=before+after+lines.length*lineHeight;
      ensure(total);styleBox(block.style,pad,y,contentWidth,total-before/2);y-=before;
      if(marker)page.drawText(marker,{x:pad+indent,y:y-baseSize,size:baseSize,font:fonts.bold,color:model.gbdStyle?CD.red:CD.ink});
      const x=pad+indent+(marker?18:0),align=block.style?.['text-align']||'left';
      for(const line of lines){y-=lineHeight;drawLine(line,x,y,align);}
      y-=after;
    };
    addPage();
    for(const block of model.blocks){
      if(block.type==='heading'){
        const sizes=[0,18,15,13,11.5,10.5,10],size=richSize(block.style?.['font-size'],sizes[block.level]||10);const color=block.style?.color?richColor(block.style.color):model.gbdStyle?CD.red:CD.ink;
        const runs=(block.runs||[]).map(run=>({...run,bold:true,color:run.color||block.style?.color||(model.gbdStyle?'#B10508':'#161616')}));
        drawTextBlock({...block,runs,style:block.style},size,{before:size*.75,after:size*.45});
        if(model.gbdStyle&&block.level<=2){ensure(4);page.drawLine({start:{x:pad,y:y+2},end:{x:pad+Math.min(contentWidth,block.level===1?90:58),y:y+2},thickness:block.level===1?1.6:1,color});y-=4;}
      } else if(block.type==='hr'){
        ensure(18);y-=8;page.drawLine({start:{x:pad,y},end:{x:pad+contentWidth,y},thickness:.7,color:richColor(block.style?.['border-color'],CD.cool)});y-=10;
      } else if(block.type==='list') drawTextBlock(block,clamp(typography.fontSize,5,40,10),{indent:6,marker:block.marker,before:1,after:3});
      else if(block.type==='quote'){
        const startY=y;drawTextBlock(block,10,{indent:12,before:6,after:7});page.drawLine({start:{x:pad+3,y:startY-3},end:{x:pad+3,y:y+3},thickness:2,color:CD.red});
      } else if(block.type==='code'){
        const lines=String(block.runs?.[0]?.text||'').split('\n');const size=8.2,lineHeight=10.5;let index=0;
        while(index<lines.length){const capacity=Math.max(1,Math.floor((y-contentBottom-14)/lineHeight));if(capacity<1){addPage();continue;}const chunk=lines.slice(index,index+capacity);const height=chunk.length*lineHeight+12;styleBox({'background-color':'#f2f2f2','border':'0.6','border-color':'#cccccc'},pad,y,contentWidth,height);y-=7;for(const text of chunk){page.drawText(pdfText(text),{x:pad+6,y:y-size,size,font:fonts.code,color:CD.ink});y-=lineHeight;}y-=5;index+=chunk.length;}
      } else if(block.type==='table'){
        const rows=block.rows||[];const cols=Math.max(1,...rows.map(row=>row.cells.length));const cellWidth=contentWidth/cols;
        for(const row of rows){const cellLines=row.cells.map(cell=>lineRuns(cell.runs?.length?cell.runs:[{text:cell.text}],8.4,cellWidth-10));const rowHeight=Math.max(20,...cellLines.map(lines=>lines.length*10.8+8));ensure(rowHeight+2);let x=pad;
          row.cells.forEach((cell,ci)=>{const bg=cell.style?.['background-color']||(row.header?'#EDEAE4':'#FFFFFF');page.drawRectangle({x,y:y-rowHeight,width:cellWidth,height:rowHeight,color:richColor(bg,rgb(1,1,1)),borderColor:richColor(cell.style?.['border-color']||'#999999',CD.cool),borderWidth:.55});let cy=y-12;for(const line of cellLines[ci]){drawLine(line,x+5,cy,cell.style?.['text-align']||'left');cy-=10.8;}x+=cellWidth;});y-=rowHeight;
        }y-=7;
      } else if(block.type==='image') {
        try {
          let bytes,mime='';
          if(/^data:image\/(png|jpeg|jpg);base64,/i.test(block.src)){const match=block.src.match(/^data:(image\/(?:png|jpeg|jpg));base64,(.+)$/i);mime=match[1].toLowerCase();const binary=atob(match[2]);bytes=Uint8Array.from(binary,ch=>ch.charCodeAt(0));}
          else if(/^(assets\/|\.\/assets\/)/i.test(block.src)){const response=await fetch(block.src);if(!response.ok)throw new Error('Bild fehlt');bytes=new Uint8Array(await response.arrayBuffer());mime=/\.jpe?g$/i.test(block.src)?'image/jpeg':'image/png';}
          if(!bytes)throw new Error('Bildquelle nicht verfügbar');
          const image=mime.includes('jpeg')||mime.includes('jpg')?await pdf.embedJpg(bytes):await pdf.embedPng(bytes);
          const scale=Math.min(1,contentWidth/image.width,(contentTop-contentBottom)/image.height);const width=image.width*scale,height=image.height*scale;ensure(height+12);y-=6;page.drawImage(image,{x:pad+(contentWidth-width)/2,y:y-height,width,height});y-=height+6;
        } catch (_) { drawTextBlock({runs:[{text:`[Bild: ${block.alt||'lokale Bildquelle'}]`,italic:true}],style:block.style},9,{before:5,after:7}); }
      } else drawTextBlock(block,richSize(block.style?.['font-size'],clamp(typography.fontSize,5,40,10)));
    }
    if(!pdf.getPageCount())addPage();
    finishPage();
    pdf.__docdesignNaturalHeights=naturalHeights;
    return pdf;
  }

  async function createLatexPages(entry, api) {
    if(!api?.renderLatex)throw new Error('Der native LaTeX-Adapter ist nicht verfügbar.');
    const result=await api.renderLatex({code:entry.text||'',options:{profile:'Docdesign-LaTeX-1.0',paper:'A4'}});
    if(!result?.bytes?.length)throw new Error('Der LaTeX-Compiler hat keine PDF-Ausgabe geliefert.');
    const document=await PDFDocument.load(result.bytes);
    document.__docdesignLatex={profileVersion:result.profileVersion,engine:result.engine,engineVersion:result.engineVersion,cacheHit:result.cacheHit===true};
    return document;
  }

  async function createNaturalImageDocument(pngBytes) {
    const { pdf } = await docWithFonts();
    const embedded = await pdf.embedPng(pngBytes);
    const scale = Math.min(1, 2000 / Math.max(embedded.width, embedded.height));
    const width = Math.max(1, embedded.width * scale);
    const height = Math.max(1, embedded.height * scale);
    const page = pdf.addPage([width, height]);
    page.drawImage(embedded, { x: 0, y: 0, width, height });
    pdf.__docdesignImageBytes = new Uint8Array(pngBytes);
    return pdf;
  }

  function assignNumbers(entries, maxDepth) { return window.DocdesignAssignOutlineNumbers(entries,maxDepth).items; }

  async function createToc(outline, numbers, size) {
    const { pdf, regular, bold } = await docWithFonts();
    const [width, height] = size;
    const margin = Math.max(32, Math.min(58, width * .09));
    const links = [];
    let page, y, pageIndex;
    const addPage = () => {
      page = pdf.addPage(size); pageIndex = pdf.getPageCount() - 1; y = height - margin;
      page.drawText('INHALTSVERZEICHNIS', { x: margin, y, size: 8.5, font: bold, color: CD.red });
      y -= 36;
      page.drawLine({ start: { x: margin, y: y + 16 }, end: { x: width - margin, y: y + 16 }, thickness: .7, color: CD.cool });
    };
    addPage();
    for (const item of outline.filter(i => i.visibleInToc)) {
      const indent = Math.min(item.level - 1, 5) * 17, font = item.level === 1 ? bold : regular, fontSize = item.level === 1 ? 10.5 : 9.4;
      const number = String(numbers.get(item.entryId) || ''), lines = wrapText(item.title, font, fontSize, Math.max(60, width - 2 * margin - indent - 48));
      const rowHeight = Math.max(16, lines.length * 12 + (item.level === 1 ? 4 : 0));
      if (y - rowHeight < margin) addPage();
      const rowTop = y + fontSize + 4;
      lines.forEach((line, index) => page.drawText(line, { x: margin + indent, y: y - index * 12, size: fontSize, font, color: CD.ink }));
      if (number) page.drawText(number, { x: width - margin - regular.widthOfTextAtSize(number, 9.4), y, size: 9.4, font: regular, color: CD.muted });
      links.push({ entryId: item.entryId, pageIndex, x: margin + indent, y: y - rowHeight + 3, width: width - 2 * margin - indent, height: rowTop - (y - rowHeight + 3) });
      y -= rowHeight;
    }
    pdf.__docdesignTocLinks = links;
    return pdf;
  }

  async function createRevisionTable(config, size) {
    if(config.output?.revisionOverview===false)return null;
    const selected=config.revision?.viewingRevision||config.revision?.active||'0';
    const manager=window.DocdesignRevisionManager;
    const records=manager?.revisionsForSelection?manager.revisionsForSelection(config.revision?.revisions||[],selected):(config.revision?.revisions||[]);
    if (!records.length) return null;
    const { pdf, regular, bold } = await docWithFonts();
    const [width,height]=size,margin=Math.max(32,Math.min(58,width*.09));let page,y;
    const addPage=()=>{page=pdf.addPage(size);y=height-margin;page.drawText('REVISIONSÜBERSICHT',{x:margin,y,size:9,font:bold,color:CD.red});y-=26;page.drawText(`Stand: Revision ${selected}`,{x:margin,y,size:7.5,font:regular,color:CD.muted});y-=24;page.drawLine({start:{x:margin,y:y+10},end:{x:width-margin,y:y+10},thickness:.7,color:CD.cool});};
    const ensure=needed=>{if(!page||y-needed<margin)addPage();};addPage();
    for(const record of records){
      const changes=record.changes||[],affectedDocs=[...new Set(changes.map(item=>item.title).filter(Boolean))],affectedPages=[...new Set(changes.flatMap(item=>item.affectedPages||[]).filter(Boolean))];
      const affected=[affectedDocs.length?`Dokumente: ${affectedDocs.join(', ')}`:'',affectedPages.length?`Seiten: ${affectedPages.join(', ')}`:''].filter(Boolean).join(' · ')||'Erstausgabe / gesamter Dokumentstand';
      const summaryLines=wrapText(record.description||(record.id==='0'?'Erstausgabe':''),regular,8.2,width-2*margin-115),affectedLines=wrapText(affected,regular,7.4,width-2*margin-115);
      const headHeight=32+(summaryLines.length+affectedLines.length)*10;ensure(headHeight+24);
      page.drawText(`REVISION ${String(record.id||'')}`,{x:margin,y,size:9,font:bold,color:CD.ink});
      page.drawText(String(record.date||''),{x:width-margin-regular.widthOfTextAtSize(String(record.date||''),8),y,size:8,font:regular,color:CD.muted});y-=15;
      summaryLines.forEach(line=>{page.drawText(line,{x:margin+12,y,size:8.2,font:regular,color:CD.ink});y-=10;});
      affectedLines.forEach(line=>{page.drawText(line,{x:margin+12,y,size:7.4,font:regular,color:CD.muted});y-=9;});y-=6;
      if(changes.length){page.drawText('EINZELÄNDERUNGEN',{x:margin+12,y,size:6.8,font:bold,color:CD.red});y-=12;}
      for(const change of changes){
        const status=change.status==='new'?'NEU':change.status==='removed'?'ENTFALLEN':'GEÄNDERT';
        const detail=change.notRequired?'Beschreibung bewusst als nicht erforderlich markiert':String(change.description||'');
        const titleLines=wrapText(`${status} · ${change.title||change.documentId||''}`,bold,7.6,width-2*margin-24),detailLines=wrapText(detail,regular,7.4,width-2*margin-34),needed=(titleLines.length+detailLines.length)*9+11;ensure(needed);
        titleLines.forEach(line=>{page.drawText(line,{x:margin+18,y,size:7.6,font:bold,color:CD.ink});y-=9;});
        detailLines.forEach(line=>{page.drawText(line,{x:margin+28,y,size:7.4,font:regular,color:CD.muted});y-=9;});y-=5;
      }
      page.drawLine({start:{x:margin,y:y+5},end:{x:width-margin,y:y+5},thickness:.35,color:CD.cool});y-=13;
    }
    return pdf;
  }

  function addInternalLinkAnnotation(pdf, sourcePageIndex, rectangle, targetPageIndex) {
    if (sourcePageIndex < 0 || targetPageIndex < 0 || sourcePageIndex >= pdf.getPageCount() || targetPageIndex >= pdf.getPageCount()) return;
    const context = pdf.context;
    const sourcePage = pdf.getPage(sourcePageIndex);
    const targetPage = pdf.getPage(targetPageIndex);
    const annotation = context.obj({
      Type: PDFName.of('Annot'),
      Subtype: PDFName.of('Link'),
      Rect: context.obj([rectangle.x, rectangle.y, rectangle.x + rectangle.width, rectangle.y + rectangle.height]),
      Border: context.obj([0, 0, 0]),
      H: PDFName.of('I'),
      Dest: context.obj([targetPage.ref, PDFName.of('Fit')])
    });
    const annotationRef = context.register(annotation);
    const annotsName = PDFName.of('Annots');
    const existing = sourcePage.node.get(annotsName);
    let annots;
    if (existing) annots = context.lookup(existing);
    else { annots = context.obj([]); sourcePage.node.set(annotsName, annots); }
    annots.push(annotationRef);
  }

  function addExternalLinkAnnotation(pdf, sourcePageIndex, rectangle, uri) {
    if (sourcePageIndex < 0 || sourcePageIndex >= pdf.getPageCount() || !safeExternalUri(uri)) return;
    const context = pdf.context;
    const sourcePage = pdf.getPage(sourcePageIndex);
    const action = context.obj({ S: PDFName.of('URI'), URI: PDFString.of(uri) });
    const annotation = context.obj({
      Type: PDFName.of('Annot'), Subtype: PDFName.of('Link'),
      Rect: context.obj([rectangle.x, rectangle.y, rectangle.x + rectangle.width, rectangle.y + rectangle.height]),
      Border: context.obj([0, 0, 0]), H: PDFName.of('I'), A: action
    });
    const annotationRef = context.register(annotation);
    const annotsName = PDFName.of('Annots');
    const existing = sourcePage.node.get(annotsName);
    const annots = existing ? context.lookup(existing) : context.obj([]);
    if (!existing) sourcePage.node.set(annotsName, annots);
    annots.push(annotationRef);
  }

  function safeExternalUri(value) {
    const uri=String(value||'').trim();
    if(!uri||uri.length>2048||/[\u0000-\u001f\u007f]/.test(uri))return '';
    return /^(https?:\/\/|mailto:)/i.test(uri)?uri:'';
  }

  function addBookmarks(pdf, outline, targets) {
    const visible = outline.filter(i => targets.has(i.entryId)); if (!visible.length) return;
    const context = pdf.context, root = context.obj({ Type: PDFName.of('Outlines') }), rootRef = context.register(root);
    const virtualRoot = { level: 0, dict: root, ref: rootRef, children: [] }, stack = [virtualRoot];
    for (const item of visible) {
      while (stack.length > 1 && stack.at(-1).level >= item.level) stack.pop();
      const parent = stack.at(-1), page = pdf.getPage(targets.get(item.entryId));
      const dict = context.obj({ Title: PDFHexString.fromText(item.title), Parent: parent.ref, Dest: context.obj([page.ref, PDFName.of('Fit')]) });
      const node = { level: item.level, dict, ref: context.register(dict), children: [] }; parent.children.push(node); stack.push(node);
    }
    function link(parent) {
      if (!parent.children.length) return 0;
      parent.dict.set(PDFName.of('First'), parent.children[0].ref); parent.dict.set(PDFName.of('Last'), parent.children.at(-1).ref);
      let count = 0; parent.children.forEach((child, i) => { if (i) child.dict.set(PDFName.of('Prev'), parent.children[i - 1].ref); if (i < parent.children.length - 1) child.dict.set(PDFName.of('Next'), parent.children[i + 1].ref); count += 1 + link(child); });
      parent.dict.set(PDFName.of('Count'), context.obj(count)); return count;
    }
    link(virtualRoot); pdf.catalog.set(PDFName.of('Outlines'), rootRef); pdf.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  }

  function extractSourceBookmarks(document) {
    const context = document.context;
    const lookup = value => value instanceof PDFRef ? context.lookup(value) : value;
    const asDict = value => { const resolved=lookup(value); return resolved instanceof PDFDict ? resolved : null; };
    const asArray = value => { const resolved=lookup(value); return resolved instanceof PDFArray ? resolved : null; };
    const text = value => {
      const resolved=lookup(value);
      if (resolved instanceof PDFString || resolved instanceof PDFHexString) { try { return resolved.decodeText().trim(); } catch { return ''; } }
      return '';
    };
    const pageByRef = new Map(document.getPages().map((page,index)=>[page.ref.toString(),index]));
    const destinationValue = value => { const resolved=lookup(value); return resolved instanceof PDFDict ? resolved.get(PDFName.of('D')) : resolved; };
    const namedDestination = nameObject => {
      const resolved=lookup(nameObject); let name='';
       if(resolved instanceof PDFName)name=resolved.toString().replace(/^\//,'').replace(/#([0-9a-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
      else if(resolved instanceof PDFString||resolved instanceof PDFHexString){try{name=resolved.decodeText();}catch{return null;}}
      if(!name)return null;
      const legacy=asDict(document.catalog.get(PDFName.of('Dests'))); if(legacy){const found=legacy.get(PDFName.of(name));if(found)return destinationValue(found);}
      const namesRoot=asDict(document.catalog.get(PDFName.of('Names'))); const destRoot=asDict(namesRoot?.get(PDFName.of('Dests'))); const seen=new Set();
      const search=nodeValue=>{
        const node=asDict(nodeValue);if(!node)return null;const marker=nodeValue instanceof PDFRef?nodeValue.toString():node;if(seen.has(marker))return null;seen.add(marker);
        const names=asArray(node.get(PDFName.of('Names')));if(names){for(let i=0;i+1<names.size();i+=2){const key=text(names.get(i));if(key===name)return destinationValue(names.get(i+1));}}
        const kids=asArray(node.get(PDFName.of('Kids')));if(kids){for(let i=0;i<kids.size();i++){const found=search(kids.get(i));if(found)return found;}}
        return null;
      };
      return search(destRoot);
    };
    const pageIndexForDestination = destination => {
      let resolved=lookup(destination); if(resolved instanceof PDFName||resolved instanceof PDFString||resolved instanceof PDFHexString)resolved=namedDestination(resolved);
      const array=asArray(resolved); if(!array||array.size()<1)return null;
      const first=array.get(0);
      if(first instanceof PDFRef){const index=pageByRef.get(first.toString());return Number.isInteger(index)?index:null;}
      const direct=lookup(first);const index=document.getPages().findIndex(page=>page.node===direct);return index>=0?index:null;
    };
    const destinationForItem = item => {
      const direct=item.get(PDFName.of('Dest')); if(direct)return direct;
      const action=asDict(item.get(PDFName.of('A'))); if(!action)return null;
      const actionType=lookup(action.get(PDFName.of('S')));
      if(!(actionType instanceof PDFName)||actionType.toString()!=='/GoTo')return null;
      return action.get(PDFName.of('D'));
    };
    const root=asDict(document.catalog.get(PDFName.of('Outlines'))); if(!root)return [];
    const results=[],visited=new Set(); let sequence=0;
    const walkSiblings=(first,level,parentPath='')=>{
      let cursor=first;
      while(cursor&&results.length<10000){
        const ordinal=++sequence;
        const key=cursor instanceof PDFRef?cursor.toString():`direct-${ordinal}`; if(visited.has(key))break; visited.add(key);
        const item=asDict(cursor); if(!item)break;
        const title=text(item.get(PDFName.of('Title'))); const pageIndex=pageIndexForDestination(destinationForItem(item));
        const safePath=parentPath?`${parentPath}.${ordinal}`:String(ordinal);
        if(title&&pageIndex!==null)results.push({id:safePath,title,level,pageIndex});
        const child=item.get(PDFName.of('First')); if(child)walkSiblings(child,level+1,safePath);
        cursor=item.get(PDFName.of('Next'));
      }
    };
    walkSiblings(root.get(PDFName.of('First')),1);
    return results;
  }

  function extractSourceLinks(document) {
    const context=document.context;
    const lookup=value=>value instanceof PDFRef?context.lookup(value):value;
    const asDict=value=>{const resolved=lookup(value);return resolved instanceof PDFDict?resolved:null;};
    const asArray=value=>{const resolved=lookup(value);return resolved instanceof PDFArray?resolved:null;};
    const text=value=>{const resolved=lookup(value);if(resolved instanceof PDFString||resolved instanceof PDFHexString){try{return resolved.decodeText().trim();}catch{return '';}}return '';};
    const number=value=>{const resolved=lookup(value);try{return resolved instanceof PDFNumber?resolved.asNumber():Number(resolved?.asNumber?.());}catch{return NaN;}};
    const pages=document.getPages();const pageByRef=new Map(pages.map((page,index)=>[page.ref.toString(),index]));
    const destinationValue=value=>{const resolved=lookup(value);return resolved instanceof PDFDict?resolved.get(PDFName.of('D')):resolved;};
    const namedDestination=nameObject=>{
      const resolved=lookup(nameObject);let name='';
      if(resolved instanceof PDFName)name=resolved.toString().replace(/^\//,'').replace(/#([0-9a-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
      else if(resolved instanceof PDFString||resolved instanceof PDFHexString){try{name=resolved.decodeText();}catch{return null;}}
      if(!name)return null;
      const legacy=asDict(document.catalog.get(PDFName.of('Dests')));if(legacy){const found=legacy.get(PDFName.of(name));if(found)return destinationValue(found);}
      const namesRoot=asDict(document.catalog.get(PDFName.of('Names'))),destRoot=asDict(namesRoot?.get(PDFName.of('Dests'))),seen=new Set();
      const search=nodeValue=>{const node=asDict(nodeValue);if(!node)return null;const marker=nodeValue instanceof PDFRef?nodeValue.toString():node;if(seen.has(marker))return null;seen.add(marker);const names=asArray(node.get(PDFName.of('Names')));if(names){for(let i=0;i+1<names.size();i+=2){if(text(names.get(i))===name)return destinationValue(names.get(i+1));}}const kids=asArray(node.get(PDFName.of('Kids')));if(kids){for(let i=0;i<kids.size();i++){const found=search(kids.get(i));if(found)return found;}}return null;};
      return search(destRoot);
    };
    const destinationInfo=destination=>{
      let resolved=lookup(destination);if(resolved instanceof PDFName||resolved instanceof PDFString||resolved instanceof PDFHexString)resolved=namedDestination(resolved);
      const array=asArray(resolved);if(!array||array.size()<1)return null;
      const first=array.get(0);let pageIndex=null;
      if(first instanceof PDFRef)pageIndex=pageByRef.get(first.toString());
      else {const direct=lookup(first);const index=pages.findIndex(page=>page.node===direct);if(index>=0)pageIndex=index;}
      if(!Number.isInteger(pageIndex))return null;
      const mode=lookup(array.get(1));const modeName=mode instanceof PDFName?mode.toString():'';let targetY=null;
      const yIndex=modeName==='/XYZ'?3:(modeName==='/FitH'||modeName==='/FitBH'?2:(modeName==='/FitR'?5:-1));
      if(yIndex>=0&&array.size()>yIndex){const parsed=number(array.get(yIndex));if(Number.isFinite(parsed))targetY=parsed;}
      return {pageIndex,targetY};
    };
    const results=[];let sequence=0;
    pages.forEach((page,sourcePageIndex)=>{
      const annots=asArray(page.node.get(PDFName.of('Annots')));if(!annots)return;
      for(let i=0;i<annots.size()&&results.length<20000;i++){
        const annot=asDict(annots.get(i));if(!annot)continue;
        const subtype=lookup(annot.get(PDFName.of('Subtype')));if(!(subtype instanceof PDFName)||subtype.toString()!=='/Link')continue;
        const rectArray=asArray(annot.get(PDFName.of('Rect')));if(!rectArray||rectArray.size()<4)continue;
        const values=[0,1,2,3].map(index=>number(rectArray.get(index)));if(values.some(value=>!Number.isFinite(value)))continue;
        const rect={x1:Math.min(values[0],values[2]),y1:Math.min(values[1],values[3]),x2:Math.max(values[0],values[2]),y2:Math.max(values[1],values[3])};
        if(rect.x2-rect.x1<.1||rect.y2-rect.y1<.1)continue;
        const direct=annot.get(PDFName.of('Dest'));const action=asDict(annot.get(PDFName.of('A')));const actionType=lookup(action?.get(PDFName.of('S')));
        const internal=direct?destinationInfo(direct):(actionType instanceof PDFName&&actionType.toString()==='/GoTo'?destinationInfo(action.get(PDFName.of('D'))):null);
        if(internal){results.push({id:`link-${++sequence}`,sourcePageIndex,kind:'internal',targetPageIndex:internal.pageIndex,targetY:internal.targetY,rect});continue;}
        if(actionType instanceof PDFName&&actionType.toString()==='/URI'){
          const uri=safeExternalUri(text(action.get(PDFName.of('URI'))));if(uri)results.push({id:`link-${++sequence}`,sourcePageIndex,kind:'external',uri,rect});
        }
      }
    });
    return results;
  }

  const SOURCE_ANNOTATION_SUBTYPES = new Set(['Text','FreeText','Highlight','Underline','StrikeOut','Squiggly','Square','Circle','Line','Ink','Stamp','Popup']);

  function sourceAnnotationMode(entry) {
    if (entry?.importSourceAnnotations === false) return 'none';
    const mode=String(entry?.sourceAnnotationMode||'preserve').toLowerCase();
    return ['preserve','preview','none'].includes(mode)?mode:'preserve';
  }

  function extractSourceAnnotations(document) {
    const context=document.context;
    const lookup=value=>value instanceof PDFRef?context.lookup(value):value;
    const asDict=value=>{const resolved=lookup(value);return resolved instanceof PDFDict?resolved:null;};
    const asArray=value=>{const resolved=lookup(value);return resolved instanceof PDFArray?resolved:null;};
    const number=value=>{const resolved=lookup(value);try{return resolved instanceof PDFNumber?resolved.asNumber():Number(resolved?.asNumber?.());}catch{return NaN;}};
    const text=value=>{const resolved=lookup(value);if(resolved instanceof PDFString||resolved instanceof PDFHexString){try{return resolved.decodeText();}catch{return '';}}return '';};
    const results=[];
    document.getPages().forEach((page,pageIndex)=>{
      const annots=asArray(page.node.get(PDFName.of('Annots')));if(!annots)return;
      for(let index=0;index<annots.size()&&results.length<50000;index++){
        const raw=annots.get(index),dict=asDict(raw);if(!dict)continue;
        const subtypeValue=lookup(dict.get(PDFName.of('Subtype'))),subtype=subtypeValue instanceof PDFName?subtypeValue.toString().replace(/^\//,''):'';
        if(!SOURCE_ANNOTATION_SUBTYPES.has(subtype))continue; // Link annotations stay exclusively in the established link pipeline.
        const rectArray=asArray(dict.get(PDFName.of('Rect')));let rect=null;
        if(rectArray&&rectArray.size()>=4){const values=[0,1,2,3].map(i=>number(rectArray.get(i)));if(values.every(Number.isFinite))rect={x1:Math.min(values[0],values[2]),y1:Math.min(values[1],values[3]),x2:Math.max(values[0],values[2]),y2:Math.max(values[1],values[3])};}
        const key=raw instanceof PDFRef?raw.toString():`direct-${pageIndex}-${index}`;
        results.push({key,raw,dict,pageIndex,index,subtype,rect,contents:text(dict.get(PDFName.of('Contents'))),hasAppearance:Boolean(dict.get(PDFName.of('AP'))),flags:number(dict.get(PDFName.of('F')))||0});
      }
    });
    const byRef=new Map(results.filter(item=>item.raw instanceof PDFRef).map(item=>[item.raw.toString(),item]));
    const relationKey=value=>{
      if(value instanceof PDFRef)return byRef.get(value.toString())?.key||null;
      const resolved=lookup(value);return results.find(item=>item.dict===resolved)?.key||null;
    };
    for(const item of results){item.parentKey=relationKey(item.dict.get(PDFName.of('Parent')));item.popupKey=relationKey(item.dict.get(PDFName.of('Popup')));item.replyToKey=relationKey(item.dict.get(PDFName.of('IRT')));}
    return results;
  }

  function appendPageAnnotation(page, context, ref) {
    const name=PDFName.of('Annots'),existing=page.node.get(name),annots=existing?context.lookup(existing):context.obj([]);
    if(!existing)page.node.set(name,annots);annots.push(ref);
  }

  function drawMissingAppearanceFallback(page,item,rect,font) {
    if(item.subtype==='Popup'||!rect||rect.width<.5||rect.height<.5)return;
    // Most conforming readers synthesize a standard appearance for these
    // annotation dictionaries. Add only a discreet red corner marker so a
    // missing /AP never makes the source comment silently invisible, while
    // avoiding a second competing rendering of lines, ink or text markup.
    const red=CD.red,arm=Math.min(6,Math.max(2,Math.min(rect.width,rect.height)/4)),top=rect.y+rect.height;
    page.drawLine({start:{x:rect.x,y:top},end:{x:rect.x+arm,y:top},thickness:1,color:red});
    page.drawLine({start:{x:rect.x,y:top},end:{x:rect.x,y:top-arm},thickness:1,color:red});
  }

  function copySourceAnnotationsToPage({source,sourcePageIndex,output,outputPage,drawRect,sourceSize,rawSourceSize,sourceRotation=0,yStart,yEnd,entry,finalOutput,font}) {
    const mode=sourceAnnotationMode(entry);if(mode==='none'||(finalOutput&&mode!=='preserve'))return {copied:0,missingAppearance:0};
    const all=source.__docdesignSourceAnnotations||[],items=all.filter(item=>item.pageIndex===sourcePageIndex);if(!items.length)return {copied:0,missingAppearance:0};
    const context=output.context,copier=PDFObjectCopier.for(source.context,context),refs=new Map(),dicts=new Map();
    const sourceBottom=sourceSize.height*(1-yEnd),sourceTop=sourceSize.height*(1-yStart),sourceSpan=Math.max(.0001,sourceTop-sourceBottom);
    const displayPoint=(x,y)=>sourceRotation===90?{x:y,y:rawSourceSize.width-x}:sourceRotation===180?{x:rawSourceSize.width-x,y:rawSourceSize.height-y}:sourceRotation===270?{x:rawSourceSize.height-y,y:x}:{x,y};
    const point=(x,y)=>{const p=displayPoint(x,y);return{x:drawRect.x+p.x/sourceSize.width*drawRect.width,y:drawRect.y+(p.y-sourceBottom)/sourceSpan*drawRect.height};};
    const sourceLookup=value=>value instanceof PDFRef?source.context.lookup(value):value;
    const sourceArray=value=>{const resolved=sourceLookup(value);return resolved instanceof PDFArray?resolved:null;};
    const sourceNumber=value=>{const resolved=sourceLookup(value);try{return resolved instanceof PDFNumber?resolved.asNumber():Number(resolved?.asNumber?.());}catch{return NaN;}};
    const mappedItems=items.filter(item=>item.subtype==='Popup'||!item.rect||!(item.rect.y2<sourceBottom||item.rect.y1>sourceTop));
    for(const item of mappedItems){
      const target=context.obj({});
      for(const [key,value] of item.dict.entries()){
        const name=key.toString();
        if(['/P','/Parent','/Popup','/IRT','/Rect','/QuadPoints','/Vertices','/L','/CL','/InkList','/Dest','/A','/AA'].includes(name))continue;
        target.set(key,copier.copy(value));
      }
      target.set(PDFName.of('Type'),PDFName.of('Annot'));target.set(PDFName.of('Subtype'),PDFName.of(item.subtype));target.set(PDFName.of('P'),outputPage.ref);
      if(item.rect){const a=point(item.rect.x1,item.rect.y1),b=point(item.rect.x2,item.rect.y2);target.set(PDFName.of('Rect'),context.obj([Math.min(a.x,b.x),Math.min(a.y,b.y),Math.max(a.x,b.x),Math.max(a.y,b.y)]));}
      const mapPairs=(name)=>{const input=sourceArray(item.dict.get(PDFName.of(name)));if(!input||input.size()<2)return;const values=[];for(let i=0;i+1<input.size();i+=2){const x=sourceNumber(input.get(i)),y=sourceNumber(input.get(i+1));if(Number.isFinite(x)&&Number.isFinite(y)){const p=point(x,y);values.push(p.x,p.y);}}if(values.length)target.set(PDFName.of(name),context.obj(values));};
      for(const name of ['QuadPoints','Vertices','L','CL'])mapPairs(name);
      const ink=sourceArray(item.dict.get(PDFName.of('InkList')));if(ink){const lines=[];for(let i=0;i<ink.size();i++){const line=sourceArray(ink.get(i));if(!line)continue;const values=[];for(let j=0;j+1<line.size();j+=2){const x=sourceNumber(line.get(j)),y=sourceNumber(line.get(j+1));if(Number.isFinite(x)&&Number.isFinite(y)){const p=point(x,y);values.push(p.x,p.y);}}if(values.length)lines.push(context.obj(values));}if(lines.length)target.set(PDFName.of('InkList'),context.obj(lines));}
      const ref=context.register(target);refs.set(item.key,ref);dicts.set(item.key,target);appendPageAnnotation(outputPage,context,ref);
      if(!item.hasAppearance&&item.rect){const a=point(item.rect.x1,item.rect.y1),b=point(item.rect.x2,item.rect.y2);drawMissingAppearanceFallback(outputPage,item,{x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(b.x-a.x),height:Math.abs(b.y-a.y)},font);}
    }
    for(const item of mappedItems){const dict=dicts.get(item.key);if(!dict)continue;if(item.parentKey&&refs.has(item.parentKey))dict.set(PDFName.of('Parent'),refs.get(item.parentKey));if(item.popupKey&&refs.has(item.popupKey))dict.set(PDFName.of('Popup'),refs.get(item.popupKey));if(item.replyToKey&&refs.has(item.replyToKey))dict.set(PDFName.of('IRT'),refs.get(item.replyToKey));}
    return {copied:refs.size,missingAppearance:mappedItems.filter(item=>!item.hasAppearance&&item.subtype!=='Popup').length};
  }

  function drawPrintableAnnotations(page, entry, sourcePageNumber, drawRect, regular, bold, segment = { yStart:0, yEnd:1 }, expectedLogicalPage = null) {
    const annotations = (entry.annotations || []).filter(annotation => {
      const ay=clamp(annotation.y,0,1,0), ah=clamp(annotation.height,0,1,.08);
      const pageMatches = annotation.logicalPage && expectedLogicalPage ? annotation.logicalPage === expectedLogicalPage : Number(annotation.sourcePage) === sourcePageNumber;
      return pageMatches && annotation.visible !== false && annotation.print !== false && annotation.orphan !== true && ay < segment.yEnd && ay + ah > segment.yStart;
    });
    const toRect = annotation => ({
      x: drawRect.x + clamp(annotation.x, 0, 1, 0) * drawRect.width,
      y: drawRect.y + drawRect.height - ((clamp(annotation.y,0,1,0)-segment.yStart)/Math.max(.0001,segment.yEnd-segment.yStart) + clamp(annotation.height,0,1,.08)/Math.max(.0001,segment.yEnd-segment.yStart)) * drawRect.height,
      width: Math.max(2, clamp(annotation.width, 0, 1, .18) * drawRect.width),
      height: Math.max(2, clamp(annotation.height, 0, 1, .08) / Math.max(.0001,segment.yEnd-segment.yStart) * drawRect.height)
    });
    for (const annotation of annotations) {
      const rect = toRect(annotation), type = annotation.type || 'text';
      if (type === 'highlight') {
        page.drawRectangle({ ...rect, color: rgb(1, .9, .05), opacity: .34, borderColor: rgb(.88, .68, 0), borderWidth: .7 });
      } else if (type === 'rectangle') {
        page.drawRectangle({ ...rect, borderColor: CD.red, borderWidth: 2.2, color: rgb(1,1,1), opacity: 0, borderOpacity: 1 });
      } else if (type === 'arrow') {
        const x2 = rect.x + rect.width, y2 = rect.y + rect.height;
        page.drawLine({ start: { x: rect.x, y: rect.y }, end: { x: x2, y: y2 }, thickness: 2.2, color: CD.red });
        const angle = Math.atan2(rect.height, rect.width), len = Math.min(12, Math.max(5, Math.min(rect.width, rect.height) * .25));
        page.drawLine({ start: { x: x2, y: y2 }, end: { x: x2 - len * Math.cos(angle - .5), y: y2 - len * Math.sin(angle - .5) }, thickness: 2.2, color: CD.red });
        page.drawLine({ start: { x: x2, y: y2 }, end: { x: x2 - len * Math.cos(angle + .5), y: y2 - len * Math.sin(angle + .5) }, thickness: 2.2, color: CD.red });
      } else if (type === 'freehand') {
        const points = annotation.points || [];
        for (let i = 1; i < points.length; i++) {
          const a = points[i-1], b = points[i];
          page.drawLine({ start: { x: drawRect.x + a.x * drawRect.width, y: drawRect.y + (1-a.y) * drawRect.height }, end: { x: drawRect.x + b.x * drawRect.width, y: drawRect.y + (1-b.y) * drawRect.height }, thickness: 2, color: CD.red });
        }
      } else {
        const note = type === 'note';
        page.drawRectangle({ ...rect, color: note ? rgb(1, .94, .72) : rgb(1,1,1), opacity: .94, borderColor: CD.red, borderWidth: note ? 2 : 1 });
        const size = clamp(Math.min(rect.width, rect.height) / 10, 6, 11, 8.5);
        const lines = wrapText(annotation.text || 'Kommentar', regular, size, Math.max(8, rect.width - 8));
        let y = rect.y + rect.height - size - 4;
        for (const line of lines) { if (y < rect.y + 2) break; if (line) page.drawText(line, { x: rect.x + 4, y, size, font: regular, color: CD.ink }); y -= size * 1.2; }
      }
    }
  }

  function safeFilename(value) {
    const clean = String(value || 'Statischer_Bericht.pdf').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();
    return clean.toLowerCase().endsWith('.pdf') ? clean : `${clean}.pdf`;
  }

  function resolveSourcePageSelection(entry, totalPages) {
    const total=Math.trunc(Number(totalPages));
    if(!Number.isInteger(total)||total<1)throw new Error(`${entry?.title||entry?.sourcePath||'Dokument'}: Die Gesamtseitenzahl der Quelle ist ungültig.`);
    const requestedMode=entry?.pageSelection?.mode==='range'?'range':'all';
    if(requestedMode==='all')return{mode:'all',from:1,to:total,totalPages:total,indices:Array.from({length:total},(_,index)=>index)};
    const from=Math.trunc(Number(entry?.pageSelection?.from)),to=Math.trunc(Number(entry?.pageSelection?.to));
    const label=entry?.title||entry?.sourcePath||'Dokument';
    if(!Number.isInteger(from)||from<1)throw new Error(`${label}: „Von Seite“ muss mindestens 1 sein.`);
    if(!Number.isInteger(to)||to<1)throw new Error(`${label}: „Bis Seite“ muss mindestens 1 sein.`);
    if(from>to)throw new Error(`${label}: „Von Seite“ (${from}) darf nicht größer als „Bis Seite“ (${to}) sein.`);
    if(to>total)throw new Error(`${label}: „Bis Seite“ (${to}) überschreitet die Gesamtseitenzahl ${total}.`);
    return{mode:'range',from,to,totalPages:total,indices:Array.from({length:to-from+1},(_,index)=>from-1+index)};
  }

  function sourceBaseName(sourcePath) {
    const name = String(sourcePath || '').replace(/\\/g, '/').split('/').pop() || 'Dokument';
    return name.replace(/\.[^.]+$/, '');
  }

  async function loadPdfFromSource(sourcePath, fileType, api, objectTitle = '') {
    const ext = String(fileType || sourcePath.split('.').pop()).toLowerCase();
    const baseName = sourceBaseName(sourcePath);
    const metadataTitle = String(objectTitle || baseName).trim() || baseName;
    if (['doc', 'docx', 'docm'].includes(ext)) {
      api.progress(`Word wird konvertiert: ${sourcePath}`);
      const converted = await api.convertWord(sourcePath);
      api.progress(`${converted.cached ? 'Cache verwendet' : 'Word-Konvertierung abgeschlossen'}: ${sourcePath}`);
      const sourceBytes=await api.fileBytes(converted.pdfPath);
      const document = await PDFDocument.load(sourceBytes);
      document.__docdesignNavigationBytes=sourceBytes;
      if ((document.getTitle?.() || '') !== metadataTitle) {
        document.setTitle(metadataTitle);
        document.setSubject(baseName);
        document.setCreator('Docdesign');
        document.setProducer('Docdesign / Microsoft Word / pdf-lib');
        const updated = await document.save({ useObjectStreams: false });
        await api.updateCachedPdf(converted.pdfPath, updated);
        const reloaded=await PDFDocument.load(updated);reloaded.__docdesignNavigationBytes=sourceBytes;return reloaded;
      }
      return document;
    }
    const sourceBytes=await api.fileBytes(sourcePath);
    const document = await PDFDocument.load(sourceBytes);
    document.__docdesignNavigationBytes=sourceBytes;
    document.setTitle(metadataTitle);
    return document;
  }

  async function normalizeGeneratedDocument(document) {
    const naturalHeights=Array.isArray(document.__docdesignNaturalHeights)?[...document.__docdesignNaturalHeights]:null;
    const bytes = await document.save({ useObjectStreams: false });
    const normalized=await PDFDocument.load(bytes);
    if(naturalHeights)normalized.__docdesignNaturalHeights=naturalHeights;
    return normalized;
  }

  async function sha256Hex(bytes) {
    const digest=await crypto.subtle.digest('SHA-256',bytes instanceof Uint8Array?bytes:new Uint8Array(bytes));
    return [...new Uint8Array(digest)].map(value=>value.toString(16).padStart(2,'0')).join('');
  }

  async function fingerprintDocumentPages(document) {
    const fingerprints=[];
    for(let index=0;index<document.getPageCount();index++){
      const page=document.getPage(index),parts=[];
      const contents=page.node.Contents?.();
      const addStream=value=>{const stream=document.context.lookup(value);let bytes;try{bytes=stream?.getUnencodedContents?.()||decodePDFRawStream?.(stream)?.decode?.();}catch{bytes=stream?.getContents?.();}if(bytes?.length){const normalized=new TextDecoder('latin1').decode(bytes).replace(/\/[A-Za-z][A-Za-z0-9_.+\-]*/g,'/R').replace(/\s+/g,' ').trim();parts.push(new TextEncoder().encode(normalized));}};
      if(contents?.size&&contents?.lookup){for(let i=0;i<contents.size();i++)addStream(contents.get(i));}
      else if(contents)addStream(contents);
      const box=page.getCropBox?.()||page.getMediaBox?.()||{x:0,y:0,width:page.getWidth(),height:page.getHeight()},rotation=page.getRotation?.().angle||0;
      parts.unshift(new TextEncoder().encode(`${box.x}|${box.y}|${box.width}|${box.height}|${rotation}|`));
      const length=parts.reduce((sum,part)=>sum+part.length,0),bytes=new Uint8Array(length);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
      fingerprints.push(await sha256Hex(bytes));
    }
    return fingerprints;
  }

  async function prepareCover(config, api) {
    const mode = config.cover?.mode || 'automatic';
    if (config.cover?.enabled === false || mode === 'none') return null;
    if (mode === 'custom') {
      const sourcePath = String(config.cover?.sourcePath || '').trim();
      if (!sourcePath) throw new Error('Deckblattmodus „Eigene Datei“ ist gewählt, aber es wurde keine PDF-/Word-Datei ausgewählt.');
      api.progress(`Eigenes Deckblatt wird vorbereitet: ${sourcePath}`);
      return loadPdfFromSource(sourcePath, sourcePath.split('.').pop(), api, config.project?.title || sourceBaseName(sourcePath));
    }
    return normalizeGeneratedDocument(await createAutomaticCover(config, pageSize(layoutDefaults(config)), api));
  }

  async function prepareEntry(entry, config, api) {
    if (entry.type === 'comment') {
      if((entry.textMode||'text')==='latex')return createLatexPages(entry,api);
      const layout = resolveLayout(entry, 1, config);
      const canvas = pageSize(layout.paperSize === 'original' ? { ...layout, paperSize: layoutDefaults(config).paperSize } : layout);
      const slots = slotRects(layout, canvas[0], canvas[1]);
      let preferred = layout.position === 'auto' ? slots[0] : explicitRect(layout.position, layout, canvas[0], canvas[1]);
      if(layout.layoutMode==='automatic'){
        const full=slotRects({...layout,itemsPerPage:1},canvas[0],canvas[1])[0],gap=mmToPt(layout.horizontalGapMm);
        const outerWidth=layout.widthMode==='fixed'?mmToPt(layout.widthMm):automaticColumnWidth(full.width,layout.widthPercent,gap);
        preferred=insetAutomaticRect({x:full.x,y:full.y,width:Math.min(full.width,outerWidth),height:full.height,key:'prepare',row:1,column:1},layout);
      }
      return normalizeGeneratedDocument(await createTextPages(entry, preferred.width, preferred.height, config));
    }
    const ext = String(entry.fileType || entry.sourcePath.split('.').pop()).toLowerCase();
    if (['doc', 'docx', 'docm', 'pdf'].includes(ext)) {
      const document = await loadPdfFromSource(entry.sourcePath, ext, api, entry.title || sourceBaseName(entry.sourcePath));
      let navigation;
      try{navigation=await inspectSourceNavigation(document.__docdesignNavigationBytes);}
      catch(error){
        console.warn('Robuste PDF-Navigation konnte nicht gelesen werden; pdf-lib-Fallback wird verwendet.',error);
        navigation={outline:extractSourceBookmarks(document),links:extractSourceLinks(document),engine:'pdf-lib fallback'};
      }
      document.__docdesignSourceBookmarks = entry.importSourceBookmarks === false ? [] : navigation.outline;
      document.__docdesignSourceLinks = entry.importSourceLinks === false ? [] : navigation.links;
      document.__docdesignSourceAnnotations = sourceAnnotationMode(entry)==='none' ? [] : extractSourceAnnotations(document);
      document.__docdesignNavigationEngine=navigation.engine;
      document.__docdesignPageSelection=resolveSourcePageSelection(entry,document.getPageCount());
      return document;
    }
    return normalizeGeneratedDocument(await createNaturalImageDocument(await api.imagePngBytes(entry.sourcePath)));
  }

  async function composeContent(active, prepared, config, renderAnnotationsInPdf = false, outlineNumberByEntry = new Map()) {
    const output = await PDFDocument.create();
    const titleRegular = await output.embedFont(StandardFonts.Helvetica);
    const titleBold = await output.embedFont(StandardFonts.HelveticaBold);
    const firstPageByEntry = new Map();
    const pageMeta = [];
    const pageMap = [];
    const objectRegions = [];
    const annotationStates = [];
    const layoutWarnings = [];
    const sourceBookmarkStates = [];
    const pendingSourceLinks = [];
    const sourceLinkStates = [];
    const sourceAnnotationStates = [];
    let current = null;

    const startCanvas = (layout, sourceSize) => {
      const size = pageSize(layout, sourceSize);
      const page = output.addPage(size);
      const meta = {
        labels: [],
        projectName: layout.projectName,
        reportDate: layout.reportDate,
        enabled: layout.headerFooter,
        position: layout.headerFooterPosition,
        showDocumentName: layout.showHeaderDocumentName,
        showProject: layout.showHeaderProject,
        showDate: layout.showHeaderDate,
        header: { ...(layout.headerConfig || {}) },
        footer: { ...(layout.footerConfig || {}) },
        office: window.DocdesignResolveOfficeProfile?.(config) || {}
      };
      current = { page, pageIndex: output.getPageCount() - 1, size, signature: layoutSignature(layout, size), used: new Set(), layout, hasContent: false, meta, flowUsedHeight:0, flowCount:0, automaticFlow:null };
      pageMeta.push(meta);
      return current;
    };

    for (const entry of active) {
      if (entry.type === 'heading') {
        if (entry.showTitle === false) continue;
        const layout = resolveLayout(entry, 1, config);
        const wantedSize = pageSize(layout);
        const signature = layoutSignature(layout, wantedSize);
        if ((entry.headingNewPage === true && current?.hasContent) || (current && current.signature !== signature)) current = null;
        if (!current) startCanvas(layout);
        let full = slotRects({ ...layout, itemsPerPage: 1 }, current.size[0], current.size[1])[0];
        if(current.automaticFlow?.rowItems){
          current.flowUsedHeight=Math.min(full.height,automaticFlowUsedHeight(current.automaticFlow)+mmToPt(layout.verticalGapMm??layout.gapMm));
          current.automaticFlow=null;
        }
        const level = Math.max(1, Math.min(10, Number(entry.level) || 1));
        const headingSize = clamp(19 - (level - 1) * 1.7, 9, 19, 14);
        const headingNumber=outlineNumberByEntry.get(entry.id)||'';const headingText=`${headingNumber}${headingNumber?' ':''}${entry.title||'Kapitel'}`;
        const headingLines = wrapText(headingText, titleBold, headingSize, Math.max(40, full.width - 12)).slice(0, 4);
        const headingHeight = Math.max(28, headingLines.length * headingSize * 1.22 + 18);
        const remaining = full.height - current.flowUsedHeight;
        const keepReserve = entry.headingKeepWithNext !== false ? Math.min(150, full.height * .28) : 0;
        if (current.hasContent && remaining < headingHeight + keepReserve) {
          startCanvas(layout); full = slotRects({ ...layout, itemsPerPage: 1 }, current.size[0], current.size[1])[0];
        }
        const top = full.y + full.height - current.flowUsedHeight;
        const y = top - headingHeight;
        if (!firstPageByEntry.has(entry.id)) firstPageByEntry.set(entry.id, current.pageIndex);
        current.page.drawRectangle({ x:full.x, y, width:full.width, height:headingHeight, color:rgb(1,1,1), opacity:.94 });
        current.page.drawLine({ start:{x:full.x,y:y+4}, end:{x:full.x+Math.min(full.width,level===1?92:level===2?66:48),y:y+4}, thickness:level===1?2.4:level===2?1.8:1.2, color:CD.red });
        headingLines.forEach((line,index)=>current.page.drawText(line,{x:full.x+2,y:top-10-headingSize-index*headingSize*1.22,size:headingSize,font:titleBold,color:level<=2?CD.red:CD.ink}));
        objectRegions.push({objectId:entry.id,entryId:entry.id,kind:'heading',finalPage:current.pageIndex+1,x:full.x/current.size[0],y:(current.size[1]-top)/current.size[1],width:full.width/current.size[0],height:headingHeight/current.size[1],primary:true});
        current.flowUsedHeight += headingHeight + mmToPt(layout.layoutMode==='automatic'?layout.verticalGapMm:Math.min(4,layout.gapMm));
        current.headingFlow = true;
        current.keepForNext = entry.headingKeepWithNext !== false;
        current.hasContent = true;
        continue;
      }
      const source = prepared.get(entry.id);
      if (!source) continue;
      const sourcePages = source.getPages();
      const selectedSourceIndices=source.__docdesignPageSelection?.indices||sourcePages.map((_,index)=>index);
      const pageUnits = [];
      for (const sourceIndex of selectedSourceIndices) {
        const cuts = source.__longCuts?.[sourceIndex] || [0,1];
        for (let segmentIndex=0; segmentIndex<cuts.length-1; segmentIndex++) pageUnits.push({ sourcePage:sourcePages[sourceIndex], index:sourceIndex, segmentIndex, segmentCount:cuts.length-1, yStart:cuts[segmentIndex], yEnd:cuts[segmentIndex+1] });
      }
      for (const annotation of entry.annotations || []) {
        const logicalUnitIndex = annotation.logicalPage && Array.isArray(entry.logicalPages) ? entry.logicalPages.indexOf(annotation.logicalPage) : -1;
        const mappedUnit = logicalUnitIndex >= 0 ? pageUnits[logicalUnitIndex] : null;
        const mappedPageNumber = mappedUnit ? mappedUnit.index + 1 : Number(annotation.sourcePage || 1);
        const sourcePage = sourcePages[mappedPageNumber - 1];
        let orphan = !sourcePage;
        if (sourcePage && annotation.sourcePageWidth && annotation.sourcePageHeight) {
          const oldRatio = annotation.sourcePageWidth / annotation.sourcePageHeight;
          const size = sourcePage.getSize(), newRatio = size.width / size.height;
          if (Math.abs(newRatio / oldRatio - 1) > .35) orphan = true;
        }
        annotationStates.push({ entryId: entry.id, annotationId: annotation.id, orphan, sourcePage:mappedPageNumber, logicalPage:annotation.logicalPage || null });
      }
      for (let unitIndex = 0; unitIndex < pageUnits.length; unitIndex++) {
        const { sourcePage, index, segmentIndex, segmentCount, yStart, yEnd } = pageUnits[unitIndex];
        const sourceGeometry=pageRotationGeometry(sourcePage),rawSourceSize=sourceGeometry.raw,sourceSize=sourceGeometry.display,sourceRotation=sourceGeometry.angle;
        const layout = resolveLayout(entry, index + 1, config);
        const original = layout.paperSize === 'original';
        const originalScale = layout.scaleMode === 'original';
        if (original || originalScale) { layout.itemsPerPage = 1; layout.position = 'full'; }
        if (originalScale && layout.originalOverflow === 'expand') {
          layout.paperSize = 'original';
          layout.orientation = 'original';
        }
        const wantedSize = pageSize(layout, sourceSize);
        const signature = layoutSignature(layout, wantedSize);
        const isLongSegment = segmentCount > 1;
        if (isLongSegment) { layout.itemsPerPage = 1; layout.position = 'full'; layout.fullWidth = true; }
        const automaticMode=layout.layoutMode==='automatic'&&!originalScale;
        const blockDocument=automaticMode&&layout.multiPageMode==='block'&&pageUnits.length>1;
        const forceNew = (unitIndex === 0 && (layout.newPage === 'always'||layout.flowPlacement==='new-page'||blockDocument)) || layout.pageSpecificNewPage || original || originalScale || (isLongSegment && segmentIndex > 0) || (blockDocument&&unitIndex>0);
        if (forceNew && current?.hasContent && !current.keepForNext) current = null;
        if (current && current.signature !== signature) current = null;
        if (!current) startCanvas(layout, sourceSize);

        let rect;
        let slotKey;
        let automaticPlacement=null;
        const useHeightFlow = !automaticMode && !originalScale && (layout.fullWidth === true || layout.heightMode === 'auto' || layout.heightMode === 'percent' || current?.headingFlow === true);
        if (originalScale) {
          rect = { x: 0, y: 0, width: current.size[0], height: current.size[1], key: 'original-1to1' };
          slotKey = rect.key;
        } else if (automaticMode) {
          let full=slotRects({...layout,itemsPerPage:1},current.size[0],current.size[1])[0];
          const hGap=mmToPt(layout.horizontalGapMm),vGap=mmToPt(layout.verticalGapMm);
          if(!current.automaticFlow)current.automaticFlow=createAutomaticFlowState(full,current.headingFlow?current.flowUsedHeight:0);
          const horizontalMargins=mmToPt(layout.objectMarginLeftMm+layout.objectMarginRightMm),verticalMargins=mmToPt(layout.objectMarginTopMm+layout.objectMarginBottomMm);
          let outerWidth=blockDocument||isLongSegment?full.width:layout.widthMode==='fixed'?mmToPt(layout.widthMm):automaticColumnWidth(full.width,layout.widthPercent,hGap);
          outerWidth=Math.min(full.width,Math.max(5,outerWidth));
          const innerWidth=Math.max(5,outerWidth-horizontalMargins);
          const naturalTextHeight=Number(source.__docdesignNaturalHeights?.[index]);
          const naturalContentHeight=Number.isFinite(naturalTextHeight)&&naturalTextHeight>0
            ? naturalTextHeight*Math.min(1,innerWidth/Math.max(1,sourceSize.width))
            : sourceSize.height/Math.max(1,sourceSize.width)*innerWidth;
          const visibleEntryNumberForHeight=outlineNumberByEntry.get(entry.id)||'';
          const visibleTitleForHeight=`${visibleEntryNumberForHeight}${visibleEntryNumberForHeight?' ':''}${entry.title||''}`.trim();
          const decorationsForFlow=unitIndex===0?objectDecorationMetrics(entry,innerWidth,full.height,visibleTitleForHeight,titleBold,titleRegular):{totalHeight:0};
          const reservedHeight=verticalMargins+decorationsForFlow.totalHeight;
          let outerHeight;
          const effectiveHeightMode=['content','remaining','percent','fixed'].includes(layout.heightMode)?layout.heightMode:'content';
          if(blockDocument||isLongSegment)outerHeight=full.height;
          else if(effectiveHeightMode==='fixed')outerHeight=reservedHeight+mmToPt(layout.heightMm);
          else if(effectiveHeightMode==='percent')outerHeight=reservedHeight;
          else outerHeight=naturalContentHeight+reservedHeight;
          outerHeight=Math.max(5,outerHeight);
          if(outerHeight>full.height+.5){layoutWarnings.push(`${entry.title}: Die angeforderte Höhe wurde auf die nutzbare Seitenhöhe begrenzt.`);outerHeight=full.height;}
          const placementSpec={
            width:outerWidth,height:outerHeight,horizontalGap:hGap,verticalGap:vGap,
            forceNewRow:layout.flowPlacement==='new-row',fillRemainingWidth:layout.flowPlacement==='remaining',
            fillRemainingHeight:effectiveHeightMode==='remaining'||layout.flowPlacement==='remaining',
            heightPercent:effectiveHeightMode==='percent'?layout.heightPercent:undefined,reservedHeight,horizontalAlign:layout.horizontalAlign
          };
          automaticPlacement=placeAutomaticFlowItem(current.automaticFlow,placementSpec);
          if(automaticPlacement.needsNewPage){
            startCanvas(layout,sourceSize);full=slotRects({...layout,itemsPerPage:1},current.size[0],current.size[1])[0];current.automaticFlow=createAutomaticFlowState(full);
            automaticPlacement=placeAutomaticFlowItem(current.automaticFlow,placementSpec);
          }
          if(automaticPlacement.needsNewPage)throw new Error(`${entry.title}: Das Objekt kann auf der gewählten Seitengröße nicht platziert werden.`);
          rect=insetAutomaticRect(automaticPlacement.outer,layout);slotKey=rect.key;
          current.flowUsedHeight=automaticFlowUsedHeight(current.automaticFlow);current.flowCount+=1;current.headingFlow=false;
        } else if (useHeightFlow) {
          let full = slotRects({ ...layout, itemsPerPage: 1 }, current.size[0], current.size[1])[0];
          const gap = mmToPt(layout.gapMm);
          const maxItems = Math.max(1, Number(layout.itemsPerPage) || 1);
          const distributable = Math.max(10, full.height - gap * Math.max(0, maxItems - 1));
          let remaining = Math.max(0, distributable - current.flowUsedHeight);
          let requested = current.headingFlow === true || layout.heightMode === 'auto' ? remaining : distributable * clamp(layout.heightPercent, 5, 100, 100) / 100;
          if (requested > remaining + .5 && current.flowCount > 0) {
            layoutWarnings.push(`${entry.title}: ${layout.heightPercent || 'Auto'} % überschreiten zusammen mit Abständen die verfügbare Seitenhöhe; Element wurde auf eine neue Seite verschoben.`);
            startCanvas(layout, sourceSize);
            full = slotRects({ ...layout, itemsPerPage: 1 }, current.size[0], current.size[1])[0];
            remaining = Math.max(0, distributable);
            requested = layout.heightMode === 'auto' ? remaining : Math.min(requested, remaining);
          }
          if (requested > remaining + .5) {
            layoutWarnings.push(`${entry.title}: Höhe wurde auf die verfügbare Seitenhöhe begrenzt.`);
            requested = remaining;
          }
          const beforeGap = current.flowCount > 0 ? gap : 0;
          const y = full.y + full.height - current.flowUsedHeight - beforeGap - requested;
          rect = { x: full.x, y, width: full.width, height: Math.max(5, requested), key: `flow-${current.flowCount}` };
          slotKey = rect.key;
        } else if (layout.position && layout.position !== 'auto') {
          rect = explicitRect(layout.position, layout, current.size[0], current.size[1]);
          slotKey = rect.key;
          if (current.used.has(slotKey) || (slotKey === 'full' && current.hasContent)) {
            startCanvas(layout, sourceSize);
            rect = explicitRect(layout.position, layout, current.size[0], current.size[1]);
          }
        } else {
          const slots = slotRects(layout, current.size[0], current.size[1]);
          rect = slots.find(slot => !current.used.has(slot.key));
          if (!rect) {
            startCanvas(layout, sourceSize);
            rect = slotRects(layout, current.size[0], current.size[1])[0];
          }
          slotKey = rect.key;
        }

        if (!firstPageByEntry.has(entry.id)) firstPageByEntry.set(entry.id, current.pageIndex);
        const identityLabel = String(layout.documentName || entry.title || entry.sourcePath || 'Inhalt').trim();
        if (identityLabel && !current.meta.labels.includes(identityLabel)) current.meta.labels.push(identityLabel);
        let contentRect = { ...rect };
        const visibleEntryNumber=outlineNumberByEntry.get(entry.id)||'';const visibleEntryTitle=`${visibleEntryNumber}${visibleEntryNumber?' ':''}${entry.title||''}`.trim();
        const decorations=!originalScale&&unitIndex===0?objectDecorationMetrics(entry,rect.width,rect.height,visibleEntryTitle,titleBold,titleRegular):null;
        if (decorations?.titleHeight) {
          const {titleSize,titleLines,titleHeight}=decorations;
          const top = rect.y + rect.height;
          current.page.drawLine({ start: { x: rect.x, y: top - 2 }, end: { x: rect.x + Math.min(rect.width * .22, 52), y: top - 2 }, thickness: 2.2, color: CD.red });
          titleLines.forEach((line, lineIndex) => current.page.drawText(line, {
            x: rect.x,
            y: top - 8 - titleSize - lineIndex * titleSize * 1.18,
            size: titleSize,
            font: lineIndex === 0 ? titleBold : titleRegular,
            color: CD.ink
          }));
          contentRect.height = Math.max(5, rect.height - titleHeight);
        }
        if(decorations?.prefaceHeight){
          const top=contentRect.y+contentRect.height;
          current.page.drawRectangle({x:contentRect.x,y:top-decorations.prefaceHeight,width:contentRect.width,height:decorations.prefaceHeight,color:rgb(.965,.965,.955),opacity:.96});
          current.page.drawLine({start:{x:contentRect.x,y:top-decorations.prefaceHeight},end:{x:contentRect.x+contentRect.width,y:top-decorations.prefaceHeight},thickness:.55,color:CD.cool});
          decorations.prefaceLines.forEach((line,lineIndex)=>current.page.drawText(line,{x:contentRect.x+5,y:top-6-decorations.prefaceSize-lineIndex*decorations.prefaceLineHeight,size:decorations.prefaceSize,font:titleRegular,color:CD.ink}));
          contentRect.height=Math.max(5,contentRect.height-decorations.prefaceHeight);
        }
        // pdf-lib cannot embed a completely blank source page without a Contents stream.
        // An invisible micro-rectangle makes blank PDF/Word pages composable without changing their appearance.
        sourcePage.drawRectangle({ x: 0, y: 0, width: .01, height: .01, color: rgb(1, 1, 1), opacity: 0 });
        const frameThickness = layout.frameEnabled ? mmToPt(layout.frameThicknessMm) : 0;
        const drawableRect = frameThickness > 0 ? { x:contentRect.x+frameThickness, y:contentRect.y+frameThickness, width:Math.max(2,contentRect.width-2*frameThickness), height:Math.max(2,contentRect.height-2*frameThickness) } : { ...contentRect };
        const isImageEntry = ['png','jpg','jpeg','bmp','tif','tiff'].includes(String(entry.fileType || '').toLowerCase());
        let cropBox = isLongSegment && sourceRotation===0 ? { left:0, right:rawSourceSize.width, bottom:rawSourceSize.height*(1-yEnd), top:rawSourceSize.height*(1-yStart) } : undefined;
        const naturalGeneratedHeight=automaticMode&&entry.type==='comment'&&sourceRotation===0?Number(source.__docdesignNaturalHeights?.[index]):NaN;
        const renderSourceSize=Number.isFinite(naturalGeneratedHeight)&&naturalGeneratedHeight>0&&naturalGeneratedHeight<sourceSize.height
          ? {width:sourceSize.width,height:naturalGeneratedHeight}:sourceSize;
        if(renderSourceSize!==sourceSize)cropBox={left:0,right:rawSourceSize.width,bottom:Math.max(0,rawSourceSize.height-naturalGeneratedHeight),top:rawSourceSize.height};
        if (isImageEntry && (layout.cropLeft || layout.cropRight || layout.cropTop || layout.cropBottom)) {
          const cmToPt = 72 / 2.54;
          const leftFraction = layout.cropUnit === 'cm' ? layout.cropLeft * cmToPt / Math.max(1, drawableRect.width) : layout.cropLeft / 100;
          const rightFraction = layout.cropUnit === 'cm' ? layout.cropRight * cmToPt / Math.max(1, drawableRect.width) : layout.cropRight / 100;
          const topFraction = layout.cropUnit === 'cm' ? layout.cropTop * cmToPt / Math.max(1, drawableRect.height) : layout.cropTop / 100;
          const bottomFraction = layout.cropUnit === 'cm' ? layout.cropBottom * cmToPt / Math.max(1, drawableRect.height) : layout.cropBottom / 100;
          if (leftFraction + rightFraction >= .999 || topFraction + bottomFraction >= .999) throw new Error(`${entry.title}: Der Bildbeschnitt entfernt die gesamte Breite oder Höhe.`);
           const baseTop=isLongSegment?rawSourceSize.height*(1-yStart):rawSourceSize.height, baseBottom=isLongSegment?rawSourceSize.height*(1-yEnd):0;
           cropBox = { left: rawSourceSize.width * leftFraction, right: rawSourceSize.width * (1-rightFraction), bottom: baseBottom + (baseTop-baseBottom)*bottomFraction, top: baseTop - (baseTop-baseBottom)*topFraction };
        }
        const embedded = await output.embedPage(sourcePage, cropBox);
        let drawWidth = drawableRect.width, drawHeight = drawableRect.height;
        if (originalScale) {
          drawWidth = sourceSize.width;
          drawHeight = sourceSize.height;
          if (layout.originalOverflow === 'clip' && (drawWidth > current.size[0] + .5 || drawHeight > current.size[1] + .5)) {
            layoutWarnings.push(`${entry.title}: Originalgröße 1:1 ist größer als das gewählte Zielpapier und wird ausdrücklich beschnitten; es wurde nicht skaliert.`);
          }
        } else if (layout.fit !== 'stretch') {
          const scale = Math.min(drawableRect.width / renderSourceSize.width, drawableRect.height / renderSourceSize.height);
          drawWidth = renderSourceSize.width * scale; drawHeight = renderSourceSize.height * scale;
        }
        const drawRect = { x: drawableRect.x + (drawableRect.width - drawWidth) / 2, y: drawableRect.y + (drawableRect.height - drawHeight) / 2, width: drawWidth, height: drawHeight };
        const scaleX=drawWidth/renderSourceSize.width,scaleY=drawHeight/renderSourceSize.height,rawDrawWidth=renderSourceSize!==sourceSize?drawWidth:rawSourceSize.width*scaleX,rawDrawHeight=renderSourceSize!==sourceSize?drawHeight:rawSourceSize.height*scaleY;
        const drawOptions={width:rawDrawWidth,height:rawDrawHeight};
        if(sourceRotation===90)Object.assign(drawOptions,{x:drawRect.x,y:drawRect.y+drawRect.height,rotate:degrees(-90)});
        else if(sourceRotation===180)Object.assign(drawOptions,{x:drawRect.x+drawRect.width,y:drawRect.y+drawRect.height,rotate:degrees(180)});
        else if(sourceRotation===270)Object.assign(drawOptions,{x:drawRect.x+drawRect.width,y:drawRect.y,rotate:degrees(90)});
        else Object.assign(drawOptions,{x:drawRect.x,y:drawRect.y});
        current.page.drawPage(embedded,drawOptions);
        if (originalScale && unitIndex === 0 && entry.showTitle !== false && visibleEntryTitle) {
          const titleSize = clamp(Math.min(current.size[0], current.size[1]) / 62, 7.5, 13, 9);
          const titleText = fitSingleLine(visibleEntryTitle, titleBold, titleSize, Math.max(20, current.size[0] - 28));
          const identityOffset = layout.headerEnabled ? clamp(Math.min(current.size[0], current.size[1]) * .035, 14, 30, 18) + mmToPt(clamp(layout.headerConfig?.marginMm,0,40,6)) : 0;
          const bandHeight = titleSize * 1.9;
          const bandY = Math.max(0, current.size[1] - identityOffset - bandHeight);
          current.page.drawRectangle({ x: 0, y: bandY, width: current.size[0], height: bandHeight, color: rgb(1,1,1), opacity: .88 });
          current.page.drawLine({ start:{x:10,y:bandY}, end:{x:Math.min(current.size[0]-10,70),y:bandY}, thickness:1.4, color:CD.red });
          if (titleText) current.page.drawText(titleText, { x: 12, y: bandY + (bandHeight-titleSize)/2 - .5, size:titleSize, font:titleBold, color:CD.ink });
        }
        if (layout.frameEnabled && frameThickness > 0) {
          const half=frameThickness/2;
          current.page.drawRectangle({ x:drawRect.x-half, y:drawRect.y-half, width:drawRect.width+frameThickness, height:drawRect.height+frameThickness, borderColor:hexRgb(layout.frameColor), borderWidth:frameThickness, color:rgb(1,1,1), opacity:0, borderOpacity:1 });
        }
        const sourceAnnotationResult=copySourceAnnotationsToPage({source,sourcePageIndex:index,output,outputPage:current.page,drawRect,sourceSize,rawSourceSize,sourceRotation,yStart,yEnd,entry,finalOutput:renderAnnotationsInPdf,font:titleRegular});
        if(sourceAnnotationResult.copied||sourceAnnotationResult.missingAppearance)sourceAnnotationStates.push({entryId:entry.id,sourcePage:index+1,finalContentPage:current.pageIndex+1,mode:sourceAnnotationMode(entry),copied:sourceAnnotationResult.copied,missingAppearance:sourceAnnotationResult.missingAppearance});
        const sourcePageWidth = sourceSize.width, sourcePageHeight = sourceSize.height;
        pageMap.push({
          finalPage: current.pageIndex + 1,
          entryId: entry.id,
          sourcePage: index + 1,
          sourceSegment: segmentIndex + 1,
          sourceSegmentCount: segmentCount,
          sourceYStart: yStart,
          sourceYEnd: yEnd,
          sourceWidth: sourcePageWidth,
          sourceHeight: sourcePageHeight,
          x: drawRect.x / current.size[0],
          y: (current.size[1] - drawRect.y - drawRect.height) / current.size[1],
          width: drawRect.width / current.size[0],
          height: drawRect.height / current.size[1],
          row: rect.row || null,
          column: rect.column || null
        });
        objectRegions.push({objectId:entry.id,entryId:entry.id,kind:entry.type==='comment'?'comment':'source',finalPage:current.pageIndex+1,x:drawRect.x/current.size[0],y:(current.size[1]-drawRect.y-drawRect.height)/current.size[1],width:drawRect.width/current.size[0],height:drawRect.height/current.size[1],row:rect.row||null,column:rect.column||null,sourcePage:index+1,sourceSegment:segmentIndex+1,sourceSegmentCount:segmentCount,primary:unitIndex===0});
        const sourceBottom=sourceSize.height*(1-yEnd),sourceTop=sourceSize.height*(1-yStart),sourceSpan=Math.max(.0001,sourceTop-sourceBottom);
        for(const link of source.__docdesignSourceLinks||[]){
          if(link.sourcePageIndex!==index)continue;
          if(link.kind==='external'&&entry.importExternalLinks===false)continue;
          const corners=[[link.rect.x1,link.rect.y1],[link.rect.x1,link.rect.y2],[link.rect.x2,link.rect.y1],[link.rect.x2,link.rect.y2]].map(([x,y])=>sourceGeometry.point(x,y));
          const displayRect={x1:Math.min(...corners.map(p=>p.x)),x2:Math.max(...corners.map(p=>p.x)),y1:Math.min(...corners.map(p=>p.y)),y2:Math.max(...corners.map(p=>p.y))};
          const clipped={x1:Math.max(0,displayRect.x1),x2:Math.min(sourceSize.width,displayRect.x2),y1:Math.max(sourceBottom,displayRect.y1),y2:Math.min(sourceTop,displayRect.y2)};
          if(clipped.x2-clipped.x1<.1||clipped.y2-clipped.y1<.1)continue;
          pendingSourceLinks.push({entryId:entry.id,linkId:link.id,kind:link.kind,uri:link.uri||'',targetSourcePageIndex:link.targetPageIndex,targetY:link.targetY,sourcePageIndex:index,sourceContentPageIndex:current.pageIndex,rect:{x:drawRect.x+clipped.x1/sourceSize.width*drawRect.width,y:drawRect.y+(clipped.y1-sourceBottom)/sourceSpan*drawRect.height,width:(clipped.x2-clipped.x1)/sourceSize.width*drawRect.width,height:(clipped.y2-clipped.y1)/sourceSpan*drawRect.height}});
        }
        if (renderAnnotationsInPdf) drawPrintableAnnotations(current.page, entry, index + 1, drawRect, titleRegular, titleBold, { yStart, yEnd }, entry.logicalPages?.[unitIndex] || null);
        current.used.add(slotKey || rect.key);
        current.hasContent = true;
        current.keepForNext = false;
        if (useHeightFlow) { current.flowUsedHeight += rect.height; current.flowCount += 1; }
        const explicitCapacity = ['top', 'bottom', 'left', 'right'].includes(layout.position) ? 2
          : ['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(layout.position) ? 4
          : 1;
        const capacity = layout.position && layout.position !== 'auto' ? explicitCapacity : layout.itemsPerPage;
        if ((automaticMode ? blockDocument : useHeightFlow ? current.flowCount >= capacity : current.used.size >= capacity) || layout.pageBreakAfter) current = null;
      }
    }
    // Materialize all embedded source pages before this composed document is copied
    // into the final report. Without flushing, nested embedded-page resources can
    // remain unresolved and some PDF readers report invalid xref/font resources.
    await output.flush();
    for (const entry of active.filter(item => item.type === 'file' && item.importSourceBookmarks !== false)) {
      const source=prepared.get(entry.id); const bookmarks=source?.__docdesignSourceBookmarks || [];
      for (const bookmark of bookmarks) {
        const regions=pageMap.filter(region=>region.entryId===entry.id&&Number(region.sourcePage)===bookmark.pageIndex+1).sort((a,b)=>a.finalPage-b.finalPage||(a.sourceSegment||1)-(b.sourceSegment||1));
        if(!regions.length)continue;
        sourceBookmarkStates.push({entryId:entry.id,bookmarkId:bookmark.id,title:bookmark.title,level:bookmark.level,sourcePage:bookmark.pageIndex+1,contentPageIndex:regions[0].finalPage-1});
      }
    }
    for(const link of pendingSourceLinks){
      if(link.kind==='external'){
        sourceLinkStates.push({...link,targetContentPageIndex:null});continue;
      }
      const candidates=pageMap.filter(region=>region.entryId===link.entryId&&Number(region.sourcePage)===Number(link.targetSourcePageIndex)+1).sort((a,b)=>(a.sourceSegment||1)-(b.sourceSegment||1));
      if(!candidates.length)continue;
      let target=candidates[0];
      if(Number.isFinite(link.targetY)){
        const sourceHeight=Number(target.sourceHeight)||1,targetFromTop=1-link.targetY/sourceHeight;
        target=candidates.find(region=>targetFromTop>=Number(region.sourceYStart||0)-.0001&&targetFromTop<=Number(region.sourceYEnd||1)+.0001)||target;
      }
      sourceLinkStates.push({...link,targetContentPageIndex:target.finalPage-1});
    }
    const normalizedBytes = await output.save({ useObjectStreams: false });
    const normalized = await PDFDocument.load(normalizedBytes);
    return { pdf: normalized, firstPageByEntry, pageMeta, pageMap, objectRegions, annotationStates, sourceAnnotationStates, sourceBookmarkStates, sourceLinkStates, layoutWarnings };
  }

  function fitSingleLine(text, font, size, maxWidth) {
    let value = pdfText(text || '').replace(/\s+/g, ' ').trim();
    if (!value) return '';
    if (font.widthOfTextAtSize(value, size) <= maxWidth) return value;
    while (value.length > 1 && font.widthOfTextAtSize(`${value}…`, size) > maxWidth) value = value.slice(0, -1);
    return `${value}…`;
  }

  function identityTemplate(template, meta, config, pageContext) {
    const office=meta?.office||window.DocdesignResolveOfficeProfile?.(config)||{};
    const project=config.project||{};const labels=[...new Set(meta?.labels||[])];
    const documentName=labels.length>1?`Mehrere Dokumente: ${labels.join(' · ')}`:labels[0]||'';
    const contacts=new Map((window.DocdesignResolveProjectContacts?.(config)||[]).map(row=>[row.id,row]));
    const owner=contacts.get('owner')||{},client=contacts.get('client')||{},architect=contacts.get('architect')||{},structural=contacts.get('structuralEngineer')||{},reviewer=contacts.get('reviewer')||{};
    const values={
      Projektname:meta?.projectName||project.projectName||project.constructionObject||project.title||'',
      Projektnummer:project.projectNumber||'',Berichtstitel:project.title||'',Dokumentname:documentName,
      Bearbeiter:project.author||'',Datum:meta?.reportDate||project.date||'',Seite:pageContext?.visiblePage??pageContext?.page??'',
      SeiteSichtbar:pageContext?.visiblePage??pageContext?.page??'',SeitePhysisch:pageContext?.physicalPage||'',
      SeitenGesamt:pageContext?.visibleTotal||pageContext?.total||'',SeitenGesamtPhysisch:pageContext?.physicalTotal||'',Revision:config.revision?.active||'','B\u00fcroName':office.name||'',
      'B\u00fcroAdresse':String(office.address||'').replace(/\r?\n/g,', '),'B\u00fcroTelefon':office.phone||'','B\u00fcroEmail':office.email||'','B\u00fcroWeb':office.web||'',
      'B\u00fcroFirmenbuch':office.companyRegister||'','B\u00fcroUID':office.vatId||'',Berichtsdokumentennummer:project.documentNumber||'',Dokumentnummer:project.documentNumber||'',
      Bauherr:owner.company||'',BauherrAdresse:owner.address||'',BauherrEmail:owner.email||'',BauherrTelefon:owner.phone||'',
      Auftraggeber:client.company||'',AuftraggeberAdresse:client.address||'',AuftraggeberEmail:client.email||'',AuftraggeberTelefon:client.phone||'',
      Architekt:architect.company||'',ArchitektAdresse:architect.address||'',Statiker:structural.company||'',StatikerAdresse:structural.address||'','Pr\u00fcfingenieur':reviewer.company||''
    };
    return String(template||'').replace(/\{([^{}]+)\}/g,(match,key)=>Object.prototype.hasOwnProperty.call(values,key)?values[key]:match)
      .replace(/\s+von\s*(?=·|\/|\||$)/gi,'').replace(/\s*·\s*(?=·|$)/g,'').replace(/\s{2,}/g,' ').trim();
  }

  function drawPageIdentity(page, meta, config, regular, bold, pageContext) {
    const width=page.getWidth(),height=page.getHeight();
    const legacyEnabled=meta?.enabled!==false;
    const legacyPosition=meta?.position==='header'?'header':'footer';
    const legacyTemplate={enabled:legacyEnabled,left:meta?.showDocumentName!==false?'{Dokumentname}':'',center:meta?.showProject!==false?'{Projektname}':'',right:[meta?.showDate!==false?'{Datum}':'',pageContext?.page?'Seite {Seite} von {SeitenGesamt}':''].filter(Boolean).join(' · '),fontSize:7.5,color:'#68696C',marginMm:6,lineEnabled:true,lineColor:'#B10508',lineThickness:.75,leftAlign:'left',centerAlign:'center',rightAlign:'right'};
    const bands={header:meta?.header||config.headerFooter?.header||(legacyPosition==='header'?legacyTemplate:{...legacyTemplate,enabled:false}),footer:meta?.footer||config.headerFooter?.footer||(legacyPosition==='footer'?legacyTemplate:{...legacyTemplate,enabled:false})};
    const drawBand=(position,settings)=>{
      if(settings?.enabled!==true)return;
      const fontSize=clamp(settings.fontSize,5,18,7.5),edge=mmToPt(clamp(settings.marginMm,0,40,6));
      const bandHeight=clamp(fontSize*2.65,16,46,21),yBase=position==='header'?height-edge-bandHeight:edge;
      page.drawRectangle({x:0,y:yBase,width,height:bandHeight,color:rgb(1,1,1),opacity:.96});
      if(settings.lineEnabled!==false){const lineY=position==='header'?yBase:yBase+bandHeight;page.drawLine({start:{x:edge,y:lineY},end:{x:width-edge,y:lineY},thickness:clamp(settings.lineThickness,.1,5,.75),color:hexRgb(settings.lineColor||'#B10508')});}
      const textY=yBase+(bandHeight-fontSize)/2-1,textColor=hexRgb(settings.color||'#68696C', '#68696C');
      const regions=[{key:'left',x:edge,width:Math.max(10,width/3-edge)},{key:'center',x:width/3,width:width/3},{key:'right',x:width*2/3,width:Math.max(10,width/3-edge)}];
      for(const region of regions){const value=fitSingleLine(identityTemplate(settings[region.key],meta,config,pageContext),regular,fontSize,region.width-4);if(!value)continue;const align=settings[`${region.key}Align`]||region.key;const tw=regular.widthOfTextAtSize(value,fontSize);let x=region.x+2;if(align==='center')x=region.x+(region.width-tw)/2;else if(align==='right')x=region.x+region.width-tw-2;page.drawText(value,{x,y:textY,size:fontSize,font:regular,color:textColor});}
    };
    drawBand('header',bands.header);drawBand('footer',bands.footer);
  }

  function normalizePageNumberingSettings(value={},fallback={mode:'continuous',startValue:1,prefix:'',suffix:'',separator:'-',format:''}){
    const source={...fallback,...(value||{})};
    return{mode:source.mode==='chapter'?'chapter':'continuous',startValue:Math.max(1,Math.min(999999,Math.trunc(Number(source.startValue)||1))),prefix:String(source.prefix??''),suffix:String(source.suffix??''),separator:String(source.separator??'-').slice(0,12),format:String(source.format??'')};
  }

  function formatVisiblePageLabel(settings,pageNumber,chapterNumber='',forceContinuous=false){
    const normalized=normalizePageNumberingSettings(settings),mode=forceContinuous?'continuous':normalized.mode;
    const values={Präfix:normalized.prefix,Prefix:normalized.prefix,Suffix:normalized.suffix,Kapitel:String(chapterNumber||''),Chapter:String(chapterNumber||''),Seite:String(pageNumber),Page:String(pageNumber),Trennzeichen:normalized.separator,Separator:normalized.separator};
    const standard=mode==='chapter'?`${normalized.prefix}${values.Kapitel}${normalized.separator}${values.Seite}${normalized.suffix}`:`${normalized.prefix}${values.Seite}${normalized.suffix}`;
    return (normalized.format&&!forceContinuous?normalized.format.replace(/\{([^{}]+)\}/g,(match,key)=>Object.prototype.hasOwnProperty.call(values,key)?values[key]:match):standard).trim();
  }

  function createVisiblePageNumberingModel({config,active,content,outline,coverCount,tocPages,revisionPages,countCover}){
    const globalSettings=normalizePageNumberingSettings(config.pageNumbering||{}),pageCount=coverCount+tocPages+revisionPages+content.pdf.getPageCount(),contentOffset=coverCount+tocPages+revisionPages;
    const entryById=new Map(active.map(entry=>[entry.id,entry])),outlineByEntry=new Map((outline||[]).map(item=>[item.entryId,item.number]));
    const parents=new Map(),chapterRoots=new Map(),stack=[];
    for(const entry of active){const level=Math.max(1,Number(entry.level)||1);while(stack.length&&stack.at(-1).level>=level)stack.pop();parents.set(entry.id,stack.at(-1)?.entry||null);const root=level===1?entry:(stack.find(item=>item.level===1)?.entry||stack[0]?.entry||entry);chapterRoots.set(entry.id,root);stack.push({entry,level});}
    const effectiveFor=entry=>{
      if(!entry)return{settings:globalSettings,owner:null,scope:'global'};
      const own=entry.pageNumbering||{},scope=['inherit','global','individual'].includes(own.scope)?own.scope:'inherit';
      if(scope==='individual')return{settings:normalizePageNumberingSettings(own,globalSettings),owner:entry,scope:'individual'};
      if(scope==='global')return{settings:globalSettings,owner:null,scope:'global'};
      let parent=parents.get(entry.id);
      while(parent){const candidate=parent.pageNumbering||{};if(candidate.scope==='global')return{settings:globalSettings,owner:null,scope:'global'};if(candidate.scope==='individual'&&candidate.inheritToChildren!==false)return{settings:normalizePageNumberingSettings(candidate,globalSettings),owner:parent,scope:'inherited'};parent=parents.get(parent.id);}
      return{settings:globalSettings,owner:null,scope:'global'};
    };
    const pageOwnerByContentIndex=new Map();
    // A physical page may contain a heading and a source object. Prefer the
    // source/page-map owner so revision labels remain bound to documentId and
    // never to a decorative heading region.
    for(const region of content.pageMap||[]){const index=Number(region.finalPage)-1;if(Number.isInteger(index)&&index>=0&&!pageOwnerByContentIndex.has(index))pageOwnerByContentIndex.set(index,region.entryId);}
    for(const region of content.objectRegions||[]){const index=Number(region.finalPage)-1;if(Number.isInteger(index)&&index>=0&&!pageOwnerByContentIndex.has(index))pageOwnerByContentIndex.set(index,region.entryId);}
    const globalChapterOrdinal=new Map(),individualOrdinal=new Map(),revisionOrdinalByEntry=new Map(),labelsByPhysicalIndex=new Map(),pageStates=[];
    let countedOrdinal=0,hasLinearVisibleTotal=globalSettings.mode==='continuous';
    for(let physicalIndex=0;physicalIndex<pageCount;physicalIndex++){
      const counted=countCover||physicalIndex>=coverCount;let label='';
      if(counted){
        countedOrdinal++;
        if(physicalIndex<contentOffset){const number=globalSettings.startValue+countedOrdinal-1;label=formatVisiblePageLabel(globalSettings,number,'',true);}
        else{
          const contentIndex=physicalIndex-contentOffset,entry=entryById.get(pageOwnerByContentIndex.get(contentIndex)),root=chapterRoots.get(entry?.id)||entry;
          const effective=effectiveFor(entry),chapterOwner=effective.owner?.type==='heading'?effective.owner:(root||entry),chapterNumber=outlineByEntry.get(chapterOwner?.id)||String(chapterOwner?.outlineNumber||'').trim()||outlineByEntry.get(root?.id)||'1';
          const rootKey=root?.id||entry?.id||'__content';const globalChapterIndex=globalChapterOrdinal.get(rootKey)||0;globalChapterOrdinal.set(rootKey,globalChapterIndex+1);
          let number;
          if(effective.scope==='global')number=effective.settings.mode==='chapter'?effective.settings.startValue+globalChapterIndex:effective.settings.startValue+countedOrdinal-1;
          else{const key=`${effective.owner?.id||entry?.id||'object'}|${effective.settings.mode==='chapter'?rootKey:'continuous'}`,index=individualOrdinal.get(key)||0;individualOrdinal.set(key,index+1);number=effective.settings.startValue+index;hasLinearVisibleTotal=false;}
          if(effective.settings.mode==='chapter')hasLinearVisibleTotal=false;
           label=formatVisiblePageLabel(effective.settings,number,chapterNumber);
           const documentId=entry?.documentId||entry?.id,revisionMap=config.revision?.pageLabelsByDocument?.[documentId];
           const revisionOrdinal=revisionOrdinalByEntry.get(entry?.id)||0;revisionOrdinalByEntry.set(entry?.id,revisionOrdinal+1);
           const revisionLabel=revisionMap?.pages?.[revisionOrdinal]?.label;
           if(revisionLabel)label=String(revisionLabel);
        }
      }
      labelsByPhysicalIndex.set(physicalIndex,label);pageStates.push({physicalIndex,counted,visibleLabel:label,physicalNumber:physicalIndex+1});
    }
    const visibleTotalLabel=hasLinearVisibleTotal&&countedOrdinal?formatVisiblePageLabel(globalSettings,globalSettings.startValue+countedOrdinal-1,'',true):'';
    const labelsByFinalPage=new Map([...labelsByPhysicalIndex].map(([index,label])=>[index,label?[label]:[]]));
    const states=[];
    for(const entry of active.filter(item=>item.type!=='heading')){const regions=(content.pageMap||[]).filter(region=>region.entryId===entry.id).sort((a,b)=>a.finalPage-b.finalPage||a.sourcePage-b.sourcePage||(a.sourceSegment||1)-(b.sourceSegment||1));if(!regions.length)continue;const logicalPages=regions.map(region=>labelsByPhysicalIndex.get(contentOffset+Number(region.finalPage)-1)||'');states.push({entryId:entry.id,logicalPages,pageCount:regions.length});}
    return{states,labelsByFinalPage,labelsByPhysicalIndex,pageStates,counter:countedOrdinal,visibleTotalLabel,hasLinearVisibleTotal,physicalTotal:pageCount};
  }

  function createFinalPageModel(pageCount,coverCount,countCover,logical,targets,finalMeta){
    const total=pageCount-(countCover?0:coverCount);
    if(!Number.isInteger(total)||total<1)throw new Error('Inkonsistentes finales Seitenmodell: Die sichtbare Gesamtseitenzahl ist ungültig.');
    if(finalMeta.length!==pageCount)throw new Error(`Inkonsistentes finales Seitenmodell: ${finalMeta.length} Metadatensätze für ${pageCount} PDF-Seiten.`);
    const pages=Array.from({length:pageCount},(_,index)=>{
      const counted=countCover||index>=coverCount;
      const visibleNumber=counted?(countCover?index+1:index-coverCount+1):null;
      const labels=logical?.labelsByFinalPage?.get(index)||[],visibleLabel=logical?.labelsByPhysicalIndex?.get(index)||'';
      if(counted&&(visibleNumber<1||visibleNumber>total))throw new Error(`Inkonsistentes finales Seitenmodell: Seite ${index+1} ergäbe ${visibleNumber} von ${total}.`);
      if(counted&&!visibleLabel)throw new Error(`Inkonsistentes finales Seitenmodell: physische Seite ${index+1} hat keine sichtbare Seitenbezeichnung.`);
      return {physicalIndex:index,physicalNumber:index+1,counted,visibleNumber,visibleLabel,total,labels};
    });
    for(const [id,target] of targets){if(!Number.isInteger(target)||target<0||target>=pageCount)throw new Error(`Inkonsistentes finales Seitenmodell: Sprungziel „${id}“ zeigt auf Seite ${target+1}, der Bericht hat aber ${pageCount} Seiten.`);}
    return {total,physicalTotal:pageCount,visibleTotalLabel:logical?.visibleTotalLabel||'',hasLinearVisibleTotal:logical?.hasLinearVisibleTotal===true,pages};
  }

  function validateSourceNavigationModel({finalPageModel,active,content,contentOffset,coverCount,tocPages,revisionPages,tocOutline}){
    const contentPageCount=content.pdf.getPageCount(),expectedPhysical=coverCount+tocPages+revisionPages+contentPageCount;
    if(finalPageModel.pages.length!==expectedPhysical)throw new Error(`Inkonsistentes finales Seitenmodell: erwartet ${expectedPhysical} physische Seiten (Frontmatter + aktive Quellen), erzeugt wurden ${finalPageModel.pages.length}.`);
    const activeIds=new Set(active.map(entry=>entry.id));
    const contentPagesByEntry=new Map();
    for(const region of content.pageMap||[]){
      if(!activeIds.has(region.entryId))throw new Error(`Inkonsistentes finales Seitenmodell: deaktivierte Quelle „${region.entryId}“ ist in der Seitenabbildung enthalten.`);
      const page=Number(region.finalPage);if(!Number.isInteger(page)||page<1||page>contentPageCount)throw new Error(`Inkonsistentes finales Seitenmodell: Quell-Unterseite zeigt auf Inhaltsseite ${page} von ${contentPageCount}.`);
      const pages=contentPagesByEntry.get(region.entryId)||new Set();pages.add(page-1);contentPagesByEntry.set(region.entryId,pages);
    }
    for(const bookmark of content.sourceBookmarkStates||[]){
      if(!activeIds.has(bookmark.entryId))throw new Error(`Inkonsistentes finales Seitenmodell: Lesezeichen einer deaktivierten Quelle „${bookmark.entryId}“ wurde übernommen.`);
      const finalTarget=contentOffset+Number(bookmark.contentPageIndex);
      if(!Number.isInteger(finalTarget)||finalTarget<contentOffset||finalTarget>=expectedPhysical)throw new Error(`Inkonsistentes finales Seitenmodell: Quell-Lesezeichen „${bookmark.title}“ hat kein gültiges Ziel im aktivierten Dokument.`);
      if(!contentPagesByEntry.get(bookmark.entryId)?.has(Number(bookmark.contentPageIndex)))throw new Error(`Inkonsistentes finales Seitenmodell: Quell-Lesezeichen „${bookmark.title}“ wurde nicht auf eine physische Seite seiner eigenen aktiven Quelle abgebildet.`);
    }
    for(const link of content.sourceLinkStates||[]){
      if(!activeIds.has(link.entryId))throw new Error(`Inkonsistentes finales Seitenmodell: Link einer deaktivierten Quelle „${link.entryId}“ wurde übernommen.`);
      const sourceTarget=contentOffset+Number(link.sourceContentPageIndex);
      if(!Number.isInteger(sourceTarget)||sourceTarget<contentOffset||sourceTarget>=expectedPhysical)throw new Error(`Inkonsistentes finales Seitenmodell: Quell-Link liegt außerhalb der aktiven Quellseiten.`);
      if(!contentPagesByEntry.get(link.entryId)?.has(Number(link.sourceContentPageIndex)))throw new Error('Inkonsistentes finales Seitenmodell: Quell-Link wurde nicht auf eine physische Seite seiner eigenen aktiven Quelle abgebildet.');
      if(link.kind==='internal'){
        const target=contentOffset+Number(link.targetContentPageIndex);
        if(!Number.isInteger(target)||target<contentOffset||target>=expectedPhysical)throw new Error(`Inkonsistentes finales Seitenmodell: internes Quell-Linkziel liegt außerhalb des aktivierten Quelldokuments.`);
        if(!contentPagesByEntry.get(link.entryId)?.has(Number(link.targetContentPageIndex)))throw new Error('Inkonsistentes finales Seitenmodell: internes Quell-Linkziel wurde nicht innerhalb seines aktivierten Quelldokuments remappt.');
      }
    }
    for(const item of tocOutline||[]){
      const entryId=item.parentEntryId||item.entryId;if(item.sourceBookmark&&!activeIds.has(entryId))throw new Error(`Inkonsistentes finales Seitenmodell: sichtbarer Quell-TOC-Eintrag einer deaktivierten Quelle „${entryId}“ wurde übernommen.`);
    }
  }

  function visibleTocOutline(active, standardOutline, sourceBookmarkStates) {
    const standardByEntry=new Map(standardOutline.map(item=>[item.entryId,item]));
    const sourceByEntry=new Map();
    for(const bookmark of sourceBookmarkStates||[]){const list=sourceByEntry.get(bookmark.entryId)||[];list.push(bookmark);sourceByEntry.set(bookmark.entryId,list);}
    const combined=[];
    for(const entry of active){
      const parent=standardByEntry.get(entry.id);if(!parent)continue;
      combined.push(parent);
      if(entry.type!=='file'||entry.showSourceBookmarksInToc===false||parent.visibleInToc===false)continue;
      const depth=Math.max(0,Math.min(20,Number(entry.sourceTocDepth)||0));
      const excluded=new Set(Array.isArray(entry.excludedSourceTocBookmarkIds)?entry.excludedSourceTocBookmarkIds:[]);
      for(const bookmark of sourceByEntry.get(entry.id)||[]){
        if((depth&&bookmark.level>depth)||excluded.has(bookmark.bookmarkId))continue;
        combined.push({entryId:`__sourcetoc:${entry.id}:${bookmark.bookmarkId}`,parentEntryId:entry.id,sourceBookmarkId:bookmark.bookmarkId,sourceBookmark:true,level:parent.level+Math.max(1,bookmark.level),title:bookmark.title,visibleInToc:true,contentPageIndex:bookmark.contentPageIndex});
      }
    }
    return combined;
  }

  function tocTargetsFor(tocOutline,contentTargets,contentOffset){
    const targets=new Map();
    for(const item of tocOutline){
      if(item.sourceBookmark)targets.set(item.entryId,contentOffset+item.contentPageIndex);
      else if(contentTargets.has(item.entryId))targets.set(item.entryId,contentOffset+contentTargets.get(item.entryId));
    }
    return targets;
  }

  async function compileReport({ config, preview, api }) {
    config.layoutDefaults ||= {};
    config.cover ||= { mode: 'automatic', sourcePath: '' };
    const active = activeEntriesForReport(config.entries || []);
    const missing = active.filter(e => e.type === 'file' && e.missing);
    if (missing.length) throw new Error(`Fehlende Quelldateien:\n${missing.map(e => `• ${e.sourcePath}`).join('\n')}`);
    if (!active.some(e => e.type === 'file' || e.type === 'comment')) throw new Error('Der Bericht enthält noch keine aktiven Dateien oder Textblöcke.');

    const cover = await prepareCover(config, api);
    const prepared = new Map();
    for (let i = 0; i < active.length; i++) {
      const entry = active[i]; if (entry.type === 'heading') continue;
      api.progress(`Quelle ${i + 1}/${active.length}: ${entry.title || entry.sourcePath || 'Text'}`);
      try {
        const document=await prepareEntry(entry, config, api);
        document.__docdesignPageFingerprints=config.revision?.capturePageFingerprints===true?await fingerprintDocumentPages(document):[];
        prepared.set(entry.id,document);
      }
      catch (error) { throw new Error(`${entry.title || entry.sourcePath}: ${error.message}`); }
    }

    const maxDepth = Math.max(1, Math.min(10, Number(config.output.maxTocDepth) || 5));
    const outline = assignNumbers(active, maxDepth);
    const outlineNumberByEntry=new Map(outline.map(item=>[item.entryId,item.number]));
    api.progress('Seiten und Elemente werden angeordnet …');
    const content = await composeContent(active, prepared, config, !preview, outlineNumberByEntry);
    const generatedPageSize = pageSize(layoutDefaults(config));
    const coverCount = cover ? cover.getPageCount() : 0;
    const revisionDoc = await createRevisionTable(config, generatedPageSize);
    const revisionPages = revisionDoc ? revisionDoc.getPageCount() : 0;
    const contentTargets = new Map(content.firstPageByEntry);
    let next = content.pdf.getPageCount() ? content.pdf.getPageCount() - 1 : 0;
    for (let i = active.length - 1; i >= 0; i--) {
      const entry = active[i];
      if (contentTargets.has(entry.id)) next = contentTargets.get(entry.id);
      else if (entry.type === 'heading') contentTargets.set(entry.id, next);
    }
    const countCover=config.output.countCoverPage!==false;
    const display = index => countCover ? index + 1 : index - coverCount + 1;
    const tocOutline=visibleTocOutline(active,outline,content.sourceBookmarkStates);
    let toc=null,tocPages=0,tocIterations=0,targets=new Map(),numbers=new Map(),logical=null;
    if(config.output.tableOfContents!==false){
      // The TOC changes the physical offset of all content destinations. Iterate
      // until the generated TOC page count is stable, then generate it once more
      // with final visible/logical page labels and final clickable targets.
      let estimate=0;
      for(let iteration=0;iteration<8;iteration++){
        tocIterations=iteration+1;
        const contentOffset=coverCount+estimate+revisionPages;
        targets=tocTargetsFor(tocOutline,contentTargets,contentOffset);
        logical=createVisiblePageNumberingModel({config,active,content,outline,coverCount,tocPages:estimate,revisionPages,countCover});
        numbers=new Map();
        for(const item of tocOutline){
          const target=targets.get(item.entryId);if(target===undefined)continue;
          const logicalLabel=(logical.labelsByFinalPage.get(target)||[]).join(' / ');
          numbers.set(item.entryId,logicalLabel||display(target));
        }
        const candidate=await createToc(tocOutline,numbers,generatedPageSize),candidatePages=candidate.getPageCount();
        toc=candidate;
        if(candidatePages===estimate){tocPages=candidatePages;break;}
        estimate=candidatePages;tocPages=candidatePages;
      }
      const finalOffset=coverCount+tocPages+revisionPages;
      targets=tocTargetsFor(tocOutline,contentTargets,finalOffset);
      logical=createVisiblePageNumberingModel({config,active,content,outline,coverCount,tocPages,revisionPages,countCover});
      numbers=new Map();
      for(const item of tocOutline){
        const target=targets.get(item.entryId);if(target===undefined)continue;
        const logicalLabel=(logical.labelsByFinalPage.get(target)||[]).join(' / ');
        numbers.set(item.entryId,logicalLabel||display(target));
      }
      toc=await createToc(tocOutline,numbers,generatedPageSize);
      if(toc.getPageCount()!==tocPages)throw new Error('Die Seitenanzahl des Inhaltsverzeichnisses konnte nicht stabil bestimmt werden.');
    }else{
      tocPages=0;const contentOffset=coverCount+revisionPages;
      targets=tocTargetsFor(outline,contentTargets,contentOffset);
      logical=createVisiblePageNumberingModel({config,active,content,outline,coverCount,tocPages:0,revisionPages,countCover});
    }

    api.progress('Gesamtbericht wird zusammengesetzt …');
    const finalPdf = await PDFDocument.create();
    const append = async source => { if (!source) return; const pages = await finalPdf.copyPages(source, source.getPageIndices()); pages.forEach(page => finalPdf.addPage(page)); };
    await append(cover); await append(toc); await append(revisionDoc); await append(content.pdf);

    // Add true PDF link annotations to every visible table-of-contents row.
    for (const link of toc?.__docdesignTocLinks || []) {
      const targetPageIndex = targets.get(link.entryId);
      if (targetPageIndex !== undefined) addInternalLinkAnnotation(finalPdf, coverCount + link.pageIndex, link, targetPageIndex);
    }
    const contentOffset=coverCount+tocPages+revisionPages;
    for(const link of content.sourceLinkStates||[]){
      const sourcePageIndex=contentOffset+link.sourceContentPageIndex;
      if(link.kind==='internal'&&Number.isInteger(link.targetContentPageIndex))addInternalLinkAnnotation(finalPdf,sourcePageIndex,link.rect,contentOffset+link.targetContentPageIndex);
      else if(link.kind==='external'&&link.uri)addExternalLinkAnnotation(finalPdf,sourcePageIndex,link.rect,link.uri);
    }

    const headerDefaults = config.headerFooter || { enabled: true, position: 'footer', showDocumentName: true, showProject: true, showDate: true };
    const globalMeta = label => ({
      labels: [label],
      projectName: config.project?.projectName || config.project?.constructionObject || config.project?.title || '',
      reportDate: config.project?.date || '',
      enabled: headerDefaults.enabled !== false,
      position: headerDefaults.position || 'footer',
      showDocumentName: headerDefaults.showDocumentName !== false,
      showProject: headerDefaults.showProject !== false,
      showDate: headerDefaults.showDate !== false,
      header:{...(headerDefaults.header||{})},footer:{...(headerDefaults.footer||{})},office:window.DocdesignResolveOfficeProfile?.(config)||{}
    });
    const showCoverNumber=config.output.showPageNumberOnCover===true||config.output.numberCoverPage===true;
    const coverMeta=()=>showCoverNumber?{enabled:true,labels:[],projectName:config.project?.projectName||'',reportDate:config.project?.date||'',header:{enabled:false},footer:{...(headerDefaults.footer||{}),enabled:true,left:'',center:'',right:'{Seite}'},office:window.DocdesignResolveOfficeProfile?.(config)||{}}:{enabled:false,labels:[],header:{enabled:false},footer:{enabled:false}};
    const finalMeta = [
      ...Array.from({ length: coverCount }, coverMeta),
      ...Array.from({ length: tocPages }, () => globalMeta('Inhaltsverzeichnis')),
      ...Array.from({ length: revisionPages }, () => globalMeta('Revisionsübersicht')),
      ...content.pageMeta
    ];
    const identityRegular = await finalPdf.embedFont(StandardFonts.Helvetica);
    const identityBold = await finalPdf.embedFont(StandardFonts.HelveticaBold);
    const finalPageModel=createFinalPageModel(finalPdf.getPageCount(),coverCount,countCover,logical,targets,finalMeta);
    validateSourceNavigationModel({finalPageModel,active,content,contentOffset,coverCount,tocPages,revisionPages,tocOutline});
    finalPdf.getPages().forEach((page, index) => {
      const coverWithoutNumber = !showCoverNumber && index < coverCount;
      const model=finalPageModel.pages[index];
       const pageValue=model.counted?String(model.visibleLabel||''):'';
       const pageText = config.output.pageNumbers !== false && !coverWithoutNumber && model.counted ? `Seite ${pageValue}${finalPageModel.visibleTotalLabel?` von ${finalPageModel.visibleTotalLabel}`:''}` : '';
       drawPageIdentity(page, finalMeta[index] || globalMeta('Berichtsseite'), config, identityRegular, identityBold, {page:coverWithoutNumber?'':pageValue,visiblePage:coverWithoutNumber?'':pageValue,physicalPage:index+1,total:finalPageModel.visibleTotalLabel,visibleTotal:finalPageModel.visibleTotalLabel,physicalTotal:finalPdf.getPageCount(),pageText});
    });
    // Deckblatt and Inhaltsverzeichnis are always independent outline entries
    // when present, regardless of chapter/document bookmark configuration.
    const bookmarkOutline = [];
    const bookmarkTargets = new Map(targets);
    if (coverCount > 0) {
      bookmarkOutline.push({ entryId: '__cover', level: 1, title: 'Deckblatt' });
      bookmarkTargets.set('__cover', 0);
    }
    if (tocPages > 0) {
      bookmarkOutline.push({ entryId: '__toc', level: 1, title: 'Inhaltsverzeichnis' });
      bookmarkTargets.set('__toc', coverCount);
    }
    if (revisionPages > 0) {
      bookmarkOutline.push({ entryId: '__revisions', level: 1, title: 'Revisionsübersicht' });
      bookmarkTargets.set('__revisions', coverCount + tocPages);
    }
    if (config.output.bookmarks !== false) {
      const standardByEntry=new Map(outline.map(item=>[item.entryId,item]));
      const sourceByEntry=new Map();
      for(const bookmark of content.sourceBookmarkStates||[]){const items=sourceByEntry.get(bookmark.entryId)||[];items.push(bookmark);sourceByEntry.set(bookmark.entryId,items);}
      for(const entry of active){
        const standard=standardByEntry.get(entry.id); if(standard)bookmarkOutline.push(standard);
        const sourceDepth=Math.max(0,Math.min(20,Number(entry.sourceBookmarkDepth)||0));
        const imported=(sourceByEntry.get(entry.id)||[]).filter(bookmark=>!sourceDepth||bookmark.level<=sourceDepth); if(!imported.length)continue;
        const parentId=standard?.entryId||`__sourceparent:${entry.id}`;
        const parentLevel=Math.max(1,Number(standard?.level||entry.level||1));
        if(!standard){bookmarkOutline.push({entryId:parentId,level:parentLevel,title:entry.title||sourceBaseName(entry.sourcePath)});const target=targets.get(entry.id);if(target!==undefined)bookmarkTargets.set(parentId,target);}
        for(const bookmark of imported){
          const id=`__sourcebookmark:${entry.id}:${bookmark.bookmarkId}`;
          bookmarkOutline.push({entryId:id,level:parentLevel+Math.max(1,bookmark.level),title:bookmark.title});
          bookmarkTargets.set(id,coverCount+tocPages+revisionPages+bookmark.contentPageIndex);
        }
      }
    }
    if (bookmarkOutline.length) addBookmarks(finalPdf, bookmarkOutline, bookmarkTargets);
    finalPdf.setTitle(config.project.title || 'Statischer Bericht');
    finalPdf.setAuthor(config.project.author || '');
    const officeMetadata=window.DocdesignResolveOfficeProfile?.(config)||{};
    finalPdf.setSubject([config.project.projectNumber,config.project.documentNumber,config.project.projectName||config.project.constructionObject,config.project.date,officeMetadata.name].filter(Boolean).join(' · '));
    finalPdf.setCreator('Docdesign Portable');
    finalPdf.setProducer('Docdesign / pdf-lib');
    const bytes = await finalPdf.save({ useObjectStreams: false });
    // The document was just produced by pdf-lib and its page count is already
    // known. Avoid loading the complete 500+ page PDF a second time before the
    // preview may paint page 1. The server still checks signature and byte size;
    // PDF.js reads the page count from the snapshot metadata on demand.
    const result = await api.writeOutput(bytes, safeFilename(config.output.filename), preview, finalPdf.getPageCount());
    api.progress(`Fertig: ${result.outputPath}`);
    const navigation = [];
    if (coverCount > 0) navigation.push({ id: '__cover', title: 'Deckblatt', page: 1, level: 1 });
    if (tocPages > 0) navigation.push({ id: '__toc', title: 'Inhaltsverzeichnis', page: coverCount + 1, level: 1 });
    if (revisionPages > 0) navigation.push({ id: '__revisions', title: 'Revisionsübersicht', page: coverCount + tocPages + 1, level: 1 });
    const sourceNavigationByEntry=new Map();
    for(const bookmark of content.sourceBookmarkStates||[]){const items=sourceNavigationByEntry.get(bookmark.entryId)||[];items.push(bookmark);sourceNavigationByEntry.set(bookmark.entryId,items);}
    const outlinedEntries=new Set();
    for (const item of outline) {
      const pageIndex = targets.get(item.entryId);
      if (pageIndex !== undefined) navigation.push({ id: item.entryId, title: item.title, page: pageIndex + 1, level: item.level });
      outlinedEntries.add(item.entryId);
      for(const bookmark of sourceNavigationByEntry.get(item.entryId)||[])navigation.push({id:`__sourcebookmark:${item.entryId}:${bookmark.bookmarkId}`,title:bookmark.title,page:coverCount+tocPages+revisionPages+bookmark.contentPageIndex+1,level:item.level+Math.max(1,bookmark.level),sourceBookmark:true,parentEntryId:item.entryId});
    }
    for(const entry of active.filter(item=>item.type==='file'&&!outlinedEntries.has(item.id))){
      const imported=sourceNavigationByEntry.get(entry.id)||[];if(!imported.length)continue;
      const target=targets.get(entry.id);const parentLevel=Math.max(1,Number(entry.level)||1);
      if(target!==undefined)navigation.push({id:`__sourceparent:${entry.id}`,title:entry.title||sourceBaseName(entry.sourcePath),page:target+1,level:parentLevel});
      for(const bookmark of imported)navigation.push({id:`__sourcebookmark:${entry.id}:${bookmark.bookmarkId}`,title:bookmark.title,page:coverCount+tocPages+revisionPages+bookmark.contentPageIndex+1,level:parentLevel+Math.max(1,bookmark.level),sourceBookmark:true,parentEntryId:entry.id});
    }
    const logicalByEntry = new Map(logical.states.map(state => [state.entryId,state.logicalPages]));
    const documentPageStates=active.filter(entry=>entry.type!=='heading'&&prepared.has(entry.id)).map(entry=>{
      const document=prepared.get(entry.id),labels=logicalByEntry.get(entry.id)||[],fingerprints=document?.__docdesignPageFingerprints||[];
      const sourceIndices=document?.__docdesignPageSelection?.indices||fingerprints.map((_,index)=>index);
      return{entryId:entry.id,documentId:entry.documentId||entry.id,title:entry.title||entry.sourcePath||'',pages:fingerprints.length?sourceIndices.map((sourceIndex,index)=>({index,sourceIndex,fingerprint:fingerprints[sourceIndex]||'',label:labels[index]||'',slot:config.revision?.pageLabelsByDocument?.[entry.documentId||entry.id]?.pages?.[index]?.slot||labels[index]||String(index+1)})):[]};
    });
    const sourcePageStates=active.filter(entry=>entry.type==='file'&&prepared.has(entry.id)).map(entry=>{
      const selection=prepared.get(entry.id)?.__docdesignPageSelection;
      return selection?{entryId:entry.id,totalPages:selection.totalPages,mode:selection.mode,from:selection.from,to:selection.to,selectedPages:selection.indices.map(index=>index+1)}:null;
    }).filter(Boolean);
    const logicalIndexByEntry = new Map();
    const finalPageMap = content.pageMap.map(region => {
      const index=logicalIndexByEntry.get(region.entryId)||0;logicalIndexByEntry.set(region.entryId,index+1);
      return { ...region, finalPage: region.finalPage + coverCount + tocPages + revisionPages, logicalPage:(logicalByEntry.get(region.entryId)||[])[index] || null };
    });
    const objectMap=[];
    for(let page=1;page<=coverCount;page++)objectMap.push({objectId:'__cover',entryId:'__cover',kind:'frontmatter',finalPage:page,x:0,y:0,width:1,height:1,primary:true});
    for(let page=1;page<=tocPages;page++)objectMap.push({objectId:'__toc',entryId:'__toc',kind:'frontmatter',finalPage:coverCount+page,x:0,y:0,width:1,height:1,primary:true});
    for(let page=1;page<=revisionPages;page++)objectMap.push({objectId:'__revisions',entryId:'__revisions',kind:'frontmatter',finalPage:coverCount+tocPages+page,x:0,y:0,width:1,height:1,primary:true});
    for(const region of content.objectRegions||[])objectMap.push({...region,finalPage:region.finalPage+coverCount+tocPages+revisionPages});
    const spanGroups=new Map();
    for(const region of objectMap){const list=spanGroups.get(region.objectId)||[];list.push(region);spanGroups.set(region.objectId,list);}
    const objectPageSpans=[...spanGroups].map(([objectId,regions])=>{const pages=[...new Set(regions.map(region=>region.finalPage))].sort((a,b)=>a-b);return{objectId,firstPage:pages[0],lastPage:pages.at(-1),pages,bounds:regions.map(region=>({finalPage:region.finalPage,x:region.x,y:region.y,width:region.width,height:region.height,row:region.row||null,column:region.column||null,kind:region.kind,sourcePage:region.sourcePage||null,sourceSegment:region.sourceSegment||null}))};});
    return { ...result, pageCount: finalPdf.getPageCount(), finalPageModel:{total:finalPageModel.total,physicalTotal:finalPageModel.physicalTotal,visibleTotalLabel:finalPageModel.visibleTotalLabel,hasLinearVisibleTotal:finalPageModel.hasLinearVisibleTotal,pages:finalPageModel.pages.map(page=>({physicalIndex:page.physicalIndex,physicalNumber:page.physicalNumber,counted:page.counted,visibleNumber:page.visibleNumber,visibleLabel:page.visibleLabel}))}, navigation, pageMap: finalPageMap, objectMap, objectPageSpans, documentPageStates, sourcePageStates, annotationStates: content.annotationStates, sourceAnnotationStates: content.sourceAnnotationStates, sourceBookmarkStates: content.sourceBookmarkStates, sourceLinkStates: content.sourceLinkStates, logicalPageStates: logical.states, logicalCounter: logical.counter, tocPageCount:tocPages, tocIterationCount:tocIterations, tocVisibleItems:tocOutline.filter(item=>item.visibleInToc).map(item=>({entryId:item.entryId,title:item.title,level:item.level,sourceBookmark:Boolean(item.sourceBookmark),pageLabel:String(numbers.get(item.entryId)||'')})), layoutWarnings: content.layoutWarnings };
  }

  window.BrowserCompiler = {
    compileReport, wrapText, assignNumbers, safeFilename, pageSize, layoutDefaults, resolveLayout, slotRects, automaticColumnWidth, createAutomaticFlowState, placeAutomaticFlowItem, automaticFlowUsedHeight, objectDecorationMetrics, activeEntriesForReport, normalizePageNumberingSettings, formatVisiblePageLabel, createVisiblePageNumberingModel, resolveSourcePageSelection
  };
  window.DocdesignPdfImportTest = { extractSourceBookmarks, extractSourceLinks, extractSourceAnnotations, sourceAnnotationMode, safeExternalUri };
})();
