'use strict';
(() => {
  function numericPath(value) {
    const match=String(value||'').trim().match(/(\d+(?:\.\d+)*)\s*$/);
    return match?match[1].split('.').map(Number).filter(Number.isFinite):null;
  }
  function assign(entries,maxDepth=10) {
    const counters=Array(10).fill(0),items=[];
    for(const entry of entries||[]){
      if(entry.include===false||entry.toc===false||entry.ignored===true||entry.type==='frontmatter')continue;
      const level=Math.max(1,Math.min(10,Number(entry.level)||1));
      let number='';
      if(entry.numberingMode==='manual'&&String(entry.outlineNumber||'').trim()){
        number=String(entry.outlineNumber).trim();
        if(entry.numberingContinue!==false){
          const path=numericPath(number);
          if(path){for(let i=0;i<Math.min(level,path.length);i++)counters[i]=path[i];for(let i=Math.min(level,path.length);i<10;i++)counters[i]=0;}
        }
      }else{
        counters[level-1]++;
        for(let i=level;i<10;i++)counters[i]=0;
        number=counters.slice(0,level).filter(n=>n>0).join('.');
      }
      items.push({entryId:entry.id,level,number,title:`${number}${number?' ':''}${entry.title||'Ohne Titel'}`,visibleInToc:level<=Math.max(1,Math.min(10,Number(maxDepth)||10))});
    }
    const byNumber=new Map();
    for(const item of items){if(!item.number)continue;const key=item.number.toLocaleLowerCase();const list=byNumber.get(key)||[];list.push(item.entryId);byNumber.set(key,list);}
    const conflicts=new Set();for(const ids of byNumber.values())if(ids.length>1)ids.forEach(id=>conflicts.add(id));
    items.forEach(item=>item.conflict=conflicts.has(item.entryId));
    return {items,byEntry:new Map(items.map(item=>[item.entryId,item])),conflicts};
  }
  window.DocdesignAssignOutlineNumbers=assign;
})();
