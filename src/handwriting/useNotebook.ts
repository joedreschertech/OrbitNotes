import {useEffect,useRef,useState} from 'react';
import {validateNotebook} from './model';
import type {Notebook,Settings} from './types';
import {DEFAULT_SETTINGS} from './types';
import {loadSettings,readNotebookSettings,writeNotebookSettings} from './settings';
import {notebookHost} from './embed-types';


/** JoeWrites' writing session, owned and synchronously persisted by its OrbitNotes record. */
export function useNotebook(){
 const host=useRef(notebookHost());
 const [book,setBook]=useState<Notebook>(()=>validateNotebook(host.current.load()));
 const current=useRef(book),past=useRef<Notebook[]>([]),future=useRef<Notebook[]>([]);
 const [status,setStatus]=useState('Notebook · OrbitNotes');
 const [historyRevision,setHistoryRevision]=useState(0),[historyTick,setHistoryTick]=useState(0);
 const historyRevisionRef=useRef(0);
 const notebookId=useRef(book.id);
 const [settings,setSettingsState]=useState<Settings>(()=>{try{return readNotebookSettings(localStorage,notebookId.current);}catch{return {...DEFAULT_SETTINGS};}});
 const settingsRef=useRef(settings);
 const setSettings=(update:Settings|((previous:Settings)=>Settings))=>{
  const next=loadSettings(typeof update==='function'?update(settingsRef.current):update);
  settingsRef.current=next;
  try{writeNotebookSettings(localStorage,notebookId.current,next);}catch{setStatus('Writing preferences could not be saved');}
  setSettingsState(next);
 };
 const advanceHistory=()=>{historyRevisionRef.current+=1;setHistoryRevision(historyRevisionRef.current);};

 function save(next:Notebook){
  // The host updates its vault ref before returning, so switching records cannot lose
  // a queued last stroke. A failed save leaves ink here for retry or editable export.
  try{host.current.save(next);setStatus('Notebook · OrbitNotes');}
  catch(cause){setStatus(`Save failed — ${cause instanceof Error?cause.message:'export an editable backup before closing'}`);}
 }
 function commit(change:Notebook|((book:Notebook)=>Notebook)){
  const next=typeof change==='function'?change(current.current):change;
  if(next===current.current)return;
  past.current=[...past.current.slice(-99),current.current];future.current=[];
  current.current={...next,updatedAt:new Date().toISOString()};
  if(typeof change!=='function')advanceHistory();
  save(current.current);setBook(current.current);setHistoryTick(value=>value+1);
 }
 function undo(){
  const previous=past.current.at(-1);if(!previous)return;
  future.current=[...future.current,current.current];past.current=past.current.slice(0,-1);
  current.current=previous;advanceHistory();save(previous);setBook(previous);setHistoryTick(value=>value+1);
 }
 function redo(){
  const next=future.current.at(-1);if(!next)return;
  past.current=[...past.current,current.current];future.current=future.current.slice(0,-1);
  current.current=next;advanceHistory();save(next);setBook(next);setHistoryTick(value=>value+1);
 }
 useEffect(()=>{host.current.onReady?.();},[]);
 useEffect(()=>{const renamed=()=>{const title=host.current.title;if(title&&title!==current.current.title){current.current={...current.current,title};setBook(current.current);}};window.addEventListener('joenotes-notebook-title',renamed);return()=>window.removeEventListener('joenotes-notebook-title',renamed);},[]);
 useEffect(()=>{try{writeNotebookSettings(localStorage,notebookId.current,settingsRef.current);}catch{setStatus('Writing preferences could not be saved');}},[]);
 useEffect(()=>{
  const retry=()=>{if(status.startsWith('Save failed'))save(current.current);};
  window.addEventListener('pagehide',retry);return()=>window.removeEventListener('pagehide',retry);
 },[status]);
 return {book,commit,undo,redo,historyRevision,readNotebook:()=>({book:current.current,historyRevision:historyRevisionRef.current}),canUndo:historyTick>=0&&past.current.length>0,canRedo:future.current.length>0,ready:true,status,error:'',settings,setSettings};
}
