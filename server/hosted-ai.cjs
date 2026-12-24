'use strict';
const {createAIService} = require('../desktop/ai-service.cjs');
const {prepareInput} = require('../desktop/ai-context.cjs');

const {validateHandwriting} = require('../desktop/ai-vision.cjs');
const {readGroqKeys,createGroqTransport} = require('./groq-keyring.cjs');
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_DURATION = 120000;
const failure = (message, retryable = false) => ({ok:false,message,retryable});
function providerKeys(environment, groqKey) {
  return Object.fromEntries([['groq',groqKey],['nvidia',environment.NVIDIA_API_KEY]]
    .filter(([,value]) => typeof value === 'string' && value.length >= 8 && value.length <= 500 && !/[\s\u0000-\u001f]/.test(value)));
}
function config(environment) {
  const url = environment.SUPABASE_URL || environment.VITE_SUPABASE_URL;
  const key = environment.SUPABASE_PUBLISHABLE_KEY || environment.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (typeof url !== 'string' || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) || !key) return null;
  return {url:url.replace(/\/$/,''),key};
}
function sameOrigin(req) {
  if (!req.headers.origin) return req.headers['sec-fetch-site'] !== 'cross-site';
  try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
}
async function authenticate(req, settings, fetchImpl) {
  const token = req.headers.authorization;
  if (typeof token !== 'string' || !/^Bearer [A-Za-z0-9._~-]{8,8192}$/.test(token)) return null;
  const headers = {apikey:settings.key,Authorization:token,'Content-Type':'application/json'};
  const response = await fetchImpl(`${settings.url}/auth/v1/user`,{headers,redirect:'error',signal:AbortSignal.timeout(8000)});
  if ([401,403].includes(response.status)) return null;
  if (!response.ok) throw new Error('Authentication service unavailable');
  const user = await response.json();
  return typeof user.id === 'string' && user.id ? {user,headers} : null;
}
function parseRequest(req) {
  const length = Number(req.headers['content-length']);
  if (Number.isFinite(length) && length > MAX_BYTES) throw new RangeError();
  const encoded = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
  if (!encoded || Buffer.byteLength(encoded,'utf8') > MAX_BYTES) throw new RangeError();
  const input = typeof req.body === 'string' ? JSON.parse(encoded) : req.body;
  if (typeof input?.prompt === 'string' && input.prompt.length > 20000) throw new RangeError();
  if (Array.isArray(input?.history) && input.history.length > 100) throw new RangeError();
  prepareInput(input);
  if(input.handwriting)validateHandwriting(input.handwriting);
  return input;
}
async function executeRequest(req, res, input, keys, fetchImpl, createService, groqKeys) {
  const controller = new AbortController();
  let calls = 0;
  // Each request owns its context cache and usage tracker. Never retain one
  // user's source material in an instance reused for another signed-in user.
  const fetchWithKeyring = createGroqTransport(groqKeys, async(url,options)=>{
    if (++calls > 12) throw new Error('Request work limit exceeded');
    return fetchImpl(url,{...options,signal:AbortSignal.any([controller.signal,options.signal])});
  });
  const service = createService({credentials:{read:()=>({...keys}),available:()=>true},fetch:fetchWithKeyring});
  const stop = () => { controller.abort(); service.cancel(input.requestId); };
  const onClose = () => { if (!res.writableEnded) stop(); };
  req.once?.('aborted',stop);
  res.once?.('close',onClose);
  const timer = setTimeout(stop,MAX_DURATION);
  try { return await service.request(input); }
  finally { clearTimeout(timer); req.removeListener?.('aborted',stop); res.removeListener?.('close',onClose); }
}
function createHostedHandler({environment = process.env,fetch:fetchImpl = globalThis.fetch,createService = createAIService} = {}) {
  let nextGroqKey = 0;
  return async function handle(operation,req,res) {
    res.setHeader('Cache-Control','private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options','nosniff');
    const send = (status,value) => res.status(status).json(value);
    if (req.method !== (operation === 'request' ? 'POST' : 'GET')) {
      res.setHeader('Allow',operation === 'request' ? 'POST' : 'GET');
      return send(405,failure('That action is not supported.'));
    }
    if (!sameOrigin(req)) return send(403,failure('Open OrbitNotes to use the assistant.'));
    const settings = config(environment);
    if (!settings) return send(503,failure('The AI connection is being set up. Please try again shortly.',true));

    try {
      const identity = await authenticate(req,settings,fetchImpl);
      if (!identity) return send(401,failure('Sign in to OrbitNotes to use AI.'));
      const allowedUsers = environment.AI_ALLOWED_USER_IDS?.split(',').map(value=>value.trim()).filter(Boolean);
      // New public accounts never inherit provider access. Email confirmation is
      // disabled for username-based accounts, so an email alone is not trusted.
      if (!allowedUsers?.includes(identity.user.id)) return send(403,failure('AI is not enabled for this account.'));
      const allowed = environment.JOENOTES_AI_ALLOWED_EMAILS?.split(',').map(value=>value.trim().toLowerCase()).filter(Boolean);
      if (allowed?.length && !allowed.includes(identity.user.email?.toLowerCase())) return send(403,failure('AI is not enabled for this account.'));
      const groqKeys = readGroqKeys(environment);
      const keys = providerKeys(environment,groqKeys[0]);
      const service = () => createService({credentials:{read:()=>({...keys}),available:()=>true},fetch:fetchImpl});
      if (operation === 'status') return send(200,await service().status());
      if (operation === 'usage') return send(200,service().usage());
      if (!Object.keys(keys).length) return send(503,failure('The AI connection is being set up. Please try again shortly.',true));
      let input;
      try { input = parseRequest(req); }
      catch (error) { return send(error instanceof RangeError ? 413 : 400,failure(error instanceof RangeError ? 'This AI message is too large. Select a smaller part of the note and retry.' : 'The note or message could not be read. Reopen it and try again.')); }
      const quota = await fetchImpl(`${settings.url}/rest/v1/rpc/consume_joenotes_ai_request`,{
        method:'POST',headers:identity.headers,body:'{}',redirect:'error',signal:AbortSignal.timeout(8000),
      });
      if (!quota.ok) return send(503,failure('AI is temporarily unavailable. Your message is kept; try again shortly.',true));
      if (await quota.json() !== true) {
        res.setHeader('Retry-After','60');
        return send(429,failure('You have reached the AI request limit. Your message is kept; try again later.',true));
      }
      const offset = groqKeys.length ? nextGroqKey++ % groqKeys.length : 0;
      const orderedGroqKeys = [...groqKeys.slice(offset),...groqKeys.slice(0,offset)];
      return send(200,await executeRequest(req,res,input,keys,fetchImpl,createService,orderedGroqKeys));
    } catch {
      return send(503,failure('AI could not connect. Your message is kept; try again shortly.',true));
    }
  };
}
module.exports = {createHostedHandler};
