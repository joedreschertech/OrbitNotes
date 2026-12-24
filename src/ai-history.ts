import {accountKey} from './cloud/browser-account';
import type {AIContext,AIResult} from './ai-types';
export type ChatMessage={id:string;role:'user'|'assistant';content:string;result?:Extract<AIResult,{ok:true}>;context?:AIContext;inserted?:boolean;workspaceApplied?:boolean;workspaceReceipt?:string[]};
export type AIChat={id:string;noteId:string;noteTitle:string;updatedAt:number;messages:ChatMessage[]};
const key='joenotes.ai-history.v1';
export function createChat(noteId:string,noteTitle:string):AIChat{return{id:crypto.randomUUID(),noteId,noteTitle,updatedAt:Date.now(),messages:[]};}
export function addChatMessage(chat:AIChat,message:ChatMessage):AIChat{return{...chat,updatedAt:Date.now(),messages:[...chat.messages,message]};}
export function chatTitle(chat:AIChat){return(chat.messages.find(m=>m.role==='user')?.content||'New chat').replace(/\s+/g,' ').slice(0,72);}
export function parseChatHistory(input:unknown):AIChat[]{
 try{
  const value=typeof input==='string'?JSON.parse(input):input;
  if(!Array.isArray(value))return[];
  return value.filter((chat):chat is AIChat=>!!chat&&typeof chat.id==='string'&&typeof chat.noteId==='string'&&typeof chat.noteTitle==='string'&&Number.isFinite(chat.updatedAt)&&Array.isArray(chat.messages)&&chat.messages.every((m:ChatMessage)=>!!m&&typeof m.id==='string'&&(m.role==='user'||m.role==='assistant')&&typeof m.content==='string'));
 }catch{return[];}
}
export async function readChatHistory(){
 if(window.joeDesktop?.readAIHistory)return parseChatHistory(await window.joeDesktop.readAIHistory());
 return parseChatHistory(localStorage.getItem(accountKey(key)));
}
export async function writeChatHistory(chats:AIChat[]){
 const json=JSON.stringify(chats.map(chat=>({...chat,messages:chat.messages.map(({context:_,...message})=>message)})));
 if(window.joeDesktop?.writeAIHistory){const result=await window.joeDesktop.writeAIHistory(json);if(!result.ok)throw new Error(result.error||'Unable to save chat history.');}
 else localStorage.setItem(accountKey(key),json);
}
