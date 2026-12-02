'use strict';
(() => {
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const allowedTags = new Set(['H1','H2','H3','H4','H5','H6','P','DIV','SPAN','STRONG','B','EM','I','U','S','UL','OL','LI','TABLE','THEAD','TBODY','TFOOT','TR','TH','TD','A','HR','PRE','CODE','BLOCKQUOTE','BR','IMG']);
  const forbiddenTags = new Set(['SCRIPT','IFRAME','OBJECT','EMBED','LINK','META','BASE','FORM','INPUT','BUTTON','TEXTAREA','SELECT','OPTION','VIDEO','AUDIO','SOURCE','CANVAS','SVG','MATH']);
  const allowedStyleProperties = new Set(['color','background','background-color','border','border-color','border-width','border-style','border-radius','margin','margin-top','margin-right','margin-bottom','margin-left','padding','padding-top','padding-right','padding-bottom','padding-left','text-align','font-size','font-weight','font-style','text-decoration','line-height','white-space','width','max-width','min-width','height','vertical-align','border-collapse']);
  const safeColor = value => /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%]+\)|[a-z]{1,24})$/i.test(value.trim());
  function sanitizeStyle(value) {
    const safe = [];
    for (const declaration of String(value || '').split(';')) {
      const colon = declaration.indexOf(':'); if (colon < 1) continue;
      const property = declaration.slice(0, colon).trim().toLowerCase();
      let content = declaration.slice(colon + 1).trim();
      if (!allowedStyleProperties.has(property) || !content || /url\s*\(|expression\s*\(|@import|javascript:/i.test(content)) continue;
      if ((property === 'color' || property === 'background' || property === 'background-color' || property === 'border-color') && !safeColor(content)) continue;
      if (property === 'font-size' && !/^(\d+(?:\.\d+)?)(px|pt|em|rem|%)$/.test(content)) continue;
      if (/^(margin|padding)(-|$)/.test(property) && !/^-?[\d.]+(px|pt|em|rem|%)(\s+-?[\d.]+(px|pt|em|rem|%)){0,3}$/.test(content)) continue;
      safe.push(`${property}:${content}`);
    }
    return safe.join(';');
  }
  function safeHref(value) {
    const href = String(value || '').trim();
    return /^(https?:\/\/|mailto:|#)/i.test(href) ? href : '';
  }
  function safeImageSource(value) {
    const src = String(value || '').trim();
    if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(src)) return src;
    if (/^(assets\/|\.\/assets\/)[a-z0-9_./-]+$/i.test(src) && !src.includes('..')) return src;
    return '';
  }
  function sanitizeHtml(source) {
    const documentNode = new DOMParser().parseFromString(`<body>${String(source || '')}</body>`, 'text/html');
    const visit = node => {
      for (const child of [...node.children]) {
        if (forbiddenTags.has(child.tagName)) { child.remove(); continue; }
        if (!allowedTags.has(child.tagName)) { child.replaceWith(...child.childNodes); continue; }
        for (const attribute of [...child.attributes]) {
          const name = attribute.name.toLowerCase();
          if (name.startsWith('on') || !['style','href','title','src','alt','colspan','rowspan'].includes(name)) child.removeAttribute(attribute.name);
        }
        if (child.hasAttribute('style')) {
          const style = sanitizeStyle(child.getAttribute('style'));
          if (style) child.setAttribute('style', style); else child.removeAttribute('style');
        }
        if (child.tagName === 'A') {
          const href = safeHref(child.getAttribute('href'));
          if (href) { child.setAttribute('href', href); child.setAttribute('rel', 'noopener noreferrer'); child.setAttribute('target', '_blank'); }
          else child.removeAttribute('href');
        }
        if (child.tagName === 'IMG') {
          const src = safeImageSource(child.getAttribute('src'));
          if (src) child.setAttribute('src', src); else { const blocked=documentNode.createElement('p'); blocked.textContent=`[Bild blockiert: ${child.getAttribute('alt') || 'nicht lokale Quelle'}]`; child.replaceWith(blocked); }
        }
        visit(child);
      }
    };
    visit(documentNode.body);
    return documentNode.body.innerHTML;
  }
  function inlineMarkdown(text) {
    let value = escapeHtml(text);
    value = value.replace(/`([^`]+)`/g, '<code>$1</code>');
    value = value.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+|#[^)]+)\)/g, '<a href="$2">$1</a>');
    value = value.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>');
    value = value.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>').replace(/(^|[^_])_([^_]+)_/g, '$1<em>$2</em>');
    return value;
  }
  function markdownToHtml(source) {
    const lines = String(source || '').replace(/\r/g, '').split('\n');
    const output = []; let i = 0; let list = null;
    const closeList = () => { if (list) { output.push(`</${list}>`); list = null; } };
    while (i < lines.length) {
      const line = lines[i];
      if (/^```/.test(line)) {
        closeList(); const language = line.slice(3).trim(); const code = []; i++;
        while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
        output.push(`<pre${language ? ` title="${escapeHtml(language)}"` : ''}><code>${escapeHtml(code.join('\n'))}</code></pre>`); i++; continue;
      }
      if (i + 1 < lines.length && /\|/.test(line) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1])) {
        closeList(); const headers = line.replace(/^\||\|$/g,'').split('|').map(x=>x.trim()); i += 2; const rows=[];
        while (i < lines.length && /\|/.test(lines[i]) && lines[i].trim()) rows.push(lines[i++].replace(/^\||\|$/g,'').split('|').map(x=>x.trim()));
        output.push(`<table><thead><tr>${headers.map(x=>`<th>${inlineMarkdown(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(x=>`<td>${inlineMarkdown(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`); continue;
      }
      const heading = line.match(/^(#{1,6})\s+(.+)$/); if (heading) { closeList(); const level=heading[1].length; output.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`); i++; continue; }
      if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) { closeList(); output.push('<hr>'); i++; continue; }
      const bullet = line.match(/^\s*[-+*]\s+(.+)$/); const numbered = line.match(/^\s*\d+[.)]\s+(.+)$/);
      if (bullet || numbered) { const nextList = bullet ? 'ul' : 'ol'; if (list !== nextList) { closeList(); list=nextList; output.push(`<${list}>`); } output.push(`<li>${inlineMarkdown((bullet||numbered)[1])}</li>`); i++; continue; }
      closeList();
      if (/^>\s?/.test(line)) { output.push(`<blockquote>${inlineMarkdown(line.replace(/^>\s?/,''))}</blockquote>`); i++; continue; }
      if (!line.trim()) { i++; continue; }
      const paragraph=[line.trim()]; i++;
      while (i<lines.length && lines[i].trim() && !/^(#{1,6})\s|^```|^\s*[-+*]\s|^\s*\d+[.)]\s|^>\s?|^\s*([-*_])(?:\s*\1){2,}\s*$/.test(lines[i])) paragraph.push(lines[i++].trim());
      output.push(`<p>${inlineMarkdown(paragraph.join(' '))}</p>`);
    }
    closeList(); return output.join('\n');
  }
  function sourceToHtml(source, mode) {
    if (mode === 'markdown') return sanitizeHtml(markdownToHtml(source));
    if (mode === 'html') return sanitizeHtml(source);
    return `<p>${escapeHtml(source).replace(/\n/g,'<br>')}</p>`;
  }
  function styleObject(element) {
    const style = {};
    for (const declaration of sanitizeStyle(element.getAttribute?.('style') || '').split(';')) {
      const at=declaration.indexOf(':'); if(at>0) style[declaration.slice(0,at)]=declaration.slice(at+1);
    }
    return style;
  }
  function runsFrom(node, inherited = {}) {
    const runs=[];
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) { if (child.nodeValue) runs.push({ text:child.nodeValue, ...inherited }); continue; }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      if (child.tagName === 'BR') { runs.push({text:'\n',...inherited}); continue; }
      const style={...inherited}; const local=styleObject(child);
      if (['STRONG','B'].includes(child.tagName) || /^(bold|[6-9]00)$/.test(local['font-weight']||'')) style.bold=true;
      if (['EM','I'].includes(child.tagName) || local['font-style']==='italic') style.italic=true;
      if (['U'].includes(child.tagName) || /underline/.test(local['text-decoration']||'')) style.underline=true;
      if (child.tagName==='CODE') style.code=true;
      if (local.color) style.color=local.color;
      if (local['font-size']) style.fontSize=local['font-size'];
      if (child.tagName==='A' && child.getAttribute('href')) style.link=child.getAttribute('href');
      runs.push(...runsFrom(child,style));
    }
    return runs;
  }
  function toBlocks(source, mode, gbdStyle = true) {
    const html=sourceToHtml(source,mode); const doc=new DOMParser().parseFromString(`<body>${html}</body>`,'text/html'); const blocks=[];
    const walk = element => {
      for (const child of element.children) {
        const tag=child.tagName; const style=styleObject(child);
        if (/^H[1-6]$/.test(tag)) blocks.push({type:'heading',level:Number(tag[1]),runs:runsFrom(child,{bold:true}),style});
        else if (tag==='HR') blocks.push({type:'hr',style});
        else if (tag==='PRE') blocks.push({type:'code',runs:[{text:child.textContent||'',code:true}],style});
        else if (tag==='BLOCKQUOTE') blocks.push({type:'quote',runs:runsFrom(child,{italic:true}),style});
        else if (tag==='UL'||tag==='OL') [...child.children].filter(x=>x.tagName==='LI').forEach((li,index)=>blocks.push({type:'list',marker:tag==='OL'?`${index+1}.`:'•',runs:runsFrom(li),style:{...style,...styleObject(li)}}));
        else if (tag==='TABLE') {
          const rows=[...child.querySelectorAll(':scope > thead > tr, :scope > tbody > tr, :scope > tfoot > tr, :scope > tr')].map((row,rowIndex)=>({header:row.parentElement?.tagName==='THEAD'||rowIndex===0&&[...row.children].some(c=>c.tagName==='TH'),cells:[...row.children].filter(c=>['TD','TH'].includes(c.tagName)).map(cell=>({text:cell.textContent||'',runs:runsFrom(cell),style:styleObject(cell)}))}));
          blocks.push({type:'table',rows,style});
        } else if (tag==='IMG') blocks.push({type:'image',src:child.getAttribute('src')||'',alt:child.getAttribute('alt')||'',style});
        else if (['P','DIV'].includes(tag)) blocks.push({type:'paragraph',runs:runsFrom(child),style});
        else walk(child);
      }
    };
    walk(doc.body); return {html,blocks,gbdStyle:Boolean(gbdStyle)};
  }
  window.DocdesignRichText={escapeHtml,sanitizeHtml,markdownToHtml,sourceToHtml,toBlocks};
})();
