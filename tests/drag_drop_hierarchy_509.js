'use strict';
const fs=require('fs');const path=require('path');const vm=require('vm');
const root=path.resolve(__dirname,'..');global.window=global;global.__DOCDESIGN_TEST__=true;
global.localStorage={getItem:()=>null,setItem:()=>{}};global.sessionStorage={getItem:()=>null,setItem:()=>{}};global.document={getElementById:()=>null};
global.DocdesignOfficeProfiles={'gbd-gfe-bozen':{}};global.DocdesignResolveOfficeProfile=()=>({});
for(const file of ['project_contacts.js','app.js'])vm.runInThisContext(fs.readFileSync(path.join(root,'Docdesign5/ui',file),'utf8'),{filename:file});
const {moveEntriesForDrop,entrySubtreeEnd}=window.Docdesign509TestHooks;
const initial=[
 {id:'chapter-a',type:'heading',title:'Kapitel A',level:1},
 {id:'pdf',type:'file',fileType:'pdf',title:'PDF',level:2,include:true,headerFooterOverride:{mode:'individual',headerEnabled:false,footerEnabled:false}},
 {id:'sub-a',type:'heading',title:'Unterkapitel A.1',level:2},
 {id:'image',type:'file',fileType:'png',title:'Bild',level:3,include:true},
 {id:'chapter-b',type:'heading',title:'Kapitel B',level:1},
 {id:'docx',type:'file',fileType:'docx',title:'Word',level:2,include:true},
 {id:'disabled',type:'file',fileType:'pdf',title:'Deaktiviert',level:2,include:false},
 {id:'tail',type:'file',fileType:'pdf',title:'Schluss',level:1,include:true}
];
const ids=entries=>entries.map(entry=>`${entry.id}:${entry.level}`);
if(entrySubtreeEnd(initial,0)!==4||entrySubtreeEnd(initial,2)!==4||entrySubtreeEnd(initial,1)!==2)throw new Error('Subtree boundaries are wrong');
let result=moveEntriesForDrop(initial,new Set(['chapter-a']),'chapter-a','tail','after');
if(!result||ids(result.entries).join('|')!=='chapter-b:1|docx:2|disabled:2|tail:1|chapter-a:1|pdf:2|sub-a:2|image:3')throw new Error(`Chapter subtree was not moved as one block: ${ids(result?.entries||[])}`);
if(JSON.stringify(result.entries.find(entry=>entry.id==='pdf').headerFooterOverride)!==JSON.stringify(initial[1].headerFooterOverride))throw new Error('5.0.8 header/footer override was lost during reorder');
result=moveEntriesForDrop(result.entries,new Set(['pdf']),'pdf','chapter-b','inside');
if(!result||ids(result.entries).join('|')!=='chapter-b:1|docx:2|disabled:2|pdf:2|tail:1|chapter-a:1|sub-a:2|image:3')throw new Error(`Document was not moved into chapter: ${ids(result?.entries||[])}`);
result=moveEntriesForDrop(result.entries,new Set(['pdf']),'pdf','chapter-b','after');
if(!result||ids(result.entries).join('|')!=='chapter-b:1|docx:2|disabled:2|pdf:1|tail:1|chapter-a:1|sub-a:2|image:3')throw new Error(`Document was not moved out of chapter: ${ids(result?.entries||[])}`);
result=moveEntriesForDrop(result.entries,new Set(['sub-a']),'sub-a','chapter-b','inside');
if(!result||ids(result.entries).join('|')!=='chapter-b:1|docx:2|disabled:2|sub-a:2|image:3|pdf:1|tail:1|chapter-a:1')throw new Error(`Subchapter and child were not moved together: ${ids(result?.entries||[])}`);
const cycle=moveEntriesForDrop(result.entries,new Set(['chapter-b']),'chapter-b','image','inside');if(cycle!==null)throw new Error('A chapter was allowed to move into its own descendant');
result=moveEntriesForDrop(result.entries,new Set(['docx','disabled']),'docx','tail','after');
if(!result||ids(result.entries).join('|')!=='chapter-b:1|sub-a:2|image:3|pdf:1|tail:1|docx:1|disabled:1|chapter-a:1')throw new Error(`Multi-selection/deactivated object did not move as a block: ${ids(result?.entries||[])}`);
const persisted=JSON.parse(JSON.stringify({entries:result.entries}));if(ids(persisted.entries).join('|')!==ids(result.entries).join('|'))throw new Error('JSON persistence changed order or hierarchy');
if(moveEntriesForDrop(result.entries,new Set(['pdf']),'pdf','__cover','before')!==null||moveEntriesForDrop(result.entries,new Set(['pdf']),'pdf','__toc','before')!==null)throw new Error('Frontmatter accepted a source drop');
console.log(JSON.stringify({ok:true,finalOrder:ids(result.entries),movedDisabled:true,movedChapterWithChildren:true,movedMultiSelection:true,frontmatterProtected:true,headerFooter508Preserved:true,persistentRoundTrip:true},null,2));
