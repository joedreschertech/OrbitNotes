import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowUp,Check,History,Plus,Settings2,Sparkles,Square,Trash2,X} from 'lucide-react';
import type {JSONContent} from '@tiptap/core';
import type {Note} from './vault';
import {AI_EVENTS,type AIContext,type AIStatus} from './ai-types';
import {addChatMessage,chatTitle,createChat,readChatHistory,writeChatHistory,type AIChat,type ChatMessage} from './ai-history';
import './ai.css';
import {Confirm} from './Dialogs';
import {AIUsageRing} from './AIUsageRing';
import {AIRichContent,aiInsertionBlocks,parseAIProse} from './ai-rich-content';
import {AISelectionPreview} from './AISelectionPreview';
import {aiClient,isHostedAI} from './ai-client';
import {attachHandwriting,type HandwritingScope} from './handwriting-ai';
import {HandwritingAttachments} from './HandwritingAttachments';
import {isWorkspaceOrganization,requestsWorkspaceChange,limitWorkspaceIndex,type WorkspaceIndex,type WorkspaceProposal} from './workspace-assistant-context';
const shortcuts=[['Summarize','Summarize the context clearly and concisely.'],['Explain','Explain the context simply, with helpful examples.'],['Improve writing','Improve the writing while preserving its meaning.'],['Create table','Create a useful table from the context and insert it into the note.'],['Create chart','Create a connected scatter plot from the data in the context and insert it into the note.']] as const;
function SectionScope({title}:{title:unknown}){
 return typeof title==='string'&&title.trim()&&title.length<=200?<div className="ai-section-scope">Using: {title}</div>:null;
}
const workspaceChatId='joenotes:workspace';
const workspaceDocument={type:'doc',content:[{type:'paragraph'}]};
type PrepareWorkspace=(activePageId:string|null)=>{index:WorkspaceIndex;checkCurrent:()=>void;expectedUser?:string;preview:(actions:unknown)=>WorkspaceProposal};
export function AIControls({note,onClose,prepareWorkspace,historyScope}:{note?:Note;onClose:()=>void;prepareWorkspace:PrepareWorkspace;historyScope:string}){
 const notebook=note?.kind==='notebook';
 const scopeId=note?.id??workspaceChatId;
 const chatScopeId=note?.id??`${workspaceChatId}:${historyScope}`;
 const proposals=useRef(new Map<string,WorkspaceProposal>());
 const[context,setContext]=useState<AIContext|null>(null);const[prompt,setPrompt]=useState('');const[chats,setChats]=useState<AIChat[]>([]);const[activeId,setActiveId]=useState<string|null>(null);const[history,setHistory]=useState(false);
 const[historyReady,setHistoryReady]=useState(false);const[connectionRejected,setConnectionRejected]=useState(false);
 const[status,setStatus]=useState<AIStatus|null>(null);const[settings,setSettings]=useState(false);const[nvidia,setNvidia]=useState('');const[groq,setGroq]=useState('');
 const[message,setMessage]=useState('');const[busy,setBusy]=useState(false);const[pendingApply,setPendingApply]=useState<string|null>(null);const[deleteId,setDeleteId]=useState<string|null>(null);
 const[inkScope,setInkScope]=useState<HandwritingScope>('current'),[inkPages,setInkPages]=useState('');
 const request=useRef<string|null>(null);const sentPrompt=useRef('');const applyId=useRef<{id:string;chatId:string;messageId:string}|null>(null);const noteId=useRef(scopeId);noteId.current=scopeId;const currentContext=useRef(context);currentContext.current=context;const chatsRef=useRef(chats);chatsRef.current=chats;const ready=useRef(false);const saveQueue=useRef(Promise.resolve());
 const noteChats=chats.filter(chat=>chat.noteId===chatScopeId);const active=noteChats.find(chat=>chat.id===activeId);
 function updateChats(next:AIChat[]){chatsRef.current=next;setChats(next);if(ready.current)saveQueue.current=saveQueue.current.catch(()=>{}).then(()=>writeChatHistory(next)).catch(()=>setMessage('Unable to save chat history. Your notes are safe.'));}
 function saveChat(chat:AIChat){updateChats([chat,...chatsRef.current.filter(item=>item.id!==chat.id)]);}
 const loadStatus=()=>{void aiClient.status().then(setStatus).catch(error=>setMessage(error instanceof Error?error.message:'AI settings are unavailable. Try again shortly.'));};
 useEffect(()=>{loadStatus();let mounted=true;void readChatHistory().then(value=>{if(mounted){ready.current=true;setHistoryReady(true);chatsRef.current=value;setChats(value);}}).catch(()=>{if(mounted){ready.current=true;setHistoryReady(true);setMessage('Unable to load chat history.');}});return()=>{mounted=false;};},[]);
 useEffect(()=>{
  const receive=(event:Event)=>{
   const value=(event as CustomEvent<AIContext>).detail;
   if(!value||value.noteId!==noteId.current)return;
   const previous=currentContext.current;
   currentContext.current=value;
   setContext(value);
   const incoming=value.handwriting;
   if(!incoming)return;
   const previousInk=previous?.noteId===value.noteId?previous.handwriting:undefined;
   if(incoming.pageId===previousInk?.pageId&&incoming.selectedStrokeIds.join()===previousInk.selectedStrokeIds.join())return;
   setInkScope(old=>incoming.selectedStrokeIds.length?'selection':old==='selection'?'current':old);
  };
  window.addEventListener(AI_EVENTS.context,receive);window.dispatchEvent(new CustomEvent(AI_EVENTS.requestContext));
  return()=>window.removeEventListener(AI_EVENTS.context,receive);
 },[]);
 useEffect(()=>{proposals.current.clear();currentContext.current=null;setContext(null);setInkScope('current');setInkPages('');setActiveId(null);setPrompt('');sentPrompt.current='';setMessage('');setBusy(false);setDeleteId(null);applyId.current=null;setPendingApply(null);if(request.current){const id=request.current;request.current=null;void aiClient.cancel(id);updateChats(chatsRef.current.map(chat=>({...chat,messages:chat.messages.filter(message=>message.id!==id)})));}window.dispatchEvent(new CustomEvent(AI_EVENTS.requestContext));},[scopeId]);
 useEffect(()=>()=>{if(request.current)void aiClient.cancel(request.current);},[]);
 useEffect(()=>{
  const applied=(event:Event)=>{const value=(event as CustomEvent<{id:string;ok:boolean;message?:string}>).detail;const pending=applyId.current;if(value.id!==pending?.id)return;applyId.current=null;setPendingApply(null);if(value.ok){updateChats(chatsRef.current.map(chat=>chat.id===pending.chatId?{...chat,messages:chat.messages.map(m=>m.id===pending.messageId?{...m,inserted:true}:m)}:chat));setMessage('Added to your note.');}else setMessage(value.message||'Unable to insert this response.');};
  window.addEventListener(AI_EVENTS.applied,applied);return()=>window.removeEventListener(AI_EVENTS.applied,applied);
 },[]);
 async function send(text:string){
  const clean=text.trim();if(!clean||request.current||!ready.current)return;
  window.dispatchEvent(new CustomEvent(AI_EVENTS.requestContext));
  const snapshot=currentContext.current?.noteId===scopeId?currentContext.current:{noteId:scopeId,content:(note?.content??workspaceDocument) as JSONContent};
  const workspace=prepareWorkspace(snapshot.handwriting?.pageId??null);
  const title=note?.title??'Workspace';
  const chat=active||createChat(chatScopeId,title);
  const prior=chat.messages.map(({role,content,result,workspaceApplied})=>({
   role,content:result?.workspaceActions?.length?content+(workspaceApplied?' [Workspace changes applied.]':' [Workspace changes awaiting approval.]'):content,
  }));
  const id=crypto.randomUUID();request.current=id;sentPrompt.current=clean;setBusy(true);setMessage('');setPrompt('');setHistory(false);setActiveId(chat.id);
  const pendingChat=addChatMessage(chat,{id,role:'user',content:clean});saveChat(pendingChat);
  try{
   workspace.checkCurrent();
   const handwriting=notebook&&note.notebook&&!isWorkspaceOrganization(clean)?await attachHandwriting(note.notebook,snapshot.handwriting?.pageId||note.notebook.pages[0].id,snapshot.handwriting?.selectedStrokeIds||[],inkScope,inkPages,clean):undefined;
   if(request.current!==id||noteId.current!==snapshot.noteId)return;
   workspace.checkCurrent();
   const result=await aiClient.request({requestId:id,prompt:clean,history:prior,note:{id:scopeId,title,content:snapshot.content},workspace:limitWorkspaceIndex(workspace.index,clean),...(snapshot.selection?{selection:snapshot.selection}:{}),...(handwriting?{handwriting}:{})},workspace.expectedUser);
   if(request.current!==id||noteId.current!==snapshot.noteId)return;
   if(result.ok){
    setConnectionRejected(false);
    let answer:ChatMessage={id:crypto.randomUUID(),role:'assistant',content:result.reply,result,context:snapshot};
    const direct=requestsWorkspaceChange(clean);
    if(result.workspaceActions?.length){
     try{
      const proposal=workspace.preview(result.workspaceActions);
      if(direct){
       await proposal.apply();
       answer={...answer,content:'Workspace updated.',workspaceApplied:true,workspaceReceipt:proposal.changes};
       setMessage('Workspace updated.');
      }else{
       proposals.current.set(answer.id,proposal);
       answer={...answer,content:'Review these workspace changes.'};
      }
     }catch(error){
      const detail=error instanceof Error?error.message:'Try sending the request again.';
      answer={...answer,result:undefined,content:detail};
     }
    }else if(direct){
     answer={...answer,content:result.workspaceClarification?result.reply:'No workspace changes were applied. Try naming the item and where it should go.'};
    }
    saveChat(addChatMessage(pendingChat,answer));
    if(note&&!notebook&&!direct&&!result.workspaceActions?.length&&result.placement!=='reply'&&result.blocks?.length)insert(answer,pendingChat.id,result.placement);
   }else{if(result.failureReasons?.includes('authentication'))setConnectionRejected(true);saveChat(chat);setPrompt(value=>value||clean);setMessage(result.message||'AI is temporarily busy. Your note is safe; try again shortly.');}
  }catch(error){if(request.current===id){saveChat(chat);setPrompt(value=>value||clean);setMessage(error instanceof Error?error.message:'AI is temporarily busy. Try again shortly.');}}
  finally{if(request.current===id){request.current=null;setBusy(false);}}
 }
 async function applyWorkspace(answer:ChatMessage,chatId:string){
  const proposal=proposals.current.get(answer.id);
  if(!proposal||answer.workspaceApplied)return;
  proposals.current.delete(answer.id);
  try{
   await proposal.apply();
   updateChats(chatsRef.current.map(chat=>chat.id===chatId?{...chat,messages:chat.messages.map(item=>item.id===answer.id?{...item,workspaceApplied:true,workspaceReceipt:proposal.changes}:item)}:chat));
   setMessage('Workspace updated.');
  }catch(error){setMessage(error instanceof Error?error.message:'Unable to apply these changes.');}
 }
 function workspaceActions(answer:ChatMessage,chatId:string){
  if(!answer.result?.workspaceActions?.length)return null;
  if(answer.workspaceApplied)return <section className="ai-document-preview" aria-label="Applied workspace changes">
   {answer.workspaceReceipt?.length?<ul>{answer.workspaceReceipt.map((change,index)=><li key={index}>{change}</li>)}</ul>:<span><Check size={13}/>Workspace updated</span>}
  </section>;
  const proposal=proposals.current.get(answer.id);
  if(!proposal)return <p className="ai-section-scope">Send the request again to review these changes.</p>;
  return <section className="ai-document-preview" aria-label="Proposed workspace changes">
   <ul>{proposal.changes.map((change,index)=><li key={index}>{change}</li>)}</ul>
   <button className="secondary-button" disabled={busy} onClick={()=>applyWorkspace(answer,chatId)}>Apply changes</button>
  </section>;
 }
 function insert(answer:ChatMessage,chatId:string,placement:'append'|'replaceSelection'){
  if(notebook||answer.inserted||!answer.result||!chatsRef.current.some(chat=>chat.id===chatId&&chat.noteId===noteId.current))return;
  const snapshot=answer.context||(currentContext.current?.noteId===note?.id?currentContext.current:null);if(!snapshot){setMessage('Open the original note before inserting this response.');return;}
  const blocks=aiInsertionBlocks(answer.result);
  const id=crypto.randomUUID();applyId.current={id,chatId,messageId:answer.id};setPendingApply(id);
  window.dispatchEvent(new CustomEvent(AI_EVENTS.apply,{detail:{id,context:snapshot,blocks,placement}}));
 }
 function stop(){if(request.current){void aiClient.cancel(request.current);const id=request.current;updateChats(chatsRef.current.map(chat=>({...chat,messages:chat.messages.filter(m=>m.id!==id)})));}request.current=null;setBusy(false);setPrompt(value=>value||sentPrompt.current);setMessage('Stopped.');}
 function newChat(){if(busy)stop();setActiveId(null);setPrompt('');setMessage('');setHistory(false);}
 function resume(chat:AIChat){if(chat.noteId!==chatScopeId)return;if(busy)stop();setActiveId(chat.id);setHistory(false);setPrompt('');setMessage('');}
 async function configure(){
  if(!window.joeDesktop?.configureAI)return;
  setMessage('');try{const result=await window.joeDesktop.configureAI({...(nvidia.trim()?{nvidia:nvidia.trim()}:{}),...(groq.trim()?{groq:groq.trim()}:{})});if(result.ok){setNvidia('');setGroq('');setConnectionRejected(false);setSettings(false);loadStatus();setMessage('AI providers connected.');}else setMessage(result.message||'Unable to save AI settings.');}catch{setMessage('Unable to save AI settings. Please try again.');}
 }
 const selected=context&&context.noteId===note?.id?context.selection:undefined;const selectionLabel=`Selected ${selected?.kind||'text'}`;
 return <aside className="ai-pane" aria-label="AI assistant">
  <header className="ai-header"><span><Sparkles size={15}/>Assistant<AIUsageRing/></span><div><button className="icon-button" aria-label="Chat history" aria-pressed={history} onClick={()=>{setHistory(!history);setSettings(false);}}><History size={15}/></button><button className="icon-button" aria-label="AI settings" onClick={()=>{setSettings(!settings);setHistory(false);}}><Settings2 size={15}/></button><button className="icon-button" aria-label="Close AI assistant" onClick={onClose}><X size={16}/></button></div></header>
  {settings?isHostedAI()?<div className="ai-settings"><h3>Hosted assistant</h3><p>{connectionRejected?'The server’s AI credentials were rejected.':status?.available?'AI providers are configured.':'Sign in to Supabase in Settings to use the assistant.'}</p><p>Your active note or selection, conversation, and workspace titles are sent when you ask. Provider connections are managed on the server.</p><button className="secondary-button" onClick={loadStatus}>Check connection</button></div>:<form className="ai-settings" onSubmit={event=>{event.preventDefault();void configure();}}><h3>AI providers</h3><p>Connect either provider. OrbitNotes automatically tries another available model when one is busy.</p><label>NVIDIA API key<input type="password" autoComplete="off" value={nvidia} onChange={e=>setNvidia(e.target.value)} placeholder={status?.providers.nvidia?'Connected — enter to replace':'Enter API key'}/></label><label>Groq API key<input type="password" autoComplete="off" value={groq} onChange={e=>setGroq(e.target.value)} placeholder={status?.providers.groq?'Connected — enter to replace':'Enter API key'}/></label><button type="submit" className="secondary-button" disabled={!nvidia.trim()&&!groq.trim()}>Save connections</button><p>Keys stay on this Mac. Your active note or selection, conversation, and workspace titles are sent when you ask.</p></form>:history?<div className="ai-scroll ai-history"><div className="ai-history-heading"><h3>Chat history</h3><button className="secondary-button" onClick={newChat}><Plus size={13}/>New chat</button></div>{noteChats.length?noteChats.map(chat=><div className="ai-history-row" key={chat.id}><button aria-label={`Resume chat: ${chatTitle(chat)}`} onClick={()=>resume(chat)}><strong>{chatTitle(chat)}</strong><span>{chat.noteTitle} · {new Date(chat.updatedAt).toLocaleDateString()}</span></button><button className="icon-button" aria-label={`Delete chat: ${chatTitle(chat)}`} onClick={()=>setDeleteId(chat.id)}><Trash2 size={13}/></button></div>):<p>No conversations yet.</p>}<button className="ai-back" onClick={()=>setHistory(false)}><ArrowLeft size={13}/>Back to assistant</button></div>:<>
   <div className="ai-scroll"><div className="ai-intro"><Sparkles size={21}/><h3>A little help with your thinking.</h3><p>{notebook?'Ask about selected handwriting or notebook pages. Their images are attached when you send a message. Check the response against your writing if a symbol is unclear.':'Ask a question, write a note, or organize your notes, notebooks, and folders.'}</p></div>
   {notebook&&note.notebook&&<HandwritingAttachments pageNumber={Math.max(0,note.notebook.pages.findIndex(page=>page.id===context?.handwriting?.pageId))+1} pageCount={note.notebook.pages.length} selectedCount={context?.handwriting?.selectedStrokeIds.length||0} scope={inkScope} onScope={setInkScope} pages={inkPages} onPages={setInkPages}/>}
   {selected&&<div className="ai-selection"><span>{selectionLabel}</span><button className="icon-button" aria-label="Clear selected context" onClick={()=>window.dispatchEvent(new CustomEvent(AI_EVENTS.requestContext,{detail:{clear:true}}))}><X size={12}/></button><AISelectionPreview selection={selected}/></div>}
   <div className="ai-shortcuts">{!notebook&&shortcuts.map(([label,text])=><button key={label} disabled={busy||!note||!historyReady} onClick={()=>void send(text)}>{label}</button>)}{active&&<button onClick={newChat}>New chat</button>}</div>
   {active?.messages.map(answer=>answer.role==='user'?<div className="ai-user-message" key={answer.id}>{answer.content}</div>:<article className="ai-answer" key={answer.id}>{answer.result?.ok&&<SectionScope title={answer.result.scope?.title}/>}<div className="ai-reply"><AIRichContent blocks={parseAIProse(answer.content)}/></div>{answer.result?.ok&&!!answer.result.blocks?.length&&<div className="ai-document-preview" aria-label="Formatted note content"><AIRichContent blocks={aiInsertionBlocks(answer.result)}/></div>}{workspaceActions(answer,active.id)}{note&&!notebook&&!answer.result?.workspaceActions?.length&&<div className="ai-answer-actions">{answer.inserted?<span><Check size={13}/>Added to note</span>:<><button className="secondary-button" disabled={!!pendingApply} onClick={()=>insert(answer,active.id,'append')}>Insert into note</button>{answer.context?.selection&&<button className="secondary-button" disabled={!!pendingApply} onClick={()=>insert(answer,active.id,'replaceSelection')}>Replace selected {answer.context.selection.kind||'text'}</button>}</>}</div>}</article>)}
   {busy&&<div className="ai-thinking" role="status"><span/>Thinking…</div>}
   </div>
   <form className="ai-composer" onSubmit={event=>{event.preventDefault();void send(prompt);}}><textarea aria-label="Ask AI" placeholder="Ask about your notes or workspace…" value={prompt} onChange={e=>setPrompt(e.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();void send(prompt);}}}/><div><span>{connectionRejected?'AI connection needs attention':status?.available?'Providers configured':'Your writing, with a little help'}</span>{busy?<button key="stop" type="button" className="ai-send" aria-label="Stop AI response" onClick={event=>{event.preventDefault();stop();}}><Square size={13}/></button>:<button key="send" type="submit" className="ai-send" aria-label="Send to AI" disabled={!prompt.trim()||!historyReady}><ArrowUp size={16}/></button>}</div></form>
  </>}
  <Confirm open={!!deleteId} title="Delete conversation?" description="This removes the conversation from this device. Your notes stay unchanged." onClose={()=>setDeleteId(null)} onConfirm={()=>{if(activeId===deleteId){if(busy)stop();setActiveId(null);}updateChats(chatsRef.current.filter(chat=>chat.id!==deleteId));setDeleteId(null);}}/>
  {message&&<p className="ai-message" role="status">{message}</p>}
 </aside>;
}
