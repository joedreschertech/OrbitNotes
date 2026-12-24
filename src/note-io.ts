import {type Note,extractText} from './vault';
import {isChartData,normalizeChartData} from './chart-model';
type N = {type?:string;text?:string;attrs?:Record<string,unknown>;marks?:{type:string;attrs?:Record<string,unknown>}[];content?:N[]};
export function markdown(content:object):string {
 const inline=(n:N):string=>{let t=n.text||'';for(const m of n.marks||[]) {if(m.type==='bold')t=`**${t}**`;if(m.type==='italic')t=`*${t}*`;if(m.type==='code')t='`'+t+'`';if(m.type==='strike')t=`~~${t}~~`;if(m.type==='link')t=`[${t}](${m.attrs?.href})`;}return t;};
 const render=(n:N,depth=0):string=>{
   if(n.type==='chart'&&isChartData(n.attrs?.data))return '```joenotes-chart\n'+JSON.stringify(normalizeChartData(n.attrs.data)).replace(/`/g,'\\u0060')+'\n```';
   const children=(n.content||[]).map(c=>render(c,depth)).join(n.type==='doc'?'\n\n':'');
   switch(n.type){case'text':return inline(n);case'heading':return '#'.repeat(Number(n.attrs?.level)||2)+' '+children;case'horizontalRule':return '---';case'hardBreak':return '\n';case'equation':return (n.attrs?.display?'$$':'$')+String(n.attrs?.latex||'')+(n.attrs?.display?'$$':'$');case'image':return '!['+String(n.attrs?.alt||'Image')+']('+String(n.attrs?.src||'')+')';case'codeBlock':return '```'+(n.attrs?.language||'')+'\n'+extractText(n)+'\n```';case'blockquote':return children.split('\n').map(s=>'> '+s).join('\n');case'bulletList':case'orderedList':case'taskList':return(n.content||[]).map((c,i)=>'  '.repeat(depth)+(n.type==='orderedList'?`${i+1}. `:n.type==='taskList'?`- [${c.attrs?.checked?'x':' '}] `:'- ')+(c.content||[]).map(x=>render(x,depth+1)).join('\n')).join('\n');case'table':return(n.content||[]).map((r,i)=>'| '+(r.content||[]).map(c=>render(c)).join(' | ')+' |'+(i===0?'\n| '+(r.content||[]).map(()=>'---').join(' | ')+' |':'')).join('\n');default:return children;}
 };return render(content as N)+'\n';
}
export function parseMarkdown(raw:string):object {
 const p=(s:string)=>{
  const children:object[]=[];let cursor=0;
  for(const match of s.matchAll(/(?<!\\)\$(?!\$|\s)([^$\n]+?)(?<!\s)(?<!\\)\$(?!\$)/g)){
   if(match.index!>cursor)children.push({type:'text',text:s.slice(cursor,match.index)});
   children.push({type:'equation',attrs:{latex:match[1],display:false}});cursor=match.index!+match[0].length;
  }
  if(cursor<s.length)children.push({type:'text',text:s.slice(cursor)});
  return{type:'paragraph',...(children.length?{content:children}:{})};
 };
 const lines=raw.replace(/\r/g,'').split('\n');const content:object[]=[];
 for(let i=0;i<lines.length;i++){
  const s=lines[i];if(!s.trim())continue;
  if(s.startsWith('```')){
   const lang=s.slice(3).trim();const code:string[]=[];while(++i<lines.length&&!lines[i].startsWith('```'))code.push(lines[i]);
   if(lang==='joenotes-chart'){
    let data:unknown;try{data=JSON.parse(code.join('\n'));}catch{data=null;}
    if(isChartData(data)){content.push({type:'chart',attrs:{data:normalizeChartData(data)}});continue;}
   }
   content.push({type:'codeBlock',attrs:{language:lang},content:[{type:'text',text:code.join('\n')||' '}]});continue;
  }
  if(/^#{1,6} /.test(s)){const m=s.match(/^(#+) (.*)$/)!;content.push({type:'heading',attrs:{level:m[1].length},content:[{type:'text',text:m[2]||' '}]});continue;}
  if(/^\s*(---+|\*\*\*+)\s*$/.test(s)){content.push({type:'horizontalRule'});continue;}
  if(s.startsWith('$$')){let latex=s.slice(2);if(latex.endsWith('$$'))latex=latex.slice(0,-2);else{const extra:string[]=[latex];while(++i<lines.length&&!lines[i].includes('$$'))extra.push(lines[i]);if(i<lines.length)extra.push(lines[i].split('$$')[0]);latex=extra.join('\n');}content.push({type:'paragraph',content:[{type:'equation',attrs:{latex,display:true}}]});continue;}
  if(/^> /.test(s)){content.push({type:'blockquote',content:[p(s.slice(2))]});continue;}
  const list=s.match(/^\s*(?:[-*+] |\d+\. )(.*)$/);if(list){const task=list[1].match(/^\[([ xX])\] (.*)$/);const type=task?'taskList':/^\s*\d+/.test(s)?'orderedList':'bulletList';const item={type:task?'taskItem':'listItem',...(task?{attrs:{checked:task[1].toLowerCase()==='x'}}:{}),content:[p(task?task[2]:list[1])]};const prev=content[content.length-1] as {type?:string;content?:object[]};if(prev?.type===type)content[content.length-1]={...prev,content:[...(prev.content||[]),item]};else content.push({type,content:[item]});continue;}
  content.push(p(s));
 }return{type:'doc',content:content.length?content:[p('')]};
}
export async function download(filename:string,value:string,type='application/json'):Promise<boolean>{
 if(window.joeDesktop){const result=await window.joeDesktop.download(filename,value);if(!result.ok)throw new Error(result.error||'Unable to export the file.');return !result.canceled;}
 const url=URL.createObjectURL(new Blob([value],{type}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return true;
}
export function exportMarkdown(note:Note){if(note.kind==='notebook')return Promise.reject(new Error('Export this notebook as PDF or an editable notebook backup to keep its handwriting.'));return download(note.title.replace(/[\\/:*?"<>|]/g,'_')+'.md','# '+note.title+'\n\n'+markdown(note.content),'text/markdown');}
