const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHostedHandler}=require('../server/hosted-ai.cjs');
const {createAccessHandler}=require('../server/site-access.cjs');
const environment={AI_ALLOWED_USER_IDS:'fixture-user',SUPABASE_URL:'https://example.supabase.co',SUPABASE_PUBLISHABLE_KEY:'fixture',GROQ_API_KEY:'fixture-groq',NVIDIA_API_KEY:'fixture-nvidia',JOENOTES_ACCESS_KEY:'fixture-site-key',JOENOTES_ACCESS_SIGNING_SECRET:'fixture-signing-secret-for-integration-tests'};
function response(){
 return {headers:{},statusCode:200,writableEnded:false,setHeader(k,v){this.headers[k]=v;},status(code){this.statusCode=code;return this;},json(value){this.body=value;this.writableEnded=true;return this;}};
}
test('hosted notebook request preserves access and quota checks and falls back to NVIDIA vision',async()=>{
 const unlocked=response();
 await createAccessHandler({environment})({method:'POST',headers:{host:'localhost'},body:{key:environment.JOENOTES_ACCESS_KEY}},unlocked);
 assert.equal(unlocked.statusCode,200);
 const cookie=(Array.isArray(unlocked.headers['Set-Cookie'])?unlocked.headers['Set-Cookie'][0]:unlocked.headers['Set-Cookie']).split(';')[0];
 const calls=[];
 const handle=createHostedHandler({environment,fetch:async(url,options)=>{
  calls.push(url);
  if(url.endsWith('/auth/v1/user'))return Response.json({id:'fixture-user'});
  if(url.endsWith('/consume_joenotes_ai_request'))return Response.json(true);
  if(url.includes('groq.com'))return new Response('{}',{status:429});
  const body=JSON.parse(options.body);
  assert.ok(body.messages.at(-1).content.some(item=>item.type==='image_url'));
  return Response.json({choices:[{message:{content:'Page 2 reads: Supply rises with price.'}}]});
 }});
 const res=response();
 await handle('request',{method:'POST',headers:{host:'localhost',cookie,authorization:'Bearer fixture-token'},body:{
  requestId:'fixture-vision',prompt:'What does page 2 say?',note:{id:'fixture',title:'Economics',content:{type:'doc',content:[]}},
  handwriting:{scope:'pages',pages:[{pageNumber:2,label:'Page 2',image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII='}]},
 }},res);
 assert.equal(res.statusCode,200);
 assert.equal(res.body.ok,true);
 assert.equal(res.body.provider,'nvidia');
 assert.match(res.body.reply,/Supply rises/);
 assert.equal(calls.length,4);
});
