'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.resolve(__dirname,'..');
class ClassList{constructor(...names){this.values=new Set(names)}add(...n){n.forEach(x=>this.values.add(x))}remove(...n){n.forEach(x=>this.values.delete(x))}contains(n){return this.values.has(n)}toggle(n,v){if(v===undefined)v=!this.contains(n);v?this.add(n):this.remove(n);return v}}
class MockNode{
 constructor(id,top=0){this.dataset={id};this.top=top;this.classList=new ClassList('entry');this.listeners={};this.style={};this.capture=0;}
 addEventListener(type,fn){(this.listeners[type]??=[]).push(fn)}
 dispatch(type,event={}){event={button:0,pointerId:1,clientX:10,clientY:this.top+10,target:this,preventDefault(){this.defaultPrevented=true},stopPropagation(){this.stopped=true},...event};for(const fn of this.listeners[type]||[])fn(event);return event}
 closest(selector){if(selector==='.drag-handle')return this.isHandle?this:null;if(selector==='input,button,select,textarea,a')return this.interactive?this:null;return null}
 getBoundingClientRect(){return{top:this.top,bottom:this.top+38,left:0,right:300,width:300,height:38}}
 setPointerCapture(){this.capture++}releasePointerCapture(){this.capture=Math.max(0,this.capture-1)}remove(){this.removed=true}
}
const documentListeners={};const allRows=[];
const body={classList:new ClassList(),appendChild(node){node.parent=this}};
global.window=global;global.__DOCDESIGN_TEST__=true;global.localStorage={getItem:()=>null,setItem:()=>{}};global.sessionStorage={getItem:()=>null,setItem:()=>{}};
global.requestAnimationFrame=fn=>0;global.cancelAnimationFrame=()=>{};global.CSS={escape:value=>String(value)};
global.document={body,activeElement:{tagName:'BODY'},getElementById:()=>null,createElement:()=>new MockNode('ghost'),addEventListener(type,fn){(documentListeners[type]??=[]).push(fn)},querySelectorAll(selector){if(selector.includes('drag-'))return allRows.filter(row=>['drag-before','drag-after','drag-inside'].some(x=>row.classList.contains(x)));return[]}};
global.DocdesignOfficeProfiles={'gbd-gfe-bozen':{}};global.DocdesignResolveOfficeProfile=()=>({});
for(const file of ['project_contacts.js','app.js'])vm.runInThisContext(fs.readFileSync(path.join(root,'Docdesign5/ui',file),'utf8'),{filename:file});
const hooks=window.Docdesign511TestHooks;
const entries=[
 {id:'chapter',type:'heading',title:'Kapitel',level:1,include:true},
 {id:'a',type:'file',title:'A',fileType:'pdf',level:2,include:true,showTitle:true,toc:true,layout:{paperSize:'A4',orientation:'portrait'}},
 {id:'sub',type:'heading',title:'Unterkapitel',level:2,include:true},
 {id:'b',type:'file',title:'B',fileType:'pdf',level:3,include:true,showTitle:false,toc:false,layout:{paperSize:'A3',orientation:'landscape'}},
 {id:'c',type:'file',title:'C',fileType:'png',level:1,include:true,showTitle:true,toc:true,layout:{}},
 {id:'d',type:'file',title:'D',fileType:'pdf',level:1,include:false,showTitle:true,toc:true,layout:{}}
];
const config={project:{},projectContacts:{rows:[],columns:{}},documentNaming:{components:{}},revision:{},cover:{enabled:true,mode:'automatic'},headerFooter:{header:{enabled:true},footer:{enabled:true}},layoutDefaults:{},output:{tableOfContents:true},uiState:{collapsedHeadings:[]},entries};hooks.setConfig(config);hooks.ensureConfigShape();
const visible=['chapter','a','sub','b','c','d'];
function state(){const s=hooks.selectionState();return{ids:[...s.selectedIds],focus:s.selectedId,anchor:s.lastSelectedId}}
function assert(cond,msg){if(!cond)throw new Error(msg)}
// Windows click semantics.
hooks.setSelection(['a'],'a','a');hooks.selectEntry('c',{ctrlKey:true},visible,false);assert(state().ids.join('|')==='a|c'&&state().anchor==='c','Ctrl+click did not add an item');
hooks.selectEntry('a',{ctrlKey:true},visible,false);assert(state().ids.join('|')==='c','Ctrl+click did not toggle an item off');
hooks.setSelection(['chapter'],'chapter','chapter');hooks.selectEntry('b',{shiftKey:true},visible,false);assert(state().ids.join('|')==='chapter|a|sub|b'&&state().anchor==='chapter','Shift+click did not preserve anchor/select chapter children');
hooks.selectEntry('c',{shiftKey:true},visible,false);assert(state().ids.join('|')==='chapter|a|sub|b|c'&&state().anchor==='chapter','Repeated Shift+click moved the anchor');
hooks.selectEntry('d',{},visible,false);assert(state().ids.join('|')==='d','Simple click did not restore single selection');
// Ctrl+A over current DOM list excludes protected frontmatter.
const ctrlRows=['__cover','__toc',...visible].map((id,i)=>new MockNode(id,i*45));const list={scrollTop:0,getBoundingClientRect:()=>({top:0,bottom:500,height:500}),querySelectorAll(selector){if(selector==='.entry')return ctrlRows;if(selector.includes('.selected'))return ctrlRows.filter(r=>r.classList.contains('selected'));return[]}};
let prevented=false;hooks.handleStructureKeyboardShortcut({key:'a',ctrlKey:true,target:{tagName:'BODY'},preventDefault(){prevented=true}},list,false);assert(prevented&&state().ids.join('|')===visible.join('|'),'Ctrl+A did not select only movable visible rows');
// Checkbox, context menu, collapse and double-click must not destroy a multi-selection.
hooks.setSelection(['a','b'],'a','a');hooks.changeStructureCheckbox(entries[1],false,false);assert(state().ids.join('|')==='a|b','Checkbox destroyed multi-selection');
hooks.preserveSelectionForContext(entries[4],false);assert(state().ids.join('|')==='a|b|c','Context menu destroyed multi-selection');
config.uiState.collapsedHeadings=['chapter'];hooks.setSelection(['a','b'],'b','a');hooks.preserveSelectionAfterCollapse('chapter');assert(state().ids.includes('a')&&state().ids.includes('b')&&state().ids.includes('chapter'),'Chevron/collapse destroyed selected children');
const beforeDouble=state().ids.join('|');hooks.handleEntryDoubleClick({id:'no-child',type:'heading'});assert(state().ids.join('|')===beforeDouble,'Double-click destroyed multi-selection');
// Pointer path: pointerdown may not pre-empt Ctrl/Shift click. Drag activation decides selection.
const rows=visible.map((id,i)=>new MockNode(id,i*50));allRows.push(...rows);const dragList={scrollTop:0,getBoundingClientRect:()=>({top:0,bottom:400,height:400}),querySelectorAll(selector){if(selector==='.entry')return rows;if(selector.includes('.selected'))return rows.filter(row=>row.classList.contains('selected')||row.classList.contains('selection-focus')||row.classList.contains('selection-anchor'));return[]}};
const commits=[];for(let i=0;i<rows.length;i++)hooks.bindPointerSortRow(rows[i],entries[i],dragList,(source,target,mode,selection)=>commits.push({source,target,mode,selection:[...selection]}));hooks.bindPointerSortEvents();
const emitDocument=(type,event)=>{for(const fn of documentListeners[type]||[])fn({pointerId:1,clientX:10,clientY:260,preventDefault(){},stopPropagation(){},...event})};
hooks.setSelection(['a','b'],'a','a');rows[3].dispatch('pointerdown',{pointerId:1,clientY:160});assert(state().ids.join('|')==='a|b','pointerdown changed existing selection before drag threshold');emitDocument('pointermove',{pointerId:1,clientY:260});assert(new Set(hooks.pointerState().movingIds).size===2&&hooks.pointerState().movingIds.has('a')&&hooks.pointerState().movingIds.has('b'),'Drag on selected element did not capture complete selection');emitDocument('pointerup',{pointerId:1,clientY:260});assert(commits.length===1&&commits[0].selection.includes('a')&&commits[0].selection.includes('b'),'Multi-drag did not commit selected block');
hooks.setSelection(['a','b'],'a','a');rows[4].dispatch('pointerdown',{pointerId:2,clientY:210});assert(state().ids.join('|')==='a|b','pointerdown on unselected row changed selection too early');emitDocument('pointermove',{pointerId:2,clientY:310});assert(state().ids.join('|')==='c'&&hooks.pointerState().movingIds.size===1,'Drag on unselected row did not switch to that row only');emitDocument('pointerup',{pointerId:2,clientY:310});
// Mixed-state and batch editing: only explicitly changed fields are overwritten.
const batch=[entries[1],entries[3]];assert(hooks.commonValue(batch,e=>e.showTitle).mixed,'Mixed title visibility was not detected');assert(hooks.commonValue(batch,e=>e.layout.paperSize).mixed,'Mixed paper size was not detected');
const originalTitles=batch.map(e=>e.title),originalOrientations=batch.map(e=>e.layout.orientation);hooks.applyPropertyToEntries(batch,'showTitle',false);hooks.applyPropertyToEntries(batch,'toc',true);hooks.applyLayoutToEntries(batch,'paperSize','A2');
assert(batch.every(e=>e.showTitle===false&&e.toc===true&&e.layout.paperSize==='A2'),'Batch values were not applied');assert(batch.map(e=>e.title).join('|')===originalTitles.join('|')&&batch.map(e=>e.layout.orientation).join('|')===originalOrientations.join('|'),'Unchanged individual values were overwritten');
hooks.applyEntryHeaderFooterMode(batch,'individual');hooks.applyEntryHeaderFooterEnabled(batch,'header',false);assert(batch.every(e=>e.headerFooterOverride.mode==='individual'&&e.headerFooterOverride.headerEnabled===false),'Header/footer batch override failed');
// Structure persistence after a real multi-selection move.
const moved=hooks.moveEntriesForDrop(entries,new Set(['a','b']),'a','d','after');assert(moved&&moved.movedIds.includes('a')&&moved.movedIds.includes('b'),'Multi-selection move failed');const roundTrip=JSON.parse(JSON.stringify({entries:moved.entries}));assert(roundTrip.entries.map(e=>e.id).join('|')===moved.entries.map(e=>e.id).join('|'),'Restart/F5 persistence changed multi-drag order');
console.log(JSON.stringify({ok:true,ctrlClick:true,shiftClick:true,ctrlA:true,multiDrag:true,unselectedDrag:true,checkbox:true,chevron:true,doubleClick:true,contextMenu:true,batchEditing:true,mixedValues:true,persistentRoundTrip:true},null,2));
