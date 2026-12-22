// A deliberately small Markdown display, not an HTML renderer. Build DOM nodes
// using textContent and append; never interpret note text as markup or fetch images.
function appendInline(parent, text) {
  const pattern=/\*\*([^*\n]+)\*\*|(?<!!)\[([^\[\]\n]+)\]\(([^\s()]+)\)/g;
  let cursor=0;
  for(const match of text.matchAll(pattern)){
    parent.append(text.slice(cursor,match.index));cursor=match.index+match[0].length;
    if(match[1]){
      const strong=parent.ownerDocument.createElement('strong');
      strong.textContent=match[1];parent.append(strong);continue;
    }
    let url;
    try{url=new URL(match[3]);}catch{}
    if(!url||!['https:','http:'].includes(url.protocol)||url.username||url.password){parent.append(match[0]);continue;}
    const link=parent.ownerDocument.createElement('a');
    link.textContent=match[2];link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';parent.append(link);
  }
  parent.append(text.slice(cursor));
}
export function renderBloomMarkdown(container,text){
  const doc=container.ownerDocument, output=doc.createDocumentFragment();let list=null;
  for(const line of String(text??'').split(/\r?\n/)){
    const bullet=line.match(/^\s*([-*]|\d+\.)\s+(.+)$/);
    if(bullet){
      const kind=bullet[1].endsWith('.')?'ol':'ul';
      if(list?.localName!==kind){list=doc.createElement(kind);output.append(list);}
      const item=doc.createElement('li');appendInline(item,bullet[2]);list.append(item);continue;
    }
    list=null;
    if(!line.trim())continue;
    const heading=line.match(/^(#{1,3})\s+(.+)$/);
    const block=doc.createElement(heading?'h'+(2+heading[1].length):'p');
    appendInline(block,heading?heading[2]:line);output.append(block);
  }
  if(!output.childNodes.length){const empty=doc.createElement('p');empty.textContent='Nessun testo da visualizzare.';output.append(empty);}
  container.replaceChildren(output);
}
export function connectBloomMarkdown(form){
  const details=form.querySelector('details.bloom-markdown'), body=form.elements.body;
  if(!details||!body)return;
  const preview=details.querySelector('.bloom-markdown-content');
  const render=()=>{if(details.open)renderBloomMarkdown(preview,body.value);};
  details.addEventListener('toggle',render);body.addEventListener('input',render);
}
