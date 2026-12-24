const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readGroqKeys,createGroqTransport}=require('../server/groq-keyring.cjs');
const groq='https://api.groq.com/openai/v1/chat/completions';
const keys=['test-key-a','test-key-b','test-key-c'];
test('loads configured Groq keys and retains the original as fallback',()=>{
 assert.deepEqual(readGroqKeys({GROQ_API_KEYS:JSON.stringify([...keys,keys[0],null,'bad key']),GROQ_API_KEY:'old-groq-key'}),[...keys,'old-groq-key']);
 assert.deepEqual(readGroqKeys({GROQ_API_KEYS:'invalid',GROQ_API_KEY:'old-groq-key'}),['old-groq-key']);
});
test('tries another key for rejected credentials or rate limits',async()=>{
 const tried=[];
 const transport=createGroqTransport(keys,async(url,options)=>{
  tried.push(options.headers.Authorization);
  return new Response('{}',{status:tried.length===1?401:tried.length===2?429:200});
 });
 assert.equal((await transport(groq,{headers:{Authorization:'Bearer test-key-a'}})).status,200);
 assert.deepEqual(tried,keys.map(key=>'Bearer '+key));
});
test('leaves other destinations and request errors alone',async()=>{
 const calls=[];
 const transport=createGroqTransport(keys,async(url,options)=>{
  calls.push([url,options.headers.Authorization]);
  return new Response('{}',{status:400});
 });
 const options={headers:{Authorization:'Bearer original'}};
 await transport('https://integrate.api.nvidia.com/v1/chat/completions',options);
 await transport(groq,options);
 assert.deepEqual(calls,[['https://integrate.api.nvidia.com/v1/chat/completions','Bearer original'],[groq,'Bearer test-key-a']]);
});
