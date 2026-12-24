/* OrbitNotes embedded Calc host. ZetaJS is licensed under MIT, see ZETAJS-LICENSE. */
'use strict';
const canvas=document.getElementById('qtcanvas');
const loading=document.getElementById('loading');
canvas.width=innerWidth;canvas.height=innerHeight-38;
let workbookName='Workbook',revision=0,persistedRevision=0,latestSnapshot;
const saveRevisions=new Map(),flushWaiters=new Map(),flushRevisions=new Map();
let port,loadedId=null,pendingLoad=null,importing=false;
const send=value=>parent.postMessage(value,location.origin);
function fail(message){loading.textContent=message;loading.classList.add('error');loading.style.display='flex';send({type:'joecells:error',id:loadedId,message});}
function decode(value){return Uint8Array.from(atob(value),c=>c.charCodeAt(0));}
function encode(bytes){let value='';for(let i=0;i<bytes.length;i+=16384)value+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(value);}
function load(input){
 if(!port){pendingLoad=input;return;}
 if(typeof input.id!=='string'||typeof input.data!=='string')return;
 if(loadedId!==input.id){revision=0;persistedRevision=0;latestSnapshot=undefined;saveRevisions.clear();flushRevisions.clear();}loadedId=input.id;workbookName=typeof input.title==='string'?input.title:'Workbook';loading.textContent='Opening sheet…';loading.style.display='flex';
 try{if(input.data)FS.writeFile('/tmp/joenotes.ods',decode(input.data));port.postMessage({cmd:'load',id:loadedId,existing:!!input.data});}
 catch{fail('This sheet could not be opened. Your saved workbook has been kept.');}
}
window.addEventListener('message',event=>{
 if(event.source!==parent||event.origin!==location.origin||!event.data||typeof event.data!=='object')return;
 const input=event.data;
 if(input.type==='joecells:load')load(input);
 else if(input.id===loadedId&&port&&input.type==='joecells:flush'){
  flushRevisions.set(input.requestId,revision);
  port.postMessage({cmd:'save',id:loadedId,requestId:input.requestId});
 }
 else if(input.id===loadedId&&input.type==='joecells:persisted'&&Number.isSafeInteger(input.revision)){
  persistedRevision=Math.max(persistedRevision,input.revision);
  for(const waiter of flushWaiters.values())if(waiter.revision!==undefined&&waiter.revision<=persistedRevision)waiter.resolve();
 }
 else if(input.id===loadedId&&port&&input.type==='joecells:dispatch'&&typeof input.command==='string'&&/^\.uno:[A-Za-z0-9]+$/.test(input.command))port.postMessage({cmd:'dispatch',command:input.command});
});
canvas.addEventListener('contextmenu',event=>event.preventDefault());
canvas.addEventListener('keydown',event=>{event.preventDefault();if(!event.metaKey&&!event.ctrlKey&&!event.altKey&&(event.key.length===1||['Backspace','Delete'].includes(event.key)))send({type:'joecells:dirty',id:loadedId,revision:++revision});});
canvas.addEventListener('paste',()=>send({type:'joecells:dirty',id:loadedId,revision:++revision}));
canvas.addEventListener('wheel',event=>event.preventDefault(),{passive:false});
async function previews(pdfBytes,names,used){
 const pdf=await import('./pdf.mjs');pdf.GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.min.mjs',location.href).href;
 const task=pdf.getDocument({data:pdfBytes});const pdfDocument=await task.promise;const result=[];let truncated=false,totalSize=0;
 try{
  for(let number=1;number<=pdfDocument.numPages;number++){
   if(used&&used[number-1]===false)continue;
   if(result.length===50){truncated=true;break;}
   const page=await pdfDocument.getPage(number),natural=page.getViewport({scale:1});
   const scale=Math.min(2,1800/natural.width,2400/natural.height),viewport=page.getViewport({scale});
   const image=document.createElement('canvas');image.width=Math.ceil(viewport.width);image.height=Math.ceil(viewport.height);
   const canvasContext=image.getContext('2d',{willReadFrequently:true});
   await page.render({canvasContext,viewport,canvas:image,background:'rgba(0,0,0,0)'}).promise;
   const pixels=canvasContext.getImageData(0,0,image.width,image.height);
   for(let index=0;index<pixels.data.length;index+=4){
    const red=pixels.data[index],green=pixels.data[index+1],blue=pixels.data[index+2],alpha=pixels.data[index+3];
    // Calc's default black cell text needs contrast on the dark note surface.
    if(alpha&&red===green&&green===blue&&blue<=16){
     pixels.data[index]=224;pixels.data[index+1]=222;pixels.data[index+2]=232;
    }
   }
   canvasContext.putImageData(pixels,0,0);
   let data=image.toDataURL('image/png');
   if(data.length>8*1024*1024)data=image.toDataURL('image/webp',.85);
   if(data.length>8*1024*1024||totalSize+data.length>12*1024*1024){truncated=true;continue;}
   totalSize+=data.length;
   result.push({name:names[number-1]||`Sheet ${number}`,image:data});
  }
  return {result,truncated};
 }finally{await task.destroy();}
}
var Module={canvas,uno_scripts:['./zeta.js','./office_thread.js'],locateFile:(path,prefix)=>(prefix||new URL('./',location.href).href)+path,printErr:message=>console.debug(message),onAbort:()=>fail('The spreadsheet engine stopped. Reopen this sheet to restore its last saved version.')};
function finishFlush(value,justSaved=false){
 if(value.id!==loadedId)return;
 if(!justSaved&&latestSnapshot&&latestSnapshot.revision>persistedRevision)send(latestSnapshot);
 const requestedRevision=flushRevisions.get(value.requestId)??revision;
 flushRevisions.delete(value.requestId);
 send({type:'joecells:flushed',id:value.id,requestId:value.requestId,revision:Math.max(requestedRevision,latestSnapshot?.revision??0)});
 const waiter=flushWaiters.get(value.requestId);
 if(waiter){
  waiter.revision=latestSnapshot?.revision??persistedRevision;
  if(waiter.revision<=persistedRevision)waiter.resolve();
 }
}
function readSnapshot(value){
 const savedRevision=saveRevisions.get(value.saveId)??revision;
 saveRevisions.delete(value.saveId);
 try{
  const bytes=FS.readFile(value.filename);
  FS.unlink(value.filename);
  if(value.id!==loadedId)return;
  latestSnapshot={type:'joecells:saved',id:value.id,revision:savedRevision,saveId:value.saveId,data:encode(bytes)};
  send(latestSnapshot);
  if(value.requestId)finishFlush(value,true);
 }catch(error){
  console.error('JoeCells could not read the ODS workbook snapshot',error);
  flushWaiters.get(value.requestId)?.reject(error);
  send({type:'joecells:error',id:value.id,message:'The sheet could not be saved. Keep it open and try again.'});
 }
}
async function publishPreview(value){
 const isCurrent=()=>loadedId===value.id&&(latestSnapshot?.saveId??null)===value.saveId;
 const previewRevision=latestSnapshot?.revision??0;
 let rendered,warning=value.warning??'';
 try{
  if(value.filename){
   const pdf=FS.readFile(value.filename).slice();
   FS.unlink(value.filename);
   if(!isCurrent())return;
   const preview=await previews(pdf,value.names,value.used);
   rendered=preview.result;
   if(preview.truncated)warning='The workbook is saved. Open it to see additional sheets.';
  }else if(!warning)rendered=[];
 }catch(error){
  console.error('JoeCells could not render the note preview',error);
  warning='The workbook is saved. Its note preview could not be refreshed.';
 }
 if(isCurrent())send({type:'joecells:preview',id:value.id,revision:previewRevision,...(rendered?{previews:rendered}:{}),warning});
}
const script=document.createElement('script');script.src='./soffice.js';script.onerror=()=>fail('The spreadsheet engine could not load. Try reopening this sheet.');
script.onload=()=>Module.uno_main.then(thread=>{
 port=thread;
 port.onmessage=event=>{
  const value=event.data;
  if(value.cmd==='ready'){send({type:'joecells:ready'});if(pendingLoad){const input=pendingLoad;pendingLoad=null;load(input);}}
  else if(value.cmd==='loaded'){canvas.style.visibility='visible';loading.style.display='none';window.dispatchEvent(new Event('resize'));send({type:'joecells:loaded',id:value.id});}
  else if(value.cmd==='dirty')send({type:'joecells:dirty',id:value.id,revision:++revision});
  else if(value.cmd==='suggestion'){const button=document.getElementById('suggestion');button.hidden=!value.suggestion;if(value.suggestion)button.textContent=value.suggestion.address+' → '+value.suggestion.value;}
  else if(value.cmd==='saving'){saveRevisions.set(value.saveId,revision);send({type:'joecells:saving',id:value.id});}
  else if(value.cmd==='exported'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([FS.readFile('/tmp/joenotes-export.'+value.format)]));a.download=workbookName+'.'+value.format;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
  else if(value.cmd==='saved')readSnapshot(value);
  else if(value.cmd==='flushed')finishFlush(value);
  else if(value.cmd==='preview')void publishPreview(value);
  else if(value.cmd==='save-error'){
   saveRevisions.delete(value.saveId);
   flushRevisions.delete(value.requestId);
   flushWaiters.get(value.requestId)?.reject(new Error(value.message));
   send({type:'joecells:error',id:value.id,message:value.message});
  }else if(value.cmd==='warning')send({type:'joecells:warning',id:value.id,message:value.message});
  else if(value.cmd==='error')fail(value.message);
 };
}).catch(()=>fail('The spreadsheet engine could not start. Reopen this sheet to try again.'));
async function loadParts(name){
 const chunks=await Promise.all([0,1].map(async index=>{
  const response=await fetch('./'+name+'.'+index);
  if(!response.ok)throw Error('Engine asset unavailable');
  return response.arrayBuffer();
 }));
 return new Blob(chunks).arrayBuffer();
}
async function startEngine(){
 if(document.querySelector('meta[name="split-engine"]')){
  const [wasm,data]=await Promise.all([loadParts('soffice.wasm'),loadParts('soffice.data')]);
  Module.wasmBinary=new Uint8Array(wasm);
  Module.getPreloadedPackage=()=>data;
 }
 document.body.appendChild(script);
}
startEngine().catch(()=>fail('Could not download the spreadsheet editor. Reopen this sheet when online.'));

document.getElementById('import').onclick=()=>document.getElementById('file').click();
document.getElementById('file').onchange=async event=>{
 const file=event.target.files[0];event.target.value='';
 if(!file||!port||!loadedId||importing)return;
 const id=loadedId;
 const warning=message=>send({type:'joecells:warning',id,message});
 if(file.size>32*1024*1024){warning('Choose a workbook smaller than 32 MB.');return;}
 const extension=file.name.split('.').pop().toLowerCase();
 if(!['ods','xlsx','xls','csv','tsv'].includes(extension))return;
 importing=true;
 const requestId='import:'+crypto.randomUUID();
 let timer;
 try{
  await new Promise((resolve,reject)=>{
   timer=setTimeout(()=>reject(new Error('The previous workbook could not be saved. Try importing again.')),30000);
   flushWaiters.set(requestId,{resolve,reject});
   port.postMessage({cmd:'save',id,requestId});
  });
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(id!==loadedId)return;
  const filename='joenotes-import.'+extension;
  FS.writeFile('/tmp/'+filename,bytes);
  port.postMessage({cmd:'load',id,filename,existing:true});
 }catch(error){
  console.error('JoeCells could not import the workbook',error);
  warning(error.message||'The workbook could not be imported.');
 }finally{
  clearTimeout(timer);
  flushWaiters.delete(requestId);
  importing=false;
 }
};
for(const button of document.querySelectorAll('[data-export]'))button.onclick=()=>port?.postMessage({cmd:'export',format:button.dataset.export});
document.getElementById('scatter').onclick=()=>port?.postMessage({cmd:'scatter'});

document.getElementById('suggestion').onclick=()=>port?.postMessage({cmd:'acceptSuggestion'});

document.getElementById('range').onkeydown=event=>{if(event.key==='Enter'&&/^[A-Za-z]{1,3}[1-9][0-9]{0,6}(?::[A-Za-z]{1,3}[1-9][0-9]{0,6})?$/.test(event.target.value))port?.postMessage({cmd:'selectRange',range:event.target.value});};
