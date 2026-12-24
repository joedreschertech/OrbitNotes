import type {Vault} from '../vault';
import {parseRemoteWorkspace} from './config';
export const CLOUD_RAW_BYTES_LIMIT=134217728;
export const CLOUD_BASE64_LENGTH_LIMIT=180000000;
export type EncodedWorkspace={encoding:'gzip-base64';payload:string;content_hash:string;raw_bytes:number};
const invalid=()=>new Error('The cloud snapshot failed its integrity check. Your local notes are preserved.');
async function hash(bytes:Uint8Array<ArrayBuffer>){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');}
function base64(bytes:Uint8Array){let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(binary);}
async function collect(stream:ReadableStream<Uint8Array>,limit:number){
 const reader=stream.getReader(),chunks:Uint8Array[]=[];let length=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>limit)throw invalid();chunks.push(value);}}
 catch(error){await reader.cancel().catch(()=>{});throw error;}finally{reader.releaseLock();}
 const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return bytes;
}
export async function encodeWorkspace(vault:Vault):Promise<EncodedWorkspace>{
 const raw=new TextEncoder().encode(JSON.stringify(vault));if(raw.length>CLOUD_RAW_BYTES_LIMIT)throw new Error('This cloud workspace exceeds the supported snapshot size. Your notes remain saved locally.');
 const compressed=await collect(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip')),CLOUD_BASE64_LENGTH_LIMIT*3/4);
 return {encoding:'gzip-base64',payload:base64(compressed),content_hash:await hash(raw),raw_bytes:raw.length};
}
export async function decodeWorkspace(value:unknown,revision:number){
 const row=value as Partial<EncodedWorkspace>|null;
 if(!row||row.encoding!=='gzip-base64'||typeof row.payload!=='string'||!row.payload.length||row.payload.length>CLOUD_BASE64_LENGTH_LIMIT||row.payload.length%4!==0||! /^[A-Za-z0-9+/]*={0,2}$/.test(row.payload)||typeof row.content_hash!=='string'||!/^[a-f0-9]{64}$/.test(row.content_hash)||!Number.isSafeInteger(row.raw_bytes)||(row.raw_bytes as number)<=0||(row.raw_bytes as number)>CLOUD_RAW_BYTES_LIMIT)throw invalid();
 const binary=atob(row.payload),compressed=Uint8Array.from(binary,c=>c.charCodeAt(0));
 let raw:Uint8Array<ArrayBuffer>;
 try{raw=await collect(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')),row.raw_bytes!);}catch{throw invalid();}
 if(raw.length!==row.raw_bytes||await hash(raw)!==row.content_hash)throw invalid();
 let vault:unknown;try{vault=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{throw invalid();}
 return parseRemoteWorkspace({vault,revision});
}
