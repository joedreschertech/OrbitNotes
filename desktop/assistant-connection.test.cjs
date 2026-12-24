const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createAIService}=require('./ai-service.cjs');
const request={requestId:'connection-test',prompt:'Hello',note:{id:'note',title:'Example',content:{type:'doc',content:[]}}};
const credentials={read:()=>({groq:'fixture-groq',nvidia:'fixture-nvidia'}),available:()=>true};
test('normal assistant chat falls back to the other provider after rejected credentials',async()=>{
 const providers=[];
 const assistant=createAIService({credentials,fetch:async url=>{
  providers.push(new URL(url).hostname);
  if(url.includes('groq.com'))return new Response('{}',{status:401});
  return Response.json({choices:[{message:{content:JSON.stringify({reply:'Hello!',placement:'reply',blocks:[]})}}]});
 }});
 const result=await assistant.request(request);
 assert.equal(result.ok,true);
 assert.equal(result.provider,'nvidia');
 assert.deepEqual(providers,['api.groq.com','integrate.api.nvidia.com']);
});
test('two rejected keys yield actionable authentication feedback',async()=>{
 const assistant=createAIService({credentials,fetch:async()=>new Response('{}',{status:401})});
 const result=await assistant.request(request);
 assert.equal(result.ok,false);
 assert.equal(result.retryable,false);
 assert.deepEqual(result.failureReasons,['authentication']);
 assert.match(result.message,/keys were rejected/);
});
