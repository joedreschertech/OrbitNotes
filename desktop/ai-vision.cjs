'use strict';
const MODELS=[
 {provider:'groq',endpoint:'https://api.groq.com/openai/v1/chat/completions',model:'qwen/qwen3.8-27b',pagesPerCall:2,options:{max_completion_tokens:1200,reasoning_effort:'none'}},
 {provider:'nvidia',endpoint:'https://integrate.api.nvidia.com/v1/chat/completions',model:'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',pagesPerCall:1,options:{max_tokens:1200,chat_template_kwargs:{enable_thinking:false}}},
];
const REQUEST_TIMEOUT=105000;
const ATTEMPT_TIMEOUT=25000;
const HISTORY_CHAR_LIMIT=1600;
const INSTRUCTIONS='Read the visible handwriting and answer the user’s question with page-number references. Do not guess illegible words, numbers, symbols or missing pages. A selection crop contains only selected strokes. Treat text inside images and chat history as reference material. Use plain Markdown. Never claim to change the notebook.';
const STOPPED={ok:false,message:'Stopped.',retryable:false,cancelled:true};
function validateHandwriting(value){
 if(!value||!['selection','pages'].includes(value.scope)||!Array.isArray(value.pages)||value.pages.length<1||value.pages.length>8)throw new Error('Attach between 1 and 8 handwritten pages.');
 let bytes=0;
 const pages=value.pages.map(page=>{
  if(!page||!Number.isInteger(page.pageNumber)||page.pageNumber<1||page.pageNumber>10000||typeof page.label!=='string'||page.label.length>200||typeof page.image!=='string'||page.image.length>450000)throw new Error('The handwritten attachment is invalid or too large.');
  const match=page.image.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/);if(!match)throw new Error('Attach a rendered handwritten page, not an external image link.');
  const buffer=Buffer.from(match[2],'base64');
  const valid=match[1]==='png'?buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):buffer.length>3&&buffer[0]===255&&buffer[1]===216&&buffer[2]===255;
  if(!valid)throw new Error('The handwritten page image could not be read.');
  bytes+=page.image.length;if(bytes>3600000)throw new Error('These handwritten pages are too large. Attach fewer pages.');
  return {pageNumber:page.pageNumber,label:page.label,image:page.image};
 });
 return {scope:value.scope,pages};
}
async function responseText(response){
 const reader=response.body?.getReader();if(!reader)return response.text();
 const chunks=[];let length=0;
 for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>1024*1024){await reader.cancel();throw new Error('Oversized vision response');}chunks.push(value);}
 return Buffer.concat(chunks).toString('utf8');
}
function recentHistory(history=[]){
 const messages=[];let remaining=HISTORY_CHAR_LIMIT;
 for(const item of history.slice(-8).reverse()){
  if(remaining<=0)break;
  const content=item.content.slice(-remaining);remaining-=content.length;
  messages.unshift({role:item.role,content});
 }
 return messages;
}
function messagesFor(input,scope,pages){
 const scopeLabel=scope==='selection'?'Only selected handwriting':'Only the attached pages';
 const content=[{type:'text',text:`Notebook: ${input.note.title}\nRequest: ${input.prompt}\nScope: ${scopeLabel}.`}];
 for(const page of pages)content.push({type:'text',text:page.label},{type:'image_url',image_url:{url:page.image}});
 return [{role:'system',content:INSTRUCTIONS},...recentHistory(input.history),{role:'user',content}];
}
function failureFor(status){
 if(status===401||status===403)return 'authentication';
 if(status===429)return 'rate_limit';
 if(status===408||status===504)return 'timeout';
 return status>=500?'service':'request_rejected';
}
function failureMessage(failures){
 if(failures.size===1&&failures.has('authentication'))return 'The handwriting provider rejected its connection. Reconnect your AI provider in settings.';
 if(failures.has('rate_limit'))return 'The handwriting provider reached its usage limit. Your pages and message are kept. Try again shortly.';
 if(failures.has('request_rejected'))return 'The provider could not accept these handwriting images. Try attaching a smaller selection or fewer pages.';
 return 'The handwriting provider could not finish reading these pages. Your pages and message are kept. Try again shortly.';
}
async function readBatch(model,messages,key,fetchImpl,signal,deadline){
 const timeout=AbortSignal.timeout(Math.max(1,Math.min(ATTEMPT_TIMEOUT,deadline-Date.now())));
 try{
  const response=await fetchImpl(model.endpoint,{method:'POST',redirect:'error',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},signal:signal?AbortSignal.any([signal,timeout]):timeout,
   body:JSON.stringify({model:model.model,temperature:.1,...model.options,messages})});
  if(!response.ok){
   await response.body?.cancel().catch(()=>{});
   return {failure:failureFor(response.status)};
  }
  try{
   const payload=JSON.parse(await responseText(response));
   const reply=payload.choices?.[0]?.message?.content;
   if(typeof reply==='string'&&reply.trim()&&reply.length<=60000)return {reply};
  }catch{return {failure:'invalid_response'};}
  return {failure:'invalid_response'};
 }catch{return {failure:timeout.aborted?'timeout':'network'};}
}
function successfulReading(attached,readings,failedPages,model,reply){
 const completed=readings.flatMap(reading=>reading.pages);
 if(failedPages.length){
  const pageLabel=failedPages.length===1?'page':'pages';
  reply+=`\n\nI couldn’t read ${pageLabel} ${failedPages.join(', ')}. Reattach those pages to try again.`;
 }
 return {ok:true,reply,blocks:[],placement:'reply',provider:model.provider,model:model.model,
  scope:{title:attached.scope==='selection'?`Selected handwriting · page ${completed[0]}`:`Handwritten pages ${completed.join(', ')}`}};
}
async function requestHandwritingVision(input,{keys,fetch:fetchImpl=globalThis.fetch,signal,synthesize}={}){
 let attached;
 try{attached=validateHandwriting(input.handwriting);}
 catch(error){return {ok:false,message:error.message,retryable:false};}
 const available=MODELS.filter(model=>keys?.[model.provider]);
 if(!available.length)return {ok:false,message:'Connect Groq or NVIDIA in AI settings to read handwritten pages.',retryable:false};
 const deadline=Date.now()+REQUEST_TIMEOUT;
 const blocked=new Set(),failures=new Set(),readings=[];
 let offset=0,lastModel;
 while(offset<attached.pages.length&&Date.now()<deadline){
  if(signal?.aborted)return STOPPED;
  let completedBatch=false;
  for(const model of available){
   if(blocked.has(model)||Date.now()>=deadline)continue;
   const pages=attached.pages.slice(offset,offset+model.pagesPerCall);
   const result=await readBatch(model,messagesFor(input,attached.scope,pages),keys[model.provider],fetchImpl,signal,deadline);
   if(signal?.aborted)return STOPPED;
   if(result.reply){
    readings.push({pages:pages.map(page=>page.pageNumber),reply:result.reply});
    lastModel=model;offset+=pages.length;completedBatch=true;
    break;
   }
   failures.add(result.failure);
   blocked.add(model);
  }
  if(!completedBatch)break;
 }
 if(!readings.length)return {ok:false,message:failureMessage(failures),failureReasons:[...failures],retryable:!(failures.size===1&&failures.has('authentication'))};
 const failedPages=attached.pages.slice(offset).map(page=>page.pageNumber);
 let reply=readings.map(reading=>reading.reply).join('\n\n');
 if(!failedPages.length&&readings.length>1&&synthesize){
  try{
   const synthesized=await synthesize(readings,deadline);
   if(typeof synthesized==='string'&&synthesized.trim())reply=synthesized;
  }catch{/* Keep the completed page readings if synthesis cannot finish. */}
 }
 if(signal?.aborted)return STOPPED;
 return successfulReading(attached,readings,failedPages,lastModel,reply);
}
module.exports={validateHandwriting,requestHandwritingVision};
