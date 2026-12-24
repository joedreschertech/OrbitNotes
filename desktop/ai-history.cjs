'use strict';
const fs=require('node:fs');const path=require('node:path');
const {atomicWrite}=require('./storage.cjs');
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const name=value=>typeof value==='string'&&value.length>0&&value.length<=200;
function validateHistory(raw){
 if(typeof raw!=='string'||Buffer.byteLength(raw)>64*1024*1024)throw Error('Chat history storage is full. Export or remove older conversations.');
 const threads=JSON.parse(raw);
 if(!Array.isArray(threads)||threads.length>10000)throw Error('Invalid chat history.');
 const ids=new Set();
 for(const thread of threads){
  if(!record(thread)||!name(thread.id)||ids.has(thread.id)||!name(thread.noteId)||typeof thread.noteTitle!=='string'||thread.noteTitle.length>200||!Number.isFinite(thread.updatedAt)||!Array.isArray(thread.messages)||thread.messages.length>20000)throw Error('Invalid conversation.');
  ids.add(thread.id);const messages=new Set();
  for(const message of thread.messages){
   if(!record(message)||!name(message.id)||messages.has(message.id)||!['user','assistant'].includes(message.role)||typeof message.content!=='string')throw Error('Invalid chat message.');
   messages.add(message.id);
  }
 }
 return threads;
}
function readAIHistory(directory){
 const filename=path.join(directory,'ai-history.json');
 try{if(!fs.existsSync(filename))return[];if(fs.statSync(filename).size>64*1024*1024)throw Error('Chat history is too large.');return validateHistory(fs.readFileSync(filename,'utf8'));}
 catch{return[];}
}
function writeAIHistory(directory,raw){
 try{
  validateHistory(raw);const filename=path.join(directory,'ai-history.json');
  if(fs.existsSync(filename)){
   try{if(fs.statSync(filename).size>64*1024*1024)throw Error();validateHistory(fs.readFileSync(filename,'utf8'));}
   catch{return{ok:false,error:'Your existing chat history could not be read and has been preserved. Move ai-history.json aside before saving a new history.'};}
  }
  fs.mkdirSync(directory,{recursive:true,mode:0o700});atomicWrite(filename,raw);return{ok:true};
 }
 catch(error){return{ok:false,error:error instanceof SyntaxError?'Chat history could not be saved.':error.message};}
}
module.exports={readAIHistory,writeAIHistory,validateHistory};
