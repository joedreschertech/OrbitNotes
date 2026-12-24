'use strict';
const fs = require('node:fs');
const path = require('node:path');
// These are observed rate-limit windows, not account credits or a prediction of
// how many questions remain. Providers that omit headers remain unknown.
const PROVIDERS = ['groq', 'nvidia'];
const MAX_MODELS = 12;
const MAX_AGE = 60000;
function numeric(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const result = Number(value);
  return Number.isFinite(result) && result >= 0 ? result : null;
}
function duration(value) {
  if (!value || value.length > 100) return null;
  if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value) * 1000;
  const units = {ms:1,s:1000,m:60000,h:3600000,d:86400000};
  let total = 0, end = 0;
  for (const match of value.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h|d)/g)) {
    if (match.index !== end) return null;
    total += Number(match[1]) * units[match[2]]; end = match.index + match[0].length;
  }
  return end === value.length && total <= 7 * 86400000 ? total : null;
}
function retryAt(headers, now) {
  const value = headers?.get('retry-after');
  const delay = duration(value);
  if (delay !== null && delay > 0) return now + Math.min(delay, 3600000);
  const date = Date.parse(value || '');
  return Number.isFinite(date) && date > now ? Math.min(date, now + 3600000) : now + 60000;
}
function readWindows(headers, now) {
  return ['requests','tokens'].flatMap(kind => {
    const limit = numeric(headers?.get(`x-ratelimit-limit-${kind}`));
    const remaining = numeric(headers?.get(`x-ratelimit-remaining-${kind}`));
    if (!limit || remaining === null) return [];
    const delay = duration(headers?.get(`x-ratelimit-reset-${kind}`));
    return [{kind,limit,remaining:Math.min(remaining,limit),resetAt:delay === null ? null : now + delay,observedAt:now}];
  });
}
function modelSnapshot(record, now) {
  const fresh = record.windows.filter(window => now < (window.resetAt ?? window.observedAt + MAX_AGE));
  // An elapsed reset is not evidence of a refill. Retain the last actual
  // observation when there is no current window, and label it accordingly.
  const windows = fresh.length ? fresh : record.windows;
  const limitedUntil = record.limitedUntil > now ? record.limitedUntil : null;
  const remainingFraction = limitedUntil ? 0 : windows.length ? Math.min(...windows.map(window=>window.remaining/window.limit)) : null;
  return {model:record.model,remainingFraction,state:limitedUntil ? 'limited' : remainingFraction === null ? 'unknown' : 'reported',limitedUntil,
    stale:!limitedUntil && windows.length > 0 && fresh.length === 0,
    windows:record.windows.map(window=>({...window,stale:!fresh.includes(window)})),totalTokens:record.totalTokens};
}
function providerSnapshot(records, now) {
  const models = records.map(record=>modelSnapshot(record,now));
  const available = models.filter(model=>model.remainingFraction !== null);
  const current = available.filter(model=>!model.stale);
  const reported = current.length ? current : available;
  // Fallback models are alternatives. Adding their quotas would double-count
  // shared organization limits, so expose the best observed headroom instead.
  const remainingFraction = reported.length ? Math.max(...reported.map(model=>model.remainingFraction)) : null;
  const state = models.length && models.every(model=>model.state === 'limited') ? 'limited' : remainingFraction === null ? 'unknown' : 'reported';
  const resets = models.flatMap(model=>[model.limitedUntil,...model.windows.map(window=>window.resetAt)]).filter(value=>value !== null && value > now);
  return {remainingFraction,state,stale:reported.length > 0 && reported.every(model=>model.stale),...(resets.length ? {resetAt:Math.min(...resets)} : {}),models,totalTokens:models.reduce((sum,model)=>sum+model.totalTokens,0)};
}
const finite = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
function readSaved(file) {
  const empty = {records:{groq:[],nvidia:[]},updatedAt:null};
  if (!file) return empty;
  try {
    if (fs.statSync(file).size > 32768) return empty;
    const saved = JSON.parse(fs.readFileSync(file,'utf8'));
    if (saved?.version !== 1 || !saved.records || !finite(saved.updatedAt)) return empty;
    const records = Object.fromEntries(PROVIDERS.map(provider=>[provider,(Array.isArray(saved.records[provider]) ? saved.records[provider] : []).slice(-MAX_MODELS).flatMap(record=>{
      if (!record || typeof record.model !== 'string' || !/^[\w./:-]{1,200}$/.test(record.model)) return [];
      const windows = (Array.isArray(record.windows) ? record.windows : []).slice(-2).flatMap(window=>{
        if (!window || !['tokens','requests'].includes(window.kind) || !finite(window.limit) || !window.limit || !finite(window.remaining) || !finite(window.observedAt) || !(window.resetAt === null || finite(window.resetAt))) return [];
        return [{kind:window.kind,limit:window.limit,remaining:Math.min(window.limit,window.remaining),observedAt:window.observedAt,resetAt:window.resetAt}];
      });
      return [{model:record.model,windows,limitedUntil:finite(record.limitedUntil) ? record.limitedUntil : null,totalTokens:Number.isSafeInteger(record.totalTokens) && record.totalTokens >= 0 ? record.totalTokens : 0}];
    })]));
    return {records,updatedAt:saved.updatedAt};
  } catch { return empty; } // Missing or damaged telemetry must not block notes or AI.
}
function createUsageTracker({now = Date.now,onChange,directory,onPersistenceError} = {}) {
  const file = directory ? path.join(directory,'ai-usage.json') : null;
  let {records,updatedAt} = readSaved(file);
  function persist() {
    if (!file) return;
    const temporary = `${file}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(directory,{recursive:true,mode:0o700});
      fs.writeFileSync(temporary,JSON.stringify({version:1,records,updatedAt}),{mode:0o600});
      fs.chmodSync(temporary,0o600);
      fs.renameSync(temporary,file);
    } catch (error) {
      try { fs.unlinkSync(temporary); } catch { /* Temporary file may not exist. */ }
      try { onPersistenceError?.(error); } catch { /* Telemetry is noncritical. */ }
    }
  }
  function snapshot() {
    const time = now();
    return {updatedAt,providers:Object.fromEntries(PROVIDERS.map(provider=>[provider,providerSnapshot(records[provider],time)]))};
  }
  function update(provider,model,change) {
    if (!PROVIDERS.includes(provider) || typeof model !== 'string' || !/^[\w./:-]{1,200}$/.test(model)) return;
    const previous = records[provider].find(record=>record.model === model) || {model,windows:[],limitedUntil:null,totalTokens:0};
    records = {...records,[provider]:[...records[provider].filter(record=>record.model !== model),change(previous)].slice(-MAX_MODELS)};
    updatedAt = now();
    persist();
    // UI subscribers must never interrupt an otherwise valid AI request.
    try { onChange?.(snapshot()); } catch { /* Observation remains available through snapshot(). */ }
  }
  function observe(provider,model,response) {
    const time = now();
    const observed = readWindows(response.headers,time);
    update(provider,model,previous=>({...previous,windows:[...previous.windows.filter(window=>!observed.some(next=>next.kind === window.kind)),...observed],limitedUntil:response.status === 429 ? retryAt(response.headers,time) : null}));
  }
  function recordTokens(provider,model,usage) {
    const count = usage?.total_tokens;
    if (!Number.isSafeInteger(count) || count < 0) return;
    update(provider,model,previous=>({...previous,totalTokens:Math.min(Number.MAX_SAFE_INTEGER,previous.totalTokens + count)}));
  }
  function reset(provider) {
    if (!PROVIDERS.includes(provider)) return;
    records = {...records,[provider]:[]}; updatedAt = now();
    persist();
    try { onChange?.(snapshot()); } catch { /* Observation remains available through snapshot(). */ }
  }
  return {snapshot,observe,recordTokens,reset};
}
module.exports = {createUsageTracker};
