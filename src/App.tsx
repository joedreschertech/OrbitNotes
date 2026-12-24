import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Check,ChevronRight,FileText,PanelLeftClose,PanelLeftOpen,PanelRightClose,PanelRightOpen,Star,MoreHorizontal,Maximize2,Minimize2,Plus,NotebookPen,Download,Upload,Sun,Moon,Keyboard,SlidersHorizontal,Trash2,Folder,Search} from 'lucide-react';
import {NoteEditor} from './NoteEditor';
import {NotebookEditor} from './NotebookEditor';
import {SheetEditor,type SheetEditorHandle} from './SheetEditor';
import {addEmbeddedSheet,deleteEmbeddedSheet,updateEmbeddedSheet,type EmbeddedSheet} from './sheets-model';
import type {Notebook} from './handwriting/types';
import {Sidebar} from './Sidebar';
import {AIControls} from './AIControls';
import {applyWorkspaceActions} from './assistant-workspace';
import {buildWorkspaceIndex,type WorkspaceProposal} from './workspace-assistant-context';
import {FolderOverview} from './FolderOverview';
import {NoteIcon,NoteIconPicker} from './NoteIcon';
import {DEFAULT_NOTE_ICON,DEFAULT_NOTE_COLOR,isNoteIcon,isNoteColor,type NoteIconId,type NoteColorId} from './note-identity';
import {folderTrail} from './folder-overview';
import {Modal,Confirm} from './Dialogs';
import {createFolder,createNote,createNotebookNote,duplicateNote,deleteFolder,deleteNote,updateNote,updateNotebookSnapshot,moveFolder,normalizeVault,serializeVault,extractText,type Vault,exportNoteFilename} from './vault';
import {seed} from './seed';
import {download,exportMarkdown,parseMarkdown} from './note-io';
import {isDesktop,loadLocalVault,persistVault} from './desktop-bridge';
import {useNoteScroll} from './use-note-scroll';
import {useCloudWorkspace} from './cloud/useCloudWorkspace';
import {CloudSettings} from './cloud/CloudSettings';
import {backupWorkspace} from './workspace-backups';
import {createIdleVaultSaver} from './idle-vault-save';
import {WebUpdateNotice} from './WebUpdateNotice';
import {APP_RELEASE} from './pwa';
const shortcuts=[['---','Full-width horizontal line'],['->, <-, <->','Arrows: →, ←, ↔'],['# + Space','Heading (## and ### also work)'],['- + Space','Bullet list'],['1. + Space','Numbered list'],['[ ] + Space','Checklist'],['Tab / Shift + Tab','Indent / outdent a bullet'],['Backspace at start of a bullet','Move it back to the left'],['x + Space','Standalone x becomes ×'],['Right-click anywhere in the note','Insert content or format text'],['**text**','Bold text'],['*text*','Italic text'],['> + Space','Quote'],['`text`','Inline code'],['``` + Space','Code block'],['[[Note title]]','Link to another note'],['/frac + Space','Inline fraction'],['/table + Space','Insert a table'],['/sheet + Space','Create a JoeCells sheet'],['/image + Space','Insert a local image'],['/todo + Space','Checklist'],['/date or /time + Space','Insert date or time'],['/math + Space','Insert an inline equation'],['/ (inside an equation)','Create a stacked fraction'],['^ / _ (inside an equation)','Powers / subscripts'],['Esc (inside an equation)','Return to your note'],['⌘ / Ctrl + B, I, U','Bold, italic, underline'],['⌘ / Ctrl + Z','Undo'],['⌘ / Ctrl + N','New note'],['⌘ / Ctrl + K','Search notes']];
export default function App(){
 const[vault,setVaultState]=useState<Vault>(seed);const vaultRef=useRef(vault);
 const replacingRef=useRef(false),workspaceGeneration=useRef(0);const[replacing,setReplacing]=useState(false);
 const setVault=(change:Vault|((value:Vault)=>Vault))=>{if(replacingRef.current)return;const next=typeof change==='function'?change(vaultRef.current):change;vaultRef.current=next;setVaultState(next);};
 const[localReady,setLocalReady]=useState(false),[loadError,setLoadError]=useState('');
 const[folder,setFolder]=useState<string|null>('personal');
 const[createKind,setCreateKind]=useState<'note'|'notebook'>('note');
 const[workspaceEpoch,setWorkspaceEpoch]=useState(0);
 const[sheetSession,setSheetSession]=useState<{noteId:string;id:string;generation:number}|null>(null);
 const[sheetVisible,setSheetVisible]=useState(false);
 const[sheetToDelete,setSheetToDelete]=useState<{noteId:string;id:string;title:string}|null>(null);
 function requestSheetDeletion(noteId:string,id:string){
  const sheet=vaultRef.current.notes.find(item=>item.id===noteId)?.embeddedSheets?.find(item=>item.id===id);
  if(sheet)setSheetToDelete({noteId,id,title:sheet.title});
 }
 function confirmSheetDeletion(){
  if(!sheetToDelete||replacingRef.current)return;
  const {noteId,id}=sheetToDelete;
  if(sheetSession?.noteId===noteId&&sheetSession.id===id){
   setSheetVisible(false);setSheetSession(null);
  }
  const next=deleteEmbeddedSheet(vaultRef.current,noteId,id);
  setVault(next);
  void saver.current!.saveNow(next);
  setSheetToDelete(null);
 }

 const sheetEditor=useRef<SheetEditorHandle>(null),sheetNavigation=useRef(false);
 const [sheetTransition,setSheetTransition]=useState(false);
 const activeSheet=sheetSession?vault.notes.find(item=>item.id===sheetSession.noteId)?.embeddedSheets?.find(item=>item.id===sheetSession.id):undefined;
 async function leaveSheet(action:()=>void){
  if(sheetNavigation.current)return;
  sheetNavigation.current=true;setSheetTransition(true);
  try{await sheetEditor.current?.flush();setSheetVisible(false);action();}
  catch(error){setSaveError(error instanceof Error?error.message:'Your sheet could not be saved.');}
  finally{sheetNavigation.current=false;setSheetTransition(false);}
 }
 function openSheet(noteId:string,id:string){
  if(!vaultRef.current.notes.find(item=>item.id===noteId)?.embeddedSheets?.some(item=>item.id===id))return;
  void leaveSheet(()=>{
   setSheetSession({noteId,id,generation:workspaceGeneration.current});setSheetVisible(true);
   setVault(v=>({...v,activeNoteId:noteId}));setView('note');
  });
 }
 async function saveSheet(sheet:EmbeddedSheet,previewOnly=false){
  if(!sheetSession||sheetSession.generation!==workspaceGeneration.current||replacingRef.current)throw new Error('This workspace has closed. Reopen the sheet from its note.');
  const prior=vaultRef.current.notes.find(note=>note.id===sheetSession.noteId)?.embeddedSheets?.find(item=>item.id===sheet.id);
  if(previewOnly&&JSON.stringify(prior?.previews)===JSON.stringify(sheet.previews))return;
  const next=updateEmbeddedSheet(vaultRef.current,sheetSession.noteId,sheet.id,previewOnly?{previews:sheet.previews}:{data:sheet.data});
  setVault(next);
  if(previewOnly)saver.current!.schedule(next);
  else await saver.current!.saveNow(next,true);
 }
 function renameSheet(title:string){
  if(!sheetSession||!title.trim())return;
  try{setVault(v=>updateEmbeddedSheet(v,sheetSession.noteId,sheetSession.id,{title}));}
  catch(error){setSaveError(error instanceof Error?error.message:'Unable to rename the sheet.');}
 }

 const[modal,setModal]=useState<'note'|'folder'|'settings'|'help'|'options'|'folder-options'|'rename-note'|'note-details'|null>(null);
 const[identity,setIdentity]=useState<{icon:NoteIconId;iconColor:NoteColorId}>({icon:DEFAULT_NOTE_ICON,iconColor:DEFAULT_NOTE_COLOR});
 const[detailFolder,setDetailFolder]=useState<string|null>(null);
 const[view,setView]=useState<'note'|'folder'>('note');const[actionNoteId,setActionNoteId]=useState<string|null>(null);
 const[name,setName]=useState('');const[error,setError]=useState('');const[saveError,setSaveError]=useState('');const[notice,setNotice]=useState('');
 const notebookSave=useRef<Vault|null>(null);
 const saver=useRef<ReturnType<typeof createIdleVaultSaver>|null>(null);
 if(!saver.current)saver.current=createIdleVaultSaver(persistVault,cause=>setSaveError(cause instanceof Error?cause.message:'Unable to save. Download a backup before closing this window.'),()=>setSaveError(''),1000,()=>vaultRef.current);
 const[sidebar,setSidebar]=useState(()=>window.matchMedia('(min-width: 641px)').matches);const[outline,setOutline]=useState(false);const[focus,setFocus]=useState(false);const[showToolbar,setShowToolbar]=useState(false);
 const[theme,setTheme]=useState(()=>localStorage.getItem('joenotes.theme')||'dark');
 const[font,setFont]=useState(()=>localStorage.getItem('joenotes.font')||'sans');const[menuFolder,setMenuFolder]=useState<string|null>(null);
 const[confirm,setConfirm]=useState<'note'|'folder'|null>(null);const[pendingImport,setPendingImport]=useState<Vault|null>(null);
 const[recent,setRecent]=useState<string[]>(['welcome']);const fileInput=useRef<HTMLInputElement>(null);
 const note=vault.notes.find(n=>n.id===vault.activeNoteId);const[title,setTitle]=useState(note?.title||'');
 const[editingNotebookTitle,setEditingNotebookTitle]=useState(false);
 const cloud=useCloudWorkspace({vault,localReady,onRemote:replaceWorkspace,beforeSignOut:async()=>{
  if(!localReady||replacingRef.current)throw new Error('Wait for the workspace to finish opening before signing out.');
  await sheetEditor.current?.flush();
  await saver.current!.saveNow(vaultRef.current,true);
 }});
 const renderGeneration=workspaceEpoch;
 const titleInput=useRef<HTMLTextAreaElement>(null);const[toolbarHost,setToolbarHost]=useState<HTMLDivElement|null>(null);
 useLayoutEffect(()=>{const field=titleInput.current;if(!field)return;const resize=()=>{field.style.height='0px';field.style.height=`${field.scrollHeight}px`;};resize();const observer=new ResizeObserver(resize);observer.observe(field.parentElement!);document.fonts.ready.then(resize);return()=>observer.disconnect();},[title,note?.id,view,editingNotebookTitle]);
 useEffect(()=>{setTitle(note?.title||'');},[note?.id,note?.title]);
 useEffect(()=>{setEditingNotebookTitle(false);},[note?.id,view]);
 useEffect(()=>{if(editingNotebookTitle){titleInput.current?.focus();titleInput.current?.select();}},[editingNotebookTitle]);
 const requestNoteScroll=useNoteScroll(view==='note'&&note?.kind!=='notebook'?note?.id??null:null);
 useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('joenotes.theme',theme);},[theme]);
 useEffect(()=>{localStorage.setItem('joenotes.font',font);},[font]);
 useEffect(()=>{let active=true;void loadLocalVault().then(raw=>{if(!active)return;const loaded=raw?normalizeVault(raw):seed;setVault(loaded);setFolder(loaded.notes.find(note=>note.id===loaded.activeNoteId)?.folderId??null);setLocalReady(true);}).catch(cause=>{if(active)setLoadError(cause instanceof Error?cause.message:'Your workspace could not be opened.');});return()=>{active=false;};},[]);
 useEffect(()=>{if(!localReady||replacingRef.current||vault!==vaultRef.current||notebookSave.current===vault)return;saver.current!.schedule(vault);},[vault,localReady]);
 useEffect(()=>{const flush=()=>{void saver.current!.flush();};const hidden=()=>{if(document.visibilityState==='hidden')flush();};window.addEventListener('pagehide',flush);window.addEventListener('beforeunload',flush);document.addEventListener('visibilitychange',hidden);return()=>{window.removeEventListener('pagehide',flush);window.removeEventListener('beforeunload',flush);document.removeEventListener('visibilitychange',hidden);flush();};},[]);
 useEffect(()=>{const activity=(event:Event)=>saver.current!.setWriting(Boolean((event as CustomEvent<{active:boolean}>).detail?.active));window.addEventListener('joenotes-writing-activity',activity);return()=>window.removeEventListener('joenotes-writing-activity',activity);},[]);
 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),3500);return()=>clearTimeout(t);},[notice]);
 useEffect(()=>window.joeDesktop?.onNewNote?.(()=>open('note')),[]);
 function open(kind:typeof modal){if(sheetVisible&&kind==='note'){void leaveSheet(()=>{setName('');setError('');setCreateKind('note');setIdentity({icon:DEFAULT_NOTE_ICON,iconColor:DEFAULT_NOTE_COLOR});setModal('note');});return;}setName('');setError('');if(kind==='note'){setCreateKind('note');setIdentity({icon:DEFAULT_NOTE_ICON,iconColor:DEFAULT_NOTE_COLOR});}setModal(kind);}
 function newNotebook(){open('note');setCreateKind('notebook');setIdentity({icon:'notebook',iconColor:DEFAULT_NOTE_COLOR});}
 function select(id:string){if(sheetVisible){void leaveSheet(()=>{setView('note');setVault(v=>({...v,activeNoteId:id}));setFolder(vaultRef.current.notes.find(n=>n.id===id)?.folderId??null);});return;}const n=vault.notes.find(n=>n.id===id);if(!n)return;requestNoteScroll(id,view==='note'&&note?.id===id);setView('note');setVault(v=>({...v,activeNoteId:id}));setFolder(n.folderId);setRecent(r=>[...r.filter(x=>x!==id),id].slice(-5));}
 function selectFolder(id:string|null){void leaveSheet(()=>{setFolder(id);setView('folder');});}
 function folderOptions(id:string){setMenuFolder(id);setName(vault.folders.find(f=>f.id===id)?.name||'');setError('');setModal('folder-options');}
 function noteAction(id:string,action:string,destination?:string|null){
  const target=vault.notes.find(n=>n.id===id);if(!target)return;
  if(action==='Open'){select(id);return;}
  if(action==='Edit details'){setActionNoteId(id);setName(target.title);setDetailFolder(target.folderId);setIdentity({icon:target.icon??DEFAULT_NOTE_ICON,iconColor:target.iconColor??DEFAULT_NOTE_COLOR});setError('');setModal('note-details');return;}
  if(action==='Rename'){setActionNoteId(id);setName(target.title);setError('');setModal('rename-note');return;}
  if(action==='Add favorite'||action==='Remove favorite'){setVault(v=>updateNote(v,id,{starred:!target.starred}));return;}
  if(action==='Duplicate'){setVault(v=>duplicateNote(v,id));setFolder(target.folderId);setView('note');return;}
  if(action==='Move'){setVault(v=>updateNote(v,id,{folderId:destination??null}));if(note?.id===id&&view==='note')setFolder(destination??null);return;}
  if(action==='Export Markdown'){void exported(()=>exportMarkdown(target),'Markdown exported');return;}
  if(action==='Export note'){void exported(()=>download(exportNoteFilename(target.title),JSON.stringify(target)),'Note exported');return;}
  if(action==='Delete'){setActionNoteId(id);setConfirm('note');}
 }
 function folderAction(id:string,action:string,destination?:string|null){
  if(action==='Open folder'){selectFolder(id);return;}
  if(action==='New notebook'){setFolder(id);newNotebook();return;}
  if(action==='New note'||action==='New subfolder'){setFolder(id);open(action==='New note'?'note':'folder');return;}
  if(action==='Move'){try{setVault(v=>moveFolder(v,id,destination??null));}catch(err){setNotice((err as Error).message);}return;}
  if(action==='Rename'){folderOptions(id);return;}
  if(action==='Delete'){setMenuFolder(id);setConfirm('folder');}
 }
 useEffect(()=>{const handler=(e:KeyboardEvent)=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='n'){e.preventDefault();open('note');}if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setSidebar(true);setFocus(false);setTimeout(()=>document.querySelector<HTMLInputElement>('.sidebar-search input')?.focus(),0);}};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);},[]);
 function submit(){try{if(modal==='note'){const next=(createKind==='notebook'?createNotebookNote:createNote)(vaultRef.current,name,folder);setVault(updateNote(next,next.activeNoteId!,identity));setView('note');setNotice(createKind==='notebook'?'Notebook created':'Note created');}if(modal==='folder'){setVault(createFolder(vaultRef.current,name,folder));setNotice('Folder created');}if(modal==='rename-note'&&actionNoteId){setVault(updateNote(vaultRef.current,actionNoteId,{title:name}));setNotice('Renamed');}if(modal==='note-details'&&actionNoteId){setVault(updateNote(vaultRef.current,actionNoteId,{title:name,folderId:detailFolder,...identity}));if(note?.id===actionNoteId)setFolder(detailFolder);setNotice('Updated');}setModal(null);}catch(e){setError((e as Error).message);}}
 function saveContent(id:string,content:object,generation:number){if(replacingRef.current||generation!==workspaceGeneration.current)return;const next=updateNote(vaultRef.current,id,{content});setVault(next);saver.current!.schedule(next);}
 function saveNotebook(id:string,book:Notebook,generation:number){if(replacingRef.current||generation!==workspaceGeneration.current)throw new Error('This notebook session has closed. Reopen the current notebook before writing.');const next=updateNotebookSnapshot(vaultRef.current,id,book);notebookSave.current=next;setVault(next);saver.current!.schedule(next);}
 function prepareAssistantWorkspace(activePageId:string|null){
  const generation=workspaceGeneration.current;
  const cloudGuard=cloud.assistantGuard();
  const activeId=view==='note'?vaultRef.current.activeNoteId:null;
  const activeFolder=view==='note'?vaultRef.current.notes.find(item=>item.id===activeId)?.folderId??null:folder;
  const getIndex=()=>buildWorkspaceIndex(vaultRef.current,activeFolder,activeId,activePageId);
  const index=getIndex();
  const signature=JSON.stringify(index);
  const checkCurrent=()=>{
   if(!cloudGuard.isCurrent()||replacingRef.current||generation!==workspaceGeneration.current||signature!==JSON.stringify(getIndex())){
    throw new Error('The workspace structure changed. Send the request again to review the current layout.');
   }
  };
  return {index,checkCurrent,expectedUser:cloudGuard.user??'',preview(actions:unknown):WorkspaceProposal{
   checkCurrent();
   const {changes}=applyWorkspaceActions(vaultRef.current,actions);
   let applied=false;
   return {changes,async apply(){
    if(applied)throw new Error('These changes were already applied.');
    checkCurrent();
    const result=applyWorkspaceActions(vaultRef.current,actions);
    const activeNoteId=result.vault.activeNoteId;
    if(activeNoteId&&result.changedNotebookIds.includes(activeNoteId)){
     workspaceGeneration.current+=1;
     setWorkspaceEpoch(workspaceGeneration.current);
    }
    setVault(result.vault);
    if(view==='note')setFolder(result.vault.notes.find(item=>item.id===activeNoteId)?.folderId??null);
    applied=true;
    try{await saver.current!.saveNow(result.vault,true);}
    catch{throw new Error('The changes are visible in your workspace, but the local save failed.');}
   }};
  }};
 }
 async function replaceWorkspace(next:Vault,isCurrent:()=>boolean=()=>true){
  if(replacingRef.current)throw new Error('A workspace is already being opened. Please wait.');
  if(!isCurrent())throw new Error('The cloud account changed before the workspace could open.');
  await sheetEditor.current?.flush();
  const previous=vaultRef.current;
  setSheetVisible(false);setSheetSession(null);setSheetToDelete(null);
  replacingRef.current=true;setReplacing(true);
  workspaceGeneration.current+=1;
  try{
   await saver.current!.flush();saver.current!.cancelPending();
   await backupWorkspace(previous);
   if(!isCurrent())throw new Error('The cloud account changed. Your current workspace was kept.');
   // The editor is locked and its former bridge invalidated before durable replacement.
   await persistVault(next,{discardRecoveryOnFailure:true});
   if(!isCurrent()){
    await persistVault(previous,{discardRecoveryOnFailure:true});
    throw new Error('The cloud account changed while opening its workspace. Your previous local notes were restored.');
   }
   vaultRef.current=next;setVaultState(next);
   setFolder(next.notes.find(note=>note.id===next.activeNoteId)?.folderId??null);setView('note');setRecent([]);setSaveError('');
  }catch(cause){
   saver.current!.schedule(vaultRef.current);
   setSaveError(cause instanceof Error?cause.message:'The workspace could not be saved. Your current notes were kept.');
   throw cause;
  }finally{replacingRef.current=false;setReplacing(false);setWorkspaceEpoch(workspaceGeneration.current);}
 }
 async function restoreBackup(){
  if(!pendingImport)return;
  try{await replaceWorkspace(pendingImport);setPendingImport(null);setNotice('Workspace restored');}
  catch(cause){setError(cause instanceof Error?cause.message:'The backup could not be restored. Your current notes were kept.');}
 }
 async function exported(action:()=>Promise<boolean>,message:string){try{if(await action())setNotice(message);}catch(e){setError((e as Error).message);setModal('settings');}}
 function updateTitle(){if(!note)return;const clean=title.trim()||'Untitled';setTitle(clean);setVault(v=>updateNote(v,note.id,{title:clean}));}
 const path=(id:string|null):string[]=>{const f=vault.folders.find(f=>f.id===id);return f?[...path(f.parentId),f.name]:[];};
 function linkClick(e:React.MouseEvent){const a=(e.target as HTMLElement).closest('a');if(!a)return;const href=a.getAttribute('href')||'';if(href.startsWith('joenote:')){e.preventDefault();let t=href.slice(8);try{t=decodeURIComponent(t);}catch{setNotice('This note link has an invalid title.');return;}const found=vault.notes.find(n=>n.title.toLowerCase()===t.toLowerCase());if(found)select(found.id);else{setName(t);setError('');setModal('note');}}else if(/^https?:/i.test(href)){e.preventDefault();if(window.joeDesktop?.openExternal){void window.joeDesktop.openExternal(href).then(r=>{if(!r.ok)setNotice(r.error||'Unable to open link.');});}else window.open(href,'_blank','noopener,noreferrer');}}
 async function importFiles(files:FileList|null){if(!files)return;setError('');try{for(const file of Array.from(files)){if(file.size>128*1024*1024)throw new Error('Please use files smaller than 128 MB.');const raw=await file.text();let parsed:unknown;try{parsed=JSON.parse(raw);}catch{parsed=null;}if(parsed&&typeof parsed==='object'&&('version' in parsed||'content' in parsed)){const data=parsed as Record<string,any>;if(data.version===1&&Array.isArray(data.notes)&&Array.isArray(data.folders)){const restored=normalizeVault(data);if(restored.notes.length!==data.notes.length||restored.folders.length!==data.folders.length)throw new Error('This backup contains invalid records. Your current notes were preserved.');setPendingImport(restored);setModal('settings');}else if(data.version===1&&Array.isArray(data.pages)){await replaceWorkspace((()=>{const next=createNotebookNote(vaultRef.current,String(data.title||'Imported notebook').slice(0,200),folder);return updateNote(next,next.activeNoteId!,{notebook:data as unknown as Notebook});})());setNotice('Notebook imported');}else if(data.title&&data.content){await replaceWorkspace((()=>{const next=(data.kind==='notebook'?createNotebookNote:createNote)(vaultRef.current,String(data.title),folder);return updateNote(next,next.activeNoteId!,{content:data.content,...(data.embeddedSheets!==undefined?{embeddedSheets:data.embeddedSheets}:{}),...(data.kind==='notebook'?{notebook:data.notebook}:{}),...(isNoteIcon(data.icon)?{icon:data.icon}:{}),...(isNoteColor(data.iconColor)?{iconColor:data.iconColor}:{})});})());setNotice('Note imported');}else throw new Error('This is not a OrbitNotes backup or note.');}else{if(/\.json$/i.test(file.name))throw new Error('This file is not a valid OrbitNotes backup or note.');await replaceWorkspace((()=>{const next=createNote(vaultRef.current,file.name.replace(/\.(md|txt)$/i,''),folder);return updateNote(next,next.activeNoteId!,{content:parseMarkdown(raw)});})());setNotice('Notes imported');}}}catch(e){setError((e as Error).message);setModal('settings');}if(fileInput.current)fileInput.current.value='';}
 const body=note?extractText(note.content):'';const words=body.trim()?body.trim().split(/\s+/).length:0;
 if(loadError)return <main className="empty-page"><h1>Your workspace needs recovery.</h1><p role="alert">{loadError}</p><p>The saved workspace has been preserved.</p></main>;
 if(!localReady)return <main className="empty-page" role="status">Opening OrbitNotes…</main>;
 return <><div inert={replacing} aria-busy={replacing} className={`app ${isDesktop()?'desktop':''} ${sheetVisible?'sheet-mode':''} ${focus?'focus-mode':''} ${!sidebar?'hide-sidebar':''} ${!outline?'hide-outline':''} font-${font}`}>
  {!focus&&sidebar&&<Sidebar vault={vault} selectedFolder={folder} activeNoteId={view==='note'?note?.id:null} onSelectFolder={selectFolder} onSelectNote={select} onNewNote={()=>open('note')} onNewNotebook={newNotebook} onNewFolder={()=>open('folder')} onFolderMenu={folderOptions} onNoteAction={noteAction} onFolderAction={folderAction} onMoveNote={(id,folderId)=>setVault(v=>updateNote(v,id,{folderId}))} onSettings={()=>open('settings')} onHelp={()=>open('help')}/>}
  <button className="sidebar-backdrop" aria-label="Close notes navigation" onClick={()=>setSidebar(false)}/>
  <main className="main-workspace">
   <header className={`topbar ${view==='note'&&note?.kind==='notebook'?'notebook-topbar':''}`}><div className="breadcrumb"><button className="icon-button" aria-label={sidebar?'Hide sidebar':'Show sidebar'} onClick={()=>{setSidebar(!sidebar);setFocus(false);}}>{sidebar?<PanelLeftClose size={17}/>:<PanelLeftOpen size={17}/>}</button><button className="breadcrumb-link" onClick={()=>selectFolder(null)}>Notes</button>{folderTrail(vault.folders,view==='folder'?folder:note?.folderId??null).map(item=><span key={item.id} style={{display:'contents'}}><ChevronRight size={13}/><button className="breadcrumb-link" onClick={()=>selectFolder(item.id)}>{item.name}</button></span>)}{sheetVisible&&note&&<><ChevronRight size={13}/><button className="breadcrumb-link" disabled={sheetTransition} onClick={()=>void leaveSheet(()=>setView('note'))}>{note.title}</button><ChevronRight size={13}/><input className="sheet-breadcrumb-name" aria-label="Sheet name" maxLength={200} key={activeSheet?.id} defaultValue={activeSheet?.title} onBlur={event=>renameSheet(event.target.value)} onKeyDown={event=>{if(event.key==='Enter')event.currentTarget.blur();}}/></>}{view==='note'&&note?.kind==='notebook'&&<><ChevronRight className="notebook-title-divider" size={13}/>{editingNotebookTitle?<textarea ref={titleInput} rows={1} className="notebook-topbar-title" aria-label="Notebook title" maxLength={200} value={title} onChange={e=>setTitle(e.target.value.replace(/[\r\n]+/g,' '))} onBlur={()=>{updateTitle();setEditingNotebookTitle(false);}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}}/>:<button type="button" className="notebook-topbar-title" aria-label="Notebook title" title="Rename notebook" style={{textAlign:'left',textOverflow:'ellipsis'}} onClick={()=>setEditingNotebookTitle(true)}>{title}</button>}</>}</div><div className="topbar-actions"><span className="save-label"><span className={saveError?'save-dot error':'save-dot'}/>{saveError?'Not saved':cloud.connected?cloud.status:'Saved locally'}</span>{view==='note'&&note?.kind==='notebook'&&<><button className={`icon-button star-button ${note.starred?'starred':''}`} aria-label={note.starred?'Remove favorite':'Add favorite'} onClick={()=>setVault(v=>updateNote(v,note.id,{starred:!note.starred}))}><Star size={17} fill={note.starred?'currentColor':'none'}/></button><button className="icon-button" aria-label="Note options" onClick={()=>open('options')}><MoreHorizontal size={19}/></button></>}<button className="icon-button" hidden={note?.kind==='notebook'} aria-label="Formatting tools" title={showToolbar?'Hide formatting tools':'Show formatting tools'} aria-pressed={showToolbar} onClick={()=>setShowToolbar(!showToolbar)}><SlidersHorizontal size={17}/></button><button className="icon-button" aria-label="Keyboard shortcuts" onClick={()=>open('help')}><Keyboard size={17}/></button><button className="icon-button" aria-label={focus?'Exit focus mode':'Focus mode'} onClick={()=>setFocus(!focus)}>{focus?<Minimize2 size={17}/>:<Maximize2 size={17}/>}</button><button className="icon-button" aria-label={outline?'Hide AI assistant':'Show AI assistant'} onClick={()=>setOutline(!outline)}>{outline?<PanelRightClose size={17}/>:<PanelRightOpen size={17}/>}</button></div></header>
   <div className="document-tabs">{[...new Set([...recent,vault.activeNoteId].filter((id): id is string=>!!id))].filter(id=>vault.notes.some(n=>n.id===id)).map(id=>{const n=vault.notes.find(n=>n.id===id)!;return <button className={`document-tab ${!sheetVisible&&view==='note'&&id===note?.id?'active':''}`} key={id} onClick={()=>select(id)}><NoteIcon note={n} size={14}/><span>{n.title}</span></button>;})}<button className="icon-button" aria-label="New note" onClick={()=>open('note')}><Plus size={16}/></button></div>
   {saveError&&<div className="storage-warning" role="alert">{saveError}<button onClick={()=>void exported(()=>download('OrbitNotes-backup.json',serializeVault(vault)),'Backup saved')}>Download backup</button></div>}
   {activeSheet&&sheetSession&&<SheetEditor key={sheetSession.generation} ref={sheetEditor} sessionId={`${sheetSession.noteId}:${sheetSession.id}`} sheet={activeSheet} visible={sheetVisible} transitioning={sheetTransition} onSave={saveSheet}/>}
   <div className="format-toolbar-host" ref={setToolbarHost}/>
   <div className="workspace-body">
    <section className={`writing-pane ${view==='note'&&note?.kind==='notebook'?'is-notebook':''}`} onClick={linkClick} onContextMenu={event=>{
     const target=event.target as HTMLElement;
     if(target.closest('.editor-content-surface,button,input,textarea,a'))return;
     const surface=document.querySelector<HTMLElement>('.editor-content-surface');
     if(surface){event.preventDefault();surface.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:event.clientX,clientY:event.clientY,button:2}));}
    }}>
     {view==='folder'?<FolderOverview vault={vault} folderId={folder} onNote={select} onFolder={selectFolder} onNewNote={()=>open('note')} onNewNotebook={newNotebook}/>:note?<>{note.kind!=='notebook'&&<div className="note-heading"><div className="note-eyebrow"><NoteIcon note={note} size={15}/><span>{path(note.folderId).slice(-1)[0]||'Notes'}</span><span className="eyebrow-dot">·</span><span>YOUR NOTES, YOUR WAY</span></div><div className="title-row"><textarea ref={titleInput} rows={1} className="note-title" aria-label="Note title" maxLength={200} value={title} onChange={e=>setTitle(e.target.value.replace(/[\r\n]+/g,' '))} onBlur={updateTitle} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();document.querySelector<HTMLElement>('.note-editor')?.focus();}}}/><button className={`icon-button star-button ${note.starred?'starred':''}`} aria-label={note.starred?'Remove favorite':'Add favorite'} onClick={()=>setVault(v=>updateNote(v,note.id,{starred:!note.starred}))}><Star size={19} fill={note.starred?'currentColor':'none'}/></button><button className="icon-button" aria-label="Note options" onClick={()=>open('options')}><MoreHorizontal size={20}/></button></div><div className="note-meta">Edited {new Date(note.updatedAt).toLocaleDateString(undefined,{month:'short',day:'numeric'})}<span>·</span>{Math.max(1,Math.ceil(words/200))} min read</div></div>}{note.kind==='notebook'?<NotebookEditor key={`${workspaceEpoch}:${note.id}`} note={note} theme={theme} isCurrent={()=>renderGeneration===workspaceGeneration.current&&!replacingRef.current} onChange={book=>saveNotebook(note.id,book,renderGeneration)}/>:<NoteEditor key={`${workspaceEpoch}:${note.id}`} note={note} showToolbar={showToolbar} toolbarHost={toolbarHost} onCreateSheet={title=>{const next=addEmbeddedSheet(vaultRef.current,note.id,title);setVault(next);return next.notes.find(item=>item.id===note.id)!.embeddedSheets!.at(-1)!.id;}} onOpenSheet={id=>openSheet(note.id,id)} onDeleteSheet={id=>requestSheetDeletion(note.id,id)} onChange={content=>saveContent(note.id,content,renderGeneration)}/>}{note.kind!=='notebook'&&<div className="end-of-note"><span/>A little room for your next thought.<span/></div>}</>:<div className="empty-page"><NotebookPen size={40}/><h1>Your next thought starts here.</h1><p>Create a note and give it a place to grow.</p><button className="primary-button" onClick={()=>open('note')}><Plus size={16}/>New note</button><button className="secondary-button" onClick={newNotebook}><NotebookPen size={16}/>New notebook</button></div>}
    </section>
    {!focus&&outline&&<AIControls key={cloud.assistantHistoryScope} historyScope={cloud.assistantHistoryScope} note={view==='note'?note:undefined} prepareWorkspace={prepareAssistantWorkspace} onClose={()=>setOutline(false)}/>}
   </div>
   {!(view==='note'&&note?.kind==='notebook')&&<footer className="statusbar"><span><span className="save-dot"/>{cloud.connected?cloud.status:'Local workspace · cloud available in settings'}</span><div><span>{note?.kind==='notebook'?`${note.notebook?.pages.length||0} pages`:`${words} words`}</span><span>{note?.kind==='notebook'?`${note.notebook?.pages.reduce((sum,page)=>sum+page.strokes.length,0)||0} strokes`:`${body.length} characters`}</span><button onClick={()=>open('help')}>Markdown shortcuts <Check size={12}/></button></div></footer>}
  </main>
  <input ref={fileInput} className="sr-only" type="file" multiple accept=".json,.md,.txt" onChange={e=>void importFiles(e.target.files)} aria-label="Import notes"/>
  <Modal open={modal==='rename-note'} onClose={()=>setModal(null)} title="Rename note"><form onSubmit={e=>{e.preventDefault();submit();}}><label className="field-label" htmlFor="rename-note">Note title</label><input id="rename-note" className="form-input" maxLength={200} autoFocus value={name} onChange={e=>setName(e.target.value)}/>{error&&<p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>setModal(null)}>Cancel</button><button className="primary-button" type="submit">Save name</button></div></form></Modal>
  <Modal open={modal==='note-details'} onClose={()=>setModal(null)} title="Edit note details"><form onSubmit={e=>{e.preventDefault();submit();}}><label className="field-label" htmlFor="edit-note-name">Note title</label><input id="edit-note-name" className="form-input" maxLength={200} autoFocus value={name} onChange={e=>setName(e.target.value)}/><NoteIconPicker {...identity} onChange={setIdentity}/><label className="field-label" htmlFor="edit-note-folder">Location</label><select id="edit-note-folder" className="form-input" value={detailFolder||''} onChange={e=>setDetailFolder(e.target.value||null)}><option value="">Workspace root</option>{vault.folders.map(f=><option key={f.id} value={f.id}>{path(f.id).join(' / ')}</option>)}</select>{error&&<p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>setModal(null)}>Cancel</button><button className="primary-button" type="submit">Save changes</button></div></form></Modal>
  <Modal open={modal==='note'||modal==='folder'} onClose={()=>setModal(null)} title={modal==='folder'?'A home for related notes':createKind==='notebook'?'A fresh notebook':'A fresh page'} description={`Create ${modal==='folder'?'a folder':createKind==='notebook'?'a notebook':'a note'} in ${path(folder).join(' / ')||'the workspace'}.`}><form onSubmit={e=>{e.preventDefault();submit();}}>{modal==='note'&&<fieldset className="creation-types"><legend>Type</legend><button type="button" aria-pressed={createKind==='note'} onClick={()=>{setCreateKind('note');setIdentity({icon:DEFAULT_NOTE_ICON,iconColor:DEFAULT_NOTE_COLOR});}}><FileText size={20}/><span>Note<small>Text, equations and ideas</small></span></button><button type="button" aria-pressed={createKind==='notebook'} onClick={()=>{setCreateKind('notebook');setIdentity({icon:'notebook',iconColor:DEFAULT_NOTE_COLOR});}}><NotebookPen size={20}/><span>Notebook<small>Handwriting on legal paper</small></span></button></fieldset>}<label className="field-label" htmlFor="new-name">{modal==='folder'?'Folder name':createKind==='notebook'?'Notebook title':'Note title'}</label><input id="new-name" className="form-input" value={name} onChange={e=>setName(e.target.value)} placeholder={modal==='folder'?'e.g. Research':'e.g. A thought worth keeping'} maxLength={200} autoFocus/>{modal==='note'&&<NoteIconPicker {...identity} onChange={setIdentity}/>}<label className="field-label" htmlFor="new-folder">Location</label><select id="new-folder" className="form-input" value={folder||''} onChange={e=>setFolder(e.target.value||null)}><option value="">Workspace root</option>{vault.folders.map(f=><option key={f.id} value={f.id}>{path(f.id).join(' / ')}</option>)}</select>{error&&<p className="form-error" role="alert">{error}</p>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>setModal(null)}>Cancel</button><button className="primary-button" type="submit">Create {modal==='folder'?'folder':createKind==='notebook'?'notebook':'note'}<Plus size={15}/></button></div></form></Modal>
  <Modal open={modal==='help'} onClose={()=>setModal(null)} title="Stay in the flow" description="Small shortcuts for writing, organizing, and working things out."><div className="shortcut-table">{shortcuts.map(([key,desc])=><div key={key}><kbd>{key}</kbd><span>{desc}</span></div>)}</div><p className="settings-note">In equations, fractions can contain more fractions, roots, sums, and integrals. Arrow keys move between fields.</p></Modal>
  <Modal open={modal==='settings'} onClose={()=>{setModal(null);setPendingImport(null);}} title="Your workspace" description="Make it comfortable. Keep it yours."><p className="web-update-version">OrbitNotes {APP_RELEASE.version}</p><CloudSettings cloud={cloud}/><div className="settings-divider"/><div className="setting-row"><div><strong>Appearance</strong><p>A quieter canvas for your thoughts.</p></div><button className="secondary-button" onClick={()=>setTheme(theme==='dark'?'light':'dark')}>{theme==='dark'?<Moon size={15}/>:<Sun size={15}/>} {theme==='dark'?'Dark gray':'Light'}</button></div><div className="setting-row"><div><strong>Writing font</strong><p>Choose how your notes feel.</p></div><select className="form-input compact" aria-label="Writing font" value={font} onChange={e=>setFont(e.target.value)}><option value="sans">Modern sans</option><option value="serif">Bookish serif</option><option value="mono">Monospace</option></select></div><div className="settings-divider"/><h3>Keep a copy</h3><p className="settings-note">{isDesktop()?'Notes save automatically to your Mac in Application Support/OrbitNotes. A backup includes every folder, note, and equation.':'Notes and notebooks save in this browser’s database, with Supabase sync when signed in. Download a backup before clearing browser data.'}</p><div className="backup-actions"><button className="secondary-button" onClick={()=>{void exported(()=>download('OrbitNotes-backup-'+new Date().toISOString().slice(0,10)+'.json',serializeVault(vault)),'Backup saved');}}><Download size={16}/>Download backup</button><button className="secondary-button" onClick={()=>fileInput.current?.click()}><Upload size={16}/>Import notes</button></div><p className="settings-note">Import .md, .txt, a OrbitNotes note/notebook .json, a JoeWrites notebook, or a full backup. Markdown import supports headings, lists, tasks, quotes, code, and equations.</p>{pendingImport&&<div className="import-review"><strong>Restore {pendingImport.notes.length} notes and {pendingImport.folders.length} folders?</strong><p>This replaces this workspace. Download a backup first if you want to keep your current notes.</p><button className="primary-button" onClick={()=>void restoreBackup()}>Restore this backup</button></div>}{error&&<p className="form-error" role="alert">{error}</p>}</Modal>
  <Modal open={modal==='options'} onClose={()=>setModal(null)} title="Note options" description={note?.title}>{note&&<><button className="secondary-button note-details-button" onClick={()=>noteAction(note.id,'Edit details')}><NoteIcon note={note} size={16}/>Edit note details</button><label className="field-label" htmlFor="move-note">Move to folder</label><select id="move-note" className="form-input" value={note.folderId||''} onChange={e=>{setVault(v=>updateNote(v,note.id,{folderId:e.target.value||null}));setFolder(e.target.value||null);}}><option value="">Workspace root</option>{vault.folders.map(f=><option key={f.id} value={f.id}>{path(f.id).join(' / ')}</option>)}</select><div className="option-list">{note.kind!=='notebook'&&<button onClick={()=>{void exported(()=>exportMarkdown(note),'Markdown exported');}}><Download size={16}/>Export as Markdown</button>}<button onClick={()=>{void exported(()=>download(exportNoteFilename(note.title),JSON.stringify(note)),'Note exported');}}><Download size={16}/>{note.kind==='notebook'?'Export notebook (.json)':'Export note with equations (.json)'}</button><button onClick={()=>{setVault(v=>duplicateNote(v,note.id));setModal(null);}}><FileText size={16}/>{note.kind==='notebook'?'Duplicate notebook':'Duplicate note'}</button><button className="danger-text" onClick={()=>{setModal(null);setActionNoteId(note.id);setConfirm('note');}}><Trash2 size={16}/>{note.kind==='notebook'?'Delete notebook':'Delete note'}</button></div></>}</Modal>
  <Modal open={modal==='folder-options'} onClose={()=>setModal(null)} title="Folder options" description="Organize the way you think."><label className="field-label" htmlFor="folder-name">Folder name</label><input id="folder-name" className="form-input" maxLength={200} value={name} onChange={e=>setName(e.target.value)}/><button className="secondary-button rename-button" onClick={()=>{if(!name.trim()){setError('Enter a folder name.');return;}setVault(v=>({...v,folders:v.folders.map(f=>f.id===menuFolder?{...f,name:name.trim()}:f)}));setNotice('Folder renamed');setModal(null);}}>Save name</button><label className="field-label" htmlFor="move-folder">Parent folder</label><select id="move-folder" className="form-input" value={vault.folders.find(f=>f.id===menuFolder)?.parentId||''} onChange={e=>{try{setVault(moveFolder(vault,menuFolder!,e.target.value||null));setError('');}catch(err){setError((err as Error).message);}}}><option value="">Workspace root</option>{vault.folders.filter(f=>f.id!==menuFolder).map(f=><option key={f.id} value={f.id}>{path(f.id).join(' / ')}</option>)}</select>{error&&<p className="form-error" role="alert">{error}</p>}<div className="option-list"><button className="danger-text" onClick={()=>{setModal(null);setConfirm('folder');}}><Trash2 size={16}/>Delete folder and its notes</button></div></Modal>
  <Confirm open={!!sheetToDelete} title={`Delete “${sheetToDelete?.title??'sheet'}”?`}
   description="This removes the workbook and its links and previews from this note."
   onClose={()=>setSheetToDelete(null)} onConfirm={confirmSheetDeletion}/>
  <Confirm open={!!confirm} onClose={()=>setConfirm(null)} title={confirm==='folder'?'Delete this folder?':'Delete this note?'} description={confirm==='folder'?'All nested folders and their notes will be removed. Export a backup first if you want to keep a copy.':'This note will be removed from your workspace. Export it first if you want to keep a copy.'} onConfirm={()=>{setVault(v=>confirm==='folder'?deleteFolder(v,menuFolder!):deleteNote(v,actionNoteId||note!.id));if(confirm==='folder'){setFolder(null);setView('folder');}setConfirm(null);setNotice('Deleted');}}/>
  <WebUpdateNotice save={async()=>{await saver.current!.flush();await persistVault(vaultRef.current);}}/>
  {notice&&<span className="sr-only" role="status">{notice}</span>}
 </div>{replacing&&<span className="sr-only" role="status">Opening saved workspace…</span>}</>;
}
