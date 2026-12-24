'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {requestHandwritingVision}=require('./ai-vision.cjs');

const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lWQAAAAASUVORK5CYII=';
const reply=text=>Response.json({choices:[{message:{content:text}}]});
const request=count=>({note:{title:'Synthetic notebook'},prompt:'Read my handwriting',history:[],handwriting:{scope:'pages',pages:Array.from({length:count},(_,i)=>({pageNumber:i+1,label:`Page ${i+1}`,image}))}});

test('keeps vision batches and history within the Groq request budget and preserves page order',async()=>{
 const sent=[];
 const input={...request(5),history:Array.from({length:12},()=>({role:'user',content:'history '.repeat(1000)}))};
 const result=await requestHandwritingVision(input,{keys:{groq:'test'},fetch:async(_url,options)=>{
  const body=JSON.parse(options.body);
  const pages=body.messages.at(-1).content.filter(part=>part.type==='image_url');
  assert.ok(pages.length<=2);
  const output=body.max_completion_tokens;
  const text=JSON.stringify(body.messages.slice(0,-1)).length;
  assert.ok(2048*pages.length+output+text/3<8000);
  sent.push(body.messages.at(-1).content.filter(part=>part.type==='text').slice(1).map(part=>part.text));
  return reply(sent.at(-1).join(', '));
 }});
 assert.equal(result.ok,true);
 assert.deepEqual(sent,[['Page 1','Page 2'],['Page 3','Page 4'],['Page 5']]);
 assert.equal(result.reply,'Page 1, Page 2\n\nPage 3, Page 4\n\nPage 5');
});

test('uses NVIDIA vision when Groq rate limits a notebook request',async()=>{
 const hosts=[];
 const result=await requestHandwritingVision(request(2),{keys:{groq:'test-groq',nvidia:'test-nvidia'},fetch:async(url,options)=>{
  const host=new URL(url).hostname;hosts.push(host);
  if(host==='api.groq.com')return new Response('',{status:429});
  const body=JSON.parse(options.body);
  assert.equal(body.model,'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning');
  assert.equal(body.chat_template_kwargs.enable_thinking,false);
  assert.equal(body.messages.at(-1).content.filter(part=>part.type==='image_url').length,1);
  return reply('A synthetic reading.');
 }});
 assert.equal(result.ok,true);assert.equal(result.provider,'nvidia');
 assert.deepEqual(hosts,['api.groq.com','integrate.api.nvidia.com','integrate.api.nvidia.com']);
});

test('works with only NVIDIA configured',async()=>{
 const result=await requestHandwritingVision(request(1),{keys:{nvidia:'test'},fetch:async()=>reply('Read page 1.')});
 assert.equal(result.ok,true);assert.equal(result.provider,'nvidia');
});

test('distinguishes rejected credentials and rate limits without exposing provider response text',async()=>{
 for(const [status,phrase] of [[401,/reconnect/i],[429,/limit/i]]){
  const result=await requestHandwritingVision(request(1),{keys:{groq:'test'},fetch:async()=>new Response('sensitive provider body',{status})});
  assert.equal(result.ok,false);assert.match(result.message,phrase);assert.doesNotMatch(result.message,/sensitive provider body/);
 }
});

test('does not report a multi-page request as fully read when a later page fails',async()=>{
 let calls=0;
 const result=await requestHandwritingVision(request(3),{keys:{groq:'test'},fetch:async()=>++calls===1?reply('Page one and two.'):new Response('',{status:429})});
 assert.equal(result.ok,true);
 assert.match(result.reply,/Page one and two/);
 assert.match(result.reply,/couldn.t read page 3/i);
 assert.match(result.scope.title,/Pages 1, 2/i);
});

test('stops before calling another provider when cancelled',async()=>{
 const controller=new AbortController();let calls=0;
 const result=await requestHandwritingVision(request(1),{keys:{groq:'test',nvidia:'test'},signal:controller.signal,fetch:async()=>{
  calls++;controller.abort();return new Response('',{status:503});
 }});
 assert.equal(calls,1);assert.equal(result.cancelled,true);
});

test('synthesizes all successfully read batches without resending their images',async()=>{
 const synthesized=[];
 let calls=0;
 const result=await requestHandwritingVision(request(3),{keys:{groq:'test'},fetch:async()=>reply(`Reading ${++calls}.`),synthesize:async(readings,deadline)=>{
  synthesized.push(readings);assert.ok(deadline>Date.now());return 'Combined notebook answer.';
 }});
 assert.equal(result.ok,true);assert.equal(result.reply,'Combined notebook answer.');
 assert.deepEqual(synthesized,[[{pages:[1,2],reply:'Reading 1.'},{pages:[3],reply:'Reading 2.'}]]);
});

test('retains the page readings when the text synthesis provider fails',async()=>{
 const result=await requestHandwritingVision(request(3),{keys:{groq:'test'},fetch:async()=>reply('Page reading.'),synthesize:async()=>{throw new Error('Offline');}});
 assert.equal(result.ok,true);assert.equal(result.reply,'Page reading.\n\nPage reading.');
});
