// Repairs whitelisted editor JSON into the content model used by Tiptap.
export type SafeNode={type:string;attrs?:Record<string,unknown>;text?:string;marks?:unknown[];content?:SafeNode[]};
const paragraph=(content:SafeNode[]=[]):SafeNode=>({type:'paragraph',...(content.length?{content}:{})});
const inlineTypes=['text','equation','hardBreak'];
const blocks=['paragraph','heading','bulletList','orderedList','taskList','blockquote','codeBlock','horizontalRule','table','image','chart','sheetReference'];
function inline(node:SafeNode):SafeNode[]{return inlineTypes.includes(node.type)?[node]:(node.content||[]).flatMap(inline);}
function blockContent(children:SafeNode[]):SafeNode[]{
 return children.flatMap(node=>{
   if(inlineTypes.includes(node.type))return[paragraph([node])];
   if(node.type==='taskItem')return[{type:'taskList',content:[repairNode(node)]}];
   if(node.type==='listItem')return[{type:'bulletList',content:[repairNode(node)]}];
   if(node.type==='tableCell'||node.type==='tableHeader')return[{type:'table',content:[{type:'tableRow',content:[repairNode(node)]}]}];
   if(node.type==='tableRow')return[{type:'table',content:[repairNode(node)]}];
   return blocks.includes(node.type)?[repairNode(node)]:blockContent(node.content||[]);
 });
}
function repairNode(node:SafeNode):SafeNode {
 const children=node.content||[];
 if(['paragraph','heading'].includes(node.type))return{...node,...(children.length?{content:children.flatMap(inline)}:{})};
 if(node.type==='codeBlock'){
  const text=children.flatMap(inline).map(n=>n.text||String(n.attrs?.latex||'')).join('');
  return{...node,...(text?{content:[{type:'text',text}]}:{content:[]})};
 }
 if(['bulletList','orderedList','taskList'].includes(node.type)){
  const type=node.type==='taskList'?'taskItem':'listItem';
  const items=children.map(n=>repairNode(n.type===type?n:{type,...(type==='taskItem'?{attrs:{checked:false}}:{}),content:['listItem','taskItem'].includes(n.type)?n.content:[n]}));
  return items.length?{...node,content:items}:paragraph();
 }
 if(['doc','blockquote','listItem','taskItem','tableCell','tableHeader'].includes(node.type)){
  let content=blockContent(children);if(!content.length)content=[paragraph()];
  if(['listItem','taskItem'].includes(node.type)&&content[0].type!=='paragraph')content=[paragraph(),...content];
  return{...node,content};
 }
 if(node.type==='table'){
  const rows=children.filter(n=>n.type==='tableRow').map(repairNode);
  return rows.length?{...node,content:rows}:paragraph();
 }
 if(node.type==='tableRow'){
  const cells=children.map(n=>repairNode(['tableCell','tableHeader'].includes(n.type)?n:{type:'tableCell',content:[n]}));
  return{...node,content:cells.length?cells:[{type:'tableCell',content:[paragraph()]}]};
 }
 return node;
}
export function repairDocument(node:SafeNode):SafeNode {return repairNode(node);}
