'use strict';
const { contextBridge, ipcRenderer } = require('electron');
// Sandboxed preload may only import Electron and Node built-ins. Keep this finite list aligned with insert-actions.cjs.
const insertActions = new Set(['sheet', 'fraction', 'equation', 'table', 'chart', 'image', 'link', 'bulletList', 'orderedList', 'taskList', 'quote', 'codeBlock', 'divider', 'date', 'time', 'heading1', 'heading2', 'heading3', 'paragraph', 'highlight', 'superscript', 'subscript', 'sqrt', 'sum', 'integral', 'rowBefore', 'rowAfter', 'columnBefore', 'columnAfter', 'toggleHeader', 'mergeCells', 'splitCell', 'deleteRow', 'deleteColumn', 'deleteTable']);
const initial = ipcRenderer.sendSync('vault:initial');
contextBridge.exposeInMainWorld('joeDesktop', {
  migrateOrigin: () => ipcRenderer.invoke('origin:migrate'),
  completeOriginMigration: () => ipcRenderer.invoke('origin:complete'),
  initialVault: initial.vault,
  initialError: initial.error,
  onSheetClose: callback => {
    const listener=(_event,requestId)=>{
      Promise.resolve().then(callback).then(()=>ipcRenderer.send('sheet:close-result',requestId,true),()=>ipcRenderer.send('sheet:close-result',requestId,false));
    };
    ipcRenderer.on('sheet:prepare-close',listener);
    ipcRenderer.send('sheet:close-listener',true);
    return ()=>{
      ipcRenderer.removeListener('sheet:prepare-close',listener);
      ipcRenderer.send('sheet:close-listener',false);
    };
  },
  saveVault: text => ipcRenderer.sendSync('vault:save', text),
  download: (filename, text) => ipcRenderer.invoke('file:download', filename, text),
  openExternal: url => ipcRenderer.invoke('link:open', url),
  importImageURL: url => ipcRenderer.invoke('image:import-url', url),
  pickPhotos: () => ipcRenderer.invoke('image:pick-photos'),
  aiStatus: () => ipcRenderer.invoke('ai:status'),
  aiUsage: () => ipcRenderer.invoke('ai:usage'),
  refreshAIUsage: () => ipcRenderer.invoke('ai:usage-refresh'),
  onAIUsage: callback => {
    if(typeof callback!=='function')return;
    const listener=(_event,snapshot)=>callback(snapshot);
    ipcRenderer.on('ai:usage-updated',listener);
    return()=>ipcRenderer.removeListener('ai:usage-updated',listener);
  },
  configureAI: credentials => ipcRenderer.invoke('ai:configure', credentials),
  requestAI: input => ipcRenderer.invoke('ai:request', input),
  cancelAI: requestId => ipcRenderer.invoke('ai:cancel', requestId),
  readAIHistory: () => ipcRenderer.invoke('ai:history-read'),
  writeAIHistory: json => ipcRenderer.invoke('ai:history-write', json),
  onFind: callback => {
    if (typeof callback !== 'function') return;
    const listener = () => callback();
    ipcRenderer.on('note:find', listener);
    return () => ipcRenderer.removeListener('note:find', listener);
  },
  onInsert: callback => {
    if (typeof callback !== 'function') return;
    const listener = (_event, action) => {
      if (typeof action === 'string' && insertActions.has(action)) callback(action);
    };
    ipcRenderer.on('editor:insert', listener);
    return () => ipcRenderer.removeListener('editor:insert', listener);
  },
  onNewNote: callback => {
    if (typeof callback !== 'function') return;
    const listener = () => callback();
    ipcRenderer.on('note:new', listener);
    return () => ipcRenderer.removeListener('note:new', listener);
  },
});
