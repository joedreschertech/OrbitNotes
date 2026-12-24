import {createElement,type ReactNode} from 'react';
import type {JSONContent} from '@tiptap/core';
import {parseMarkdown} from './note-io';
import './ai-rich-content.css';

type Mark={type:string;attrs?:Record<string,unknown>};
function safeLink(value:string):boolean{return /^(https?:\/\/|mailto:)/i.test(value);}

function inline(text:string,marks:Mark[]=[],depth=0):JSONContent[]{
 if(depth>8)return [{type:'text',text,...(marks.length?{marks}:{})}];
 const nodes:JSONContent[]=[];let plain='';
 const push=()=>{if(plain){nodes.push({type:'text',text:plain,...(marks.length?{marks}:{})});plain='';}};
 for(let i=0;i<text.length;){
  if(text[i]==='\\'&&/[\\`*_~\[\]]/.test(text[i+1]||'')){
   const escaped=text.slice(i+1).match(/^(\*{1,3}|_{1,3}|~~)/)?.[0];
   const end=escaped?text.indexOf(escaped,i+1+escaped.length):-1;
   if(escaped&&end>=0){plain+=text.slice(i+1,end+escaped.length);i=end+escaped.length;continue;}
   plain+=text[i+1];i+=2;continue;
  }
  if(text[i]==='`'){
   const end=text.indexOf('`',i+1);if(end>i+1){push();nodes.push({type:'text',text:text.slice(i+1,end),marks:[...marks,{type:'code'}]});i=end+1;continue;}
  }
  const link=text.slice(i).match(/^\[([^\]\n]+)\]\(([^\s)]+)\)/);
  if(link){push();nodes.push(...inline(link[1],safeLink(link[2])?[...marks,{type:'link',attrs:{href:link[2]}}]:marks,depth+1));i+=link[0].length;continue;}
  const delimiter=['***','___','**','__','~~','*','_'].find(token=>text.startsWith(token,i)&&!(token.includes('_')&&/\w/.test(text[i-1]||'')));
  if(delimiter){
   let end=text.indexOf(delimiter,i+delimiter.length);
   if(end>=0&&delimiter.length===2&&delimiter!=='~~'&&text[end+2]===delimiter[0])end++;
   const inside=end>=0?text.slice(i+delimiter.length,end):'';
   if(inside&&inside.trim()===inside){
    push();const types=delimiter.length===3?['bold','italic']:delimiter==='~~'?['strike']:delimiter.length===2?['bold']:['italic'];
    nodes.push(...inline(inside,[...marks,...types.map(type=>({type}))],depth+1));i=end+delimiter.length;continue;
   }
  }
  plain+=text[i++];
 }
 push();return nodes;
}

function nativeInline(node:JSONContent):JSONContent{
 if(node.type==='codeBlock')return node;
 if(!node.content)return node;
 return {...node,content:node.content.flatMap(child=>child.type==='text'&&child.text&&!child.marks?.some(mark=>mark.type==='code')?inline(child.text,child.marks):[nativeInline(child)])};
}

/** Legacy reply-only answers may contain a conversational line before the actual edit. */
export function parseAIProse(reply:string):JSONContent[]{
 let source=reply.replace(/\r\n?/g,'\n').trim();
 source=source.replace(/^(?:here(?:'s|’s| is)|below is)\s+(?:the|your)\s+(?:(?:corrected|revised|formatted|improved|edited|polished|updated)\s+)+(?:version|text|passage|paragraph|note|notes)(?:\s+(?:of (?:your|the) (?:text|passage|paragraph|note|notes)|with (?:the )?(?:corrections|formatting)))?\s*:\s*\n+/i,'');
 const fence=source.match(/^```(?:markdown|md|text)?\s*\n([\s\S]*?)\n```$/i);if(fence)source=fence[1];
 return ((parseMarkdown(source) as JSONContent).content||[]).map(nativeInline);
}

export function aiInsertionBlocks(result:{reply:string;blocks?:JSONContent[]}):JSONContent[]{
 return result.blocks?.length?result.blocks.map(nativeInline):parseAIProse(result.reply);
}

function renderNode(node:JSONContent,key:string,depth=0):ReactNode{
 if(depth>30)return null;
 if(node.type==='text'){
  let child:ReactNode=node.text||'';
  for(const [index,mark]of(node.marks||[]).entries()){
   const tag=({bold:'strong',italic:'em',underline:'u',strike:'s',code:'code',highlight:'mark',subscript:'sub',superscript:'sup'} as Record<string,string>)[mark.type];
   if(tag)child=createElement(tag,{key:`${key}-m${index}`},child);
   else if(mark.type==='link'&&typeof mark.attrs?.href==='string'&&safeLink(mark.attrs.href))child=createElement('a',{key:`${key}-m${index}`,href:mark.attrs.href,target:'_blank',rel:'noopener noreferrer'},child);
  }
  return createElement('span',{key},child);
 }
 const children=node.content?.map((child,index)=>renderNode(child,`${key}-${index}`,depth+1));
 if(node.type==='hardBreak')return createElement('br',{key});
 if(node.type==='horizontalRule')return createElement('hr',{key});
 if(node.type==='equation')return createElement('code',{key},String(node.attrs?.latex||''));
 if(node.type==='chart')return createElement('p',{key},String(node.attrs?.data?.title||'Chart'));
 if(node.type==='image')return createElement('p',{key},String(node.attrs?.alt||'Image'));
 if(node.type==='table')return createElement('table',{key},createElement('tbody',null,children));
 if(node.type==='codeBlock')return createElement('pre',{key},createElement('code',null,children));
 const tags:Record<string,string>={paragraph:'p',bulletList:'ul',orderedList:'ol',listItem:'li',taskList:'ul',taskItem:'li',blockquote:'blockquote',tableRow:'tr',tableHeader:'th',tableCell:'td'};
 const tag=node.type==='heading'?`h${Math.max(1,Math.min(6,Number(node.attrs?.level)||2))}`:tags[node.type||'']||'div';
 return createElement(tag,{key,...(node.type==='orderedList'&&Number.isSafeInteger(node.attrs?.start)?{start:node.attrs!.start}:{})},children);
}

export function AIRichContent({blocks}:{blocks:JSONContent[]}){
 return <div className="ai-rich-content">{blocks.map((node,index)=>renderNode(node,String(index)))}</div>;
}
