'use strict';
const {createHash,createHmac,timingSafeEqual,randomBytes}=require('node:crypto');
const COOKIE='joenotes_access';
const MAX_AGE=400*24*60*60;
const WINDOW_MS=15*60*1000;
const MAX_TRACKED_ADDRESSES=10000;
function settings(environment){
 const key=environment.JOENOTES_ACCESS_KEY,signing=environment.JOENOTES_ACCESS_SIGNING_SECRET;
 return typeof key==='string'&&key.length>0&&key.length<=512&&typeof signing==='string'&&signing.length>=32?{key,signing}:null;
}
function equal(left,right){return timingSafeEqual(createHash('sha256').update(left).digest(),createHash('sha256').update(right).digest());}
function signature(payload,config){return createHmac('sha256',config.signing).update(createHash('sha256').update(config.key).digest()).update('.').update(payload).digest('base64url');}
function token(config,now){const payload=Buffer.from(JSON.stringify({v:1,expires:now+MAX_AGE*1000,nonce:randomBytes(16).toString('base64url')})).toString('base64url');return `${payload}.${signature(payload,config)}`;}
function verifyAccessRequest(req,environment=process.env,now=Date.now()){
 const config=settings(environment),cookie=req.headers?.cookie;
 if(!config||typeof cookie!=='string'||cookie.length>16384)return false;
 const matches=cookie.split(';').map(value=>value.trim()).filter(value=>value.startsWith(`${COOKIE}=`));
 if(matches.length!==1)return false;
 const value=matches[0].slice(COOKIE.length+1);
 if(value.length>1024||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(value))return false;
 const [payload,provided]=value.split('.');
 if(!equal(provided,signature(payload,config)))return false;
 try{const parsed=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));return parsed.v===1&&Number.isSafeInteger(parsed.expires)&&parsed.expires>now&&parsed.expires<=now+MAX_AGE*1000&&typeof parsed.nonce==='string'&&parsed.nonce.length===22;}catch{return false;}
}
function sameOrigin(req){
 const headers=req.headers||{};
 if(headers['sec-fetch-site']==='cross-site')return false;
 if(!headers.origin)return true;
 try{const origin=new URL(headers.origin);return ['https:','http:'].includes(origin.protocol)&&origin.host===headers.host&&!origin.username&&!origin.password;}catch{return false;}
}
function parseKey(req){
 if(Number(req.headers?.['content-length'])>2048)return {status:413};
 try{
  const encoded=typeof req.body==='string'?req.body:JSON.stringify(req.body);
  if(!encoded)return {status:400};
  if(Buffer.byteLength(encoded,'utf8')>2048)return {status:413};
  const body=JSON.parse(encoded);
  return body&&typeof body.key==='string'&&body.key.length>0&&body.key.length<=512?{key:body.key}:{status:400};
 }catch{return {status:400};}
}
function address(req){const forwarded=req.headers?.['x-forwarded-for'];return (typeof forwarded==='string'?forwarded.split(',')[0].trim():req.socket?.remoteAddress||'unknown').slice(0,128);}
function createAccessHandler({environment=process.env,now=Date.now}={}){
 // Instance-local defense in depth. Production edge rate limits should also
 // protect this endpoint across serverless instances and distributed callers.
 const attempts=new Map();
 function prune(time){for(const [ip,entry]of attempts)if(entry.expires<=time)attempts.delete(ip);}
 function remember(ip,time){
  const previous=attempts.get(ip);
  if(!previous&&attempts.size>=MAX_TRACKED_ADDRESSES)attempts.delete(attempts.keys().next().value);
  attempts.set(ip,{count:(previous?.count||0)+1,expires:previous?.expires||time+WINDOW_MS});
 }
 return async function access(req,res){
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options','nosniff');
  const reject=(status,message)=>res.status(status).json({ok:false,authorized:false,message});
  if(!['GET','POST'].includes(req.method)){res.setHeader('Allow','GET, POST');return reject(405,'That action is not supported.');}
  if(!sameOrigin(req))return reject(403,'Open Joe Notes to continue.');
  const config=settings(environment);
  if(!config)return reject(503,'Private access is being set up. Please try again shortly.');
  const time=now();
  const approve=()=>{
   const secure=environment.NODE_ENV==='production'||req.headers?.['x-forwarded-proto']==='https';
   res.setHeader('Set-Cookie',`${COOKIE}=${token(config,time)}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; SameSite=Strict${secure?'; Secure':''}`);
   return res.status(200).json({ok:true,authorized:true});
  };
  if(req.method==='GET')return verifyAccessRequest(req,environment,time)?approve():reject(401,'Enter your secret key.');
  prune(time);
  const ip=address(req),entry=attempts.get(ip);
  if(entry&&entry.count>=5){res.setHeader('Retry-After',String(Math.ceil((entry.expires-time)/1000)));return reject(429,'Too many attempts. Please try again in a few minutes.');}
  const parsed=parseKey(req);
  if(parsed.status)return reject(parsed.status,parsed.status===413?'That request is too large.':'Enter a valid secret key.');
  if(!equal(parsed.key,config.key)){remember(ip,time);return reject(401,'That key is not recognized.');}
  attempts.delete(ip);
  return approve();
 };
}
module.exports={createAccessHandler,verifyAccessRequest};
