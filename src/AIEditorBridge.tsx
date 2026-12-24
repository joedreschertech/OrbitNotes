import {useEffect} from 'react';
import type {Editor,JSONContent} from '@tiptap/core';
import {closeHistory} from '@tiptap/pm/history';
import {CellSelection} from '@tiptap/pm/tables';
import {NodeSelection} from '@tiptap/pm/state';
import {AI_EVENTS,type AIApply,type AIContext,type AISelection} from './ai-types';
import {extractText,sanitizeDocument} from './vault';

/** Promote cell selections to their owning table, preserving row order and spans. */
function selectedTable(editor:Editor){
 const selection=editor.state.selection;
 const anchor=selection instanceof CellSelection?selection.$anchorCell:selection.$from;
 for(let depth=anchor.depth;depth>0;depth--){
  if(anchor.node(depth).type.name!=='table')continue;
  const from=anchor.before(depth),to=anchor.after(depth);
  if(selection instanceof CellSelection)return{node:anchor.node(depth),from,to};
  if(selection.to>=to)return undefined;
  const cellPosition=(position:typeof anchor)=>{
   for(let level=position.depth;level>depth;level--)if(['tableCell','tableHeader'].includes(position.node(level).type.name))return position.before(level);
   return undefined;
  };
  const first=cellPosition(selection.$from),last=cellPosition(selection.$to);
  if(first!==undefined&&last!==undefined&&first!==last)return{node:anchor.node(depth),from,to};
  return undefined;
 }
 return undefined;
}
function selectionText(content:JSONContent[]){
 return content.map(node=>{
  if(node.type==='image')return String(node.attrs?.alt||'Image');
  if(node.type==='table')return(node.content||[]).map(row=>(row.content||[]).map(cell=>extractText(cell)).join('\t')).join('\n');
  return extractText(node);
 }).filter(Boolean).join('\n');
}

/** Keeps editor selection while the assistant owns focus, and rejects stale edits. */
export function AIEditorBridge({editor,noteId}:{editor:Editor|null;noteId:string}){
 useEffect(()=>{
  if(!editor)return;
  let retained:AISelection|undefined;
  const publish=(selectionChanged=false)=>{
   if(editor.isDestroyed)return;
   const selection=editor.state.selection;const {from,to,empty}=selection;
   if(editor.isFocused||(selectionChanged&&!empty)){
    if(empty)retained=undefined;
    else{
     let content=editor.state.doc.slice(from,to).content.toJSON() as JSONContent[];
     let range={from,to};
     const table=selectedTable(editor);
     if(table){content=[table.node.toJSON()];range={from:table.from,to:table.to};}
     else if(selection instanceof NodeSelection)content=[selection.node.toJSON()];
     const types=new Set<string>();const collect=(node:JSONContent)=>{if(node.type!=='doc'&&node.type!=='paragraph'&&node.type!=='text')types.add(node.type||'');node.content?.forEach(collect);};content.forEach(collect);
     const kind:AISelection['kind']=types.has('table')?'table':types.has('chart')?'chart':types.has('equation')?'equation':types.has('image')?'image':[...types].some(t=>/List$/.test(t))?'list':types.size?'content':'text';
     const details=selectionText(content);
     const text=details||editor.state.doc.textBetween(from,to,'\n')||`Selected ${kind}`;
     retained={...range,text,content,kind};
    }
   }
   window.dispatchEvent(new CustomEvent<AIContext>(AI_EVENTS.context,{detail:{noteId,content:editor.getJSON(),selection:retained}}));
  };
  const update=()=>{retained=undefined;publish();};
  const clear=(event:Event)=>{if((event as CustomEvent).detail?.clear)retained=undefined;publish();};
  const apply=(event:Event)=>{
   const action=(event as CustomEvent<AIApply>).detail;
   if(action?.context.noteId!==noteId)return;
   const respond=(ok:boolean,message?:string)=>window.dispatchEvent(new CustomEvent(AI_EVENTS.applied,{detail:{id:action.id,ok,message}}));
   if(JSON.stringify(action.context.content)!==JSON.stringify(editor.getJSON())){respond(false,'The note changed. Ask again before inserting this response.');return;}
   try{
    if(!Array.isArray(action.blocks)||!action.blocks.length)throw new Error('There is no content to insert.');
    const clean=sanitizeDocument({type:'doc',content:action.blocks}) as JSONContent;
    // Never silently turn unsupported or invalid generated content into a blank note.
    const expected=action.blocks.filter(n=>n.type!=='text').map(n=>n.type);
    if(!clean.content?.length||clean.content.some((n,i)=>n.type!==expected[i]))throw new Error('This response contains unsupported content. Please try again.');
    const nodes=editor.schema.nodeFromJSON(clean);nodes.check();
    const selection=action.context.selection;
    if(action.placement==='replaceSelection'&&!selection)throw new Error('Select text before replacing it.');
    const at=action.placement==='replaceSelection'?{from:selection!.from,to:selection!.to}:editor.state.doc.content.size;
    editor.view.dispatch(closeHistory(editor.state.tr));
    if(!editor.chain().focus().insertContentAt(at,clean.content).run())throw new Error('Unable to insert this response.');
    editor.view.dispatch(closeHistory(editor.state.tr));
    respond(true);
   }catch(error){respond(false,error instanceof Error?error.message:'Unable to insert this response.');}
  };
  const selectionUpdate=()=>publish(true);
  const focus=()=>publish();
  editor.on('selectionUpdate',selectionUpdate);editor.on('update',update);editor.on('focus',focus);
  window.addEventListener(AI_EVENTS.requestContext,clear);window.addEventListener(AI_EVENTS.apply,apply);publish();
  return()=>{editor.off('selectionUpdate',selectionUpdate);editor.off('update',update);editor.off('focus',focus);window.removeEventListener(AI_EVENTS.requestContext,clear);window.removeEventListener(AI_EVENTS.apply,apply);};
 },[editor,noteId]);
 return null;
}
