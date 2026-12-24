'use strict';
const { app, BrowserWindow, Menu, ipcMain, dialog, shell, protocol, WebContentsView } = require('electron');
const path = require('node:path');
const fs=require('node:fs/promises');
const {installAppProtocol}=require('./app-protocol.cjs');
const {readPreviousOrigin,migrationScript}=require('./origin-migration.cjs');
protocol.registerSchemesAsPrivileged([{scheme:'joenotes',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
const { loadVault, saveVault, atomicWrite, validateDownload, safeExternalUrl, MAX_BYTES } = require('./storage.cjs');
const { insertItems, tableItems } = require('./insert-actions.cjs');
const { createAIService } = require('./ai-service.cjs');
const { readAIHistory, writeAIHistory } = require('./ai-history.cjs');
const { importImageURL } = require('./image-import.cjs');
const { createPhotosPicker } = require('./photos-picker.cjs');
const photosPicker = createPhotosPicker({executable: path.join(process.resourcesPath, 'PhotosPicker.app', 'Contents', 'MacOS', 'PhotosPicker'),availableBytes:()=>{
  const stored=loadVault(app.getPath('userData'));
  if(stored.error)return 0;
  return MAX_BYTES-Buffer.byteLength(JSON.stringify(stored.vault||{}),'utf8');
}});
app.on('before-quit', () => photosPicker.close());
const isMac = process.platform === 'darwin';
let mainWindow;
let initial;
let ai;
let previousOrigin='{"local":{},"databases":[]}';
const entry = path.join(__dirname, '..', 'dist', 'index.html');
const entryUrl = 'joenotes://app/index.html';
const trusted = event => event.sender === mainWindow?.webContents && event.senderFrame === event.sender.mainFrame && event.senderFrame?.url.split('#')[0] === entryUrl;
const failure = error => ({ ok: false, error: error instanceof Error ? error.message : 'Unable to complete this action.' });
let sheetCloseListener=false;
let pendingClose=null;
let allowClose=false;
const logSaveFailure=stage=>{
  const logfile=path.join(app.getPath('userData'),'save-errors.log');
  void fs.appendFile(logfile,`${new Date().toISOString()} ${stage}\n`,{mode:0o600}).catch(()=>{});
};
function flushSheetBeforeClose(event,close){
  if(allowClose||!sheetCloseListener||!mainWindow||mainWindow.isDestroyed())return;
  event.preventDefault();
  if(pendingClose)return;
  const requestId=require('node:crypto').randomUUID();
  const timer=setTimeout(()=>{
    pendingClose=null;
    logSaveFailure('Timed out waiting for the sheet to save before closing.');
    dialog.showErrorBox('Sheet still saving','Keep the app open and try closing it again after the sheet is saved.');
  },35000);
  pendingClose={requestId,timer,close};
  mainWindow.webContents.send('sheet:prepare-close',requestId);
}
app.on('before-quit',event=>flushSheetBeforeClose(event,()=>app.quit()));
function setupIpc() {
  ipcMain.on('sheet:close-listener',(event,active)=>{if(trusted(event))sheetCloseListener=active===true;});
  ipcMain.on('sheet:close-result',(event,requestId,ok)=>{
    if(!trusted(event)||!pendingClose||pendingClose.requestId!==requestId)return;
    const {close,timer}=pendingClose;
    clearTimeout(timer);pendingClose=null;
    if(ok!==true){
      logSaveFailure('Sheet could not save before closing.');
      dialog.showErrorBox('Sheet could not be saved','Your sheet is still open. Try again, or export a copy from the sheet toolbar.');
      return;
    }
    allowClose=true;
    close();
    allowClose=false;
  });
  ipcMain.handle('origin:migrate',event=>{
    if(!trusted(event))throw new Error('Saved settings are unavailable in this frame.');
    return JSON.parse(previousOrigin);
  });
  ipcMain.handle('origin:complete',event=>{
    if(!trusted(event))throw new Error('Saved settings are unavailable in this frame.');
    atomicWrite(path.join(app.getPath('userData'),'origin-migration-v1.json'),'"complete"');
    previousOrigin='{"local":{},"databases":[]}';
    return true;
  });
  ipcMain.handle('image:pick-photos', async event => {
    if(!trusted(event))return failure(new Error('Photos is unavailable in this window.'));
    const result=await photosPicker.pick();
    if(mainWindow&&!mainWindow.isDestroyed())mainWindow.focus();
    return result;
  });
  ipcMain.handle('image:import-url', (event, url) => trusted(event) ? importImageURL(url) : failure(new Error('Unable to import an image in this window.')));
  const aiFailure = { ok: false, message: 'AI is unavailable in this window. Your request has been kept.', retryable: true };
  ipcMain.handle('ai:status', event => trusted(event) ? ai.status() : { available: false, providers: { nvidia: false, groq: false }, secureStorage: false });
  ipcMain.handle('ai:usage', event => trusted(event) ? ai.usage() : {updatedAt:null,providers:{groq:{remainingFraction:null,state:'unknown'},nvidia:{remainingFraction:null,state:'unknown'}}});
  ipcMain.handle('ai:usage-refresh', event => trusted(event) ? ai.refreshUsage() : null);
  ipcMain.handle('ai:configure', (event, credentials) => trusted(event) ? ai.configure(credentials) : aiFailure);
  ipcMain.handle('ai:request', (event, input) => trusted(event) ? ai.request(input) : aiFailure);
  ipcMain.handle('ai:cancel', (event, requestId) => trusted(event) ? ai.cancel(requestId) : { ok: false });
  ipcMain.handle('ai:history-read', event => trusted(event) ? readAIHistory(app.getPath('userData')) : []);
  ipcMain.handle('ai:history-write', (event, json) => trusted(event) ? writeAIHistory(app.getPath('userData'), json) : { ok: false, error: 'Unable to save chat history in this window.' });
  ipcMain.on('vault:initial', event => {
    if (!trusted(event)) { event.returnValue = { vault: null, error: 'Untrusted window.' }; return; }
    initial = loadVault(app.getPath('userData')); event.returnValue = initial;
  });
  ipcMain.on('vault:save', (event, text) => {
    if (!trusted(event)) { event.returnValue = failure(new Error('Untrusted window.')); return; }
    try {
      if (initial.error) throw new Error(`Your existing vault could not be read. The original file has been preserved. Repair vault.json in ${app.getPath('userData')} and restart ${app.getName()}.`);
      saveVault(app.getPath('userData'), text); event.returnValue = { ok: true };
    } catch (error) { logSaveFailure('Local vault write failed.'); event.returnValue = failure(error); }
  });
  ipcMain.handle('file:download', async (event, filename, text) => {
    if (!trusted(event)) return failure(new Error('Untrusted window.'));
    try {
      const download = validateDownload(filename, text);
      const result = await dialog.showSaveDialog(mainWindow, {
        title: `Export ${app.getName()}`, defaultPath: download.filename,
        filters: [{ name: download.extension === 'md' ? 'Markdown' : 'JSON backup', extensions: [download.extension] }],
      });
      if (result.canceled || !result.filePath) return { ok: true, canceled: true };
      atomicWrite(result.filePath, download.text);
      return { ok: true };
    } catch (error) { return failure(error); }
  });
  ipcMain.handle('link:open', async (event, url) => {
    if (!trusted(event) || !safeExternalUrl(url)) return failure(new Error('Unsupported link.'));
    try { await shell.openExternal(url); return { ok: true }; } catch (error) { return failure(error); }
  });
}
function createWindow() {
  initial = loadVault(app.getPath('userData'));
  mainWindow = new BrowserWindow({
    width: 1240, height: 840, minWidth: 760, minHeight: 520,
    title: app.getName(), backgroundColor: '#19191d', show: false,
    ...(isMac
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 16 } }
      : { icon: path.join(__dirname, '..', 'dist', 'icons', 'icon-192.png') }),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true },
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (safeExternalUrl(url)) shell.openExternal(url).catch(error => dialog.showErrorBox('Could not open link', error.message));
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.split('#')[0] === entryUrl) return;
    event.preventDefault();
    if (safeExternalUrl(url)) shell.openExternal(url).catch(error => dialog.showErrorBox('Could not open link', error.message));
  });
  mainWindow.webContents.on('will-frame-navigate',event=>{
    if(event.isMainFrame)return;
    const url=event.url.split('#')[0];
    if(url!=='joenotes://app/notebook.html'&&url!=='joenotes://app/joecells/index.html')event.preventDefault();
  });
  mainWindow.webContents.on('will-attach-webview', event => event.preventDefault());
  mainWindow.on('close',event=>flushSheetBeforeClose(event,()=>mainWindow.close()));
  mainWindow.once('closed',()=>{
    sheetCloseListener=false;
    if(pendingClose){clearTimeout(pendingClose.timer);pendingClose=null;}
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.loadURL(entryUrl).catch(error => dialog.showErrorBox(`${app.getName()} could not start`, error.message));
}
function setupMenu() {
  const insertItem = ([action, label]) => ({ id: `insert:${action}`, label, click: () => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.getURL().split('#')[0] === entryUrl) mainWindow.webContents.send('editor:insert', action);
  } });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.getName(), submenu: [
      { role: 'about' }, { type: 'separator' },
      ...(isMac ? [{ role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }] : []),
      { role: 'quit' },
    ] },
    { label: 'File', submenu: [{ label: 'New Note', accelerator: 'CmdOrCtrl+N', click: () => mainWindow?.webContents.send('note:new') }, { type: 'separator' }, { role: 'close' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, { type: 'separator' }, { id: 'note:find', label: 'Find in Note…', accelerator: 'CmdOrCtrl+F', click: () => mainWindow?.webContents.send('note:find') }] },
    { label: 'Insert', submenu: [...insertItems.map(insertItem), { type: 'separator' }, { label: 'Table Actions', submenu: tableItems.map(insertItem) }] },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Window', submenu: [{ role: 'minimize' }, ...(isMac ? [{ role: 'zoom' }, { role: 'front' }] : [])] },
  ]));
}
if (isMac && !process.env.JOENOTES_TEST_DATA_DIR) {
 const legacy=path.join(app.getPath('appData'),'JoeNotes');
 if(require('node:fs').existsSync(path.join(legacy,'vault.json'))) {
  app.setPath('userData',legacy);
  app.setPath('sessionData',legacy);
 }
}
if (process.env.JOENOTES_TEST_DATA_DIR && path.isAbsolute(process.env.JOENOTES_TEST_DATA_DIR)) {
  app.setPath('userData', process.env.JOENOTES_TEST_DATA_DIR);
}
app.whenReady().then(async () => {
  const migrated=await fs.readFile(path.join(app.getPath('userData'),'origin-migration-v1.json'),'utf8').then(value=>value==='"complete"',()=>false);
  const migration=migrated?{snapshot:previousOrigin,release:()=>{}}:await readPreviousOrigin({WebContentsView,protocol,entry});
  previousOrigin=migration.snapshot;
  installAppProtocol(protocol,path.dirname(entry),migrationScript);
  ai = createAIService({ directory: app.getPath('userData'), safeStorage: require('electron').safeStorage,
    onUsage: snapshot => { if(mainWindow&&!mainWindow.isDestroyed()) mainWindow.webContents.send('ai:usage-updated',snapshot); },
  });
  initial = loadVault(app.getPath('userData'));
  setupIpc(); setupMenu(); createWindow();
  mainWindow.webContents.once('did-finish-load',migration.release);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
}).catch(error=>{dialog.showErrorBox(`${app.getName()} could not start`,error.message);app.quit();});
app.on('window-all-closed', () => { photosPicker.close(); if (process.platform !== 'darwin') app.quit(); });
