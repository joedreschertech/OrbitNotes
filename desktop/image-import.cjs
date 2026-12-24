'use strict';
const { lookup: lookupDNS } = require('node:dns/promises');
const { isIP } = require('node:net');
const http = require('node:http');
const https = require('node:https');

const MAX_BYTES = 2 * 1024 * 1024;
const ERROR = 'Could not import that image. Choose a public PNG, JPEG, WebP, or GIF image under 2 MB.';

async function beforeTimeout(promise, signal) {
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(new Error('Image import timed out'));
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
  try { return await Promise.race([promise, aborted]); }
  finally { signal.removeEventListener('abort', onAbort); }
}

function publicAddress(address) {
  const family = isIP(address);
  if (family === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113));
  }
  // Global unicast only; exclude documentation, tunneling and embedded IPv4.
  if (family === 6) {
    const normalized = new URL(`http://[${address}]/`).hostname.slice(1, -1).toLowerCase();
    const first = parseInt(normalized.split(':')[0], 16);
    return first >= 0x2000 && first <= 0x3fff &&
      !/^2001:(?:db8|0|10|20)(?=:)/.test(normalized) && !normalized.startsWith('2002:');
  }
  return false;
}

async function destination(raw, lookup) {
  const url = new URL(raw);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || raw.length > 8192) throw new Error('Unsafe image URL');
  const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (!hostname || /(?:^|\.)(?:localhost|local|internal|home|lan)$/.test(hostname)) throw new Error('Local image URL');
  const family = isIP(hostname);
  const addresses = family ? [{ address: hostname, family }] : await lookup(hostname, { all: true, verbatim: true });
  if (!Array.isArray(addresses) || !addresses.length || addresses.some(entry => !publicAddress(entry.address))) throw new Error('Private image address');
  return { url, address: addresses[0].address, family: addresses[0].family };
}

function pinnedRequest(target, signal) {
  return new Promise((resolve, reject) => {
    const request = (target.url.protocol === 'https:' ? https : http).get(target.url, {
      signal,
      headers: { Accept: 'image/png,image/jpeg,image/webp,image/gif', 'User-Agent': 'OrbitNotes-ImageImport' },
      // Do not resolve DNS again between validation and connecting.
      lookup: (_hostname, options, callback) => options.all
        ? callback(null, [{ address: target.address, family: target.family }])
        : callback(null, target.address, target.family),
    }, response => resolve({ status: response.statusCode, headers: { get: name => response.headers[name.toLowerCase()] ?? null }, body: response }));
    request.once('error', reject);
  });
}

function dispose(response) {
  if (typeof response.body?.destroy === 'function') response.body.destroy();
  else if (typeof response.body?.cancel === 'function') response.body.cancel().catch(() => {});
}

function matchingImage(bytes, mime) {
  if (mime === 'image/png') return bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  if (mime === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === 'image/gif') return ['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString('ascii'));
  if (mime === 'image/webp') return bytes.length >= 16 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP' && ['VP8 ', 'VP8L', 'VP8X'].includes(bytes.subarray(12, 16).toString('ascii'));
  return false;
}

async function readImage(response) {
  const mime = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mime) || Number(response.headers.get('content-length')) > MAX_BYTES || !response.body) throw new Error('Invalid image response');
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > MAX_BYTES) throw new Error('Image too large');
    chunks.push(Buffer.from(chunk));
  }
  const bytes = Buffer.concat(chunks);
  if (!matchingImage(bytes, mime)) throw new Error('Invalid image bytes');
  return `data:${mime};base64,${bytes.toString('base64')}`;
}

async function importImageURL(raw, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  let response;
  try {
    if (typeof raw !== 'string') throw new Error('Invalid image URL');
    let current = raw.trim();
    for (let redirects = 0; redirects <= 3; redirects += 1) {
      const target = await beforeTimeout(destination(current, options.lookup || lookupDNS), controller.signal);
      if (controller.signal.aborted) throw new Error('Image import timed out');
      response = await beforeTimeout(options.fetch
        ? options.fetch(target.url.href, { signal: controller.signal, redirect: 'manual', headers: { Accept: 'image/png,image/jpeg,image/webp,image/gif' } })
        : pinnedRequest(target, controller.signal), controller.signal);
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        if (!location || redirects === 3) throw new Error('Invalid image redirect');
        current = new URL(location, target.url).href;
        dispose(response);
        response = null;
        continue;
      }
      if (response.status !== 200) throw new Error('Image request failed');
      const src = await beforeTimeout(readImage(response), controller.signal);
      let alt = target.url.pathname.split('/').pop() || 'Image';
      try { alt = decodeURIComponent(alt); } catch { /* Preserve valid URL text when decoding fails. */ }
      return { ok: true, src, alt: alt.replace(/[\x00-\x1f\x7f]/g, '').slice(0, 500) };
    }
  } catch {
    return { ok: false, error: ERROR };
  } finally {
    clearTimeout(timeout);
    if (response) dispose(response);
  }
  return { ok: false, error: ERROR };
}

module.exports = { importImageURL };
