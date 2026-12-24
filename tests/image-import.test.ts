import { describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';
const { importImageURL } = createRequire(import.meta.url)('../desktop/image-import.cjs');
const https = createRequire(import.meta.url)('node:https');
const http = createRequire(import.meta.url)('node:http');
const lookup = vi.fn(async () => [{ address: '8.8.8.8', family: 4 }]);
const png = Buffer.from('89504e470d0a1a0a00000000', 'hex');
const options = (response: Response) => ({ lookup, fetch: vi.fn(async () => response) });

describe('remote image import', () => {
  it('embeds a public PNG without depending on its extension', async () => {
    const result = await importImageURL('https://images.example/photo?id=1', options(new Response(png, { headers: { 'content-type': 'image/png' } })));
    expect(result).toEqual({ ok: true, src: `data:image/png;base64,${png.toString('base64')}`, alt: 'photo' });
  });
  it('accepts WebP and normalizes MIME parameters', async () => {
    const bytes = Buffer.from('RIFF1234WEBPVP8 data');
    const result = await importImageURL('https://images.example/a.webp', options(new Response(bytes, { headers: { 'content-type': 'image/webp; charset=binary' } })));
    expect(result.ok).toBe(true);
    expect(result.src).toBe(`data:image/webp;base64,${bytes.toString('base64')}`);
  });
  it.each(['file:///tmp/a.png', 'javascript:alert(1)', 'http://localhost/a', 'http://foo.local/a', 'http://127.0.0.1/a', 'http://10.0.0.1/a', 'http://169.254.169.254/a', 'http://[::1]/a', 'http://[::ffff:127.0.0.1]/a', 'https://user:pass@images.example/a'])('blocks unsafe URL %s', async url => {
    const opts = options(new Response(png));
    expect((await importImageURL(url, opts)).ok).toBe(false);
    expect(opts.fetch).not.toHaveBeenCalled();
  });
  it('blocks a hostname with even one private DNS answer', async () => {
    const opts = { ...options(new Response(png)), lookup: async () => [{ address: '8.8.8.8', family: 4 }, { address: '192.168.1.2', family: 4 }] };
    expect((await importImageURL('https://images.example/a', opts)).ok).toBe(false);
    expect(opts.fetch).not.toHaveBeenCalled();
  });
  it('validates redirects before fetching private addresses', async () => {
    const opts = options(new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/private' } }));
    expect((await importImageURL('https://images.example/a', opts)).ok).toBe(false);
    expect(opts.fetch).toHaveBeenCalledTimes(1);
  });
  it('follows safe relative redirects', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: '/image' } })).mockResolvedValueOnce(new Response(png, { headers: { 'content-type': 'image/png' } }));
    expect((await importImageURL('https://images.example/a', { lookup, fetch })).ok).toBe(true);
    expect(fetch.mock.calls[1][0]).toBe('https://images.example/image');
  });
  it('limits redirect loops', async () => {
    const opts = options(new Response(null, { status: 302, headers: { location: '/loop' } }));
    expect((await importImageURL('https://images.example/a', opts)).ok).toBe(false);
    expect(opts.fetch).toHaveBeenCalledTimes(4);
  });
  it.each(['image/svg+xml', 'text/html', 'application/octet-stream'])('rejects unsupported MIME %s', async mime => {
    expect((await importImageURL('https://images.example/a', options(new Response(png, { headers: { 'content-type': mime } })))).ok).toBe(false);
  });
  it('rejects bytes that do not match the claimed MIME', async () => {
    expect((await importImageURL('https://images.example/a', options(new Response('<html>no</html>', { headers: { 'content-type': 'image/png' } })))).ok).toBe(false);
  });
  it('caps both declared and streamed bytes', async () => {
    for (const response of [new Response(png, { headers: { 'content-type': 'image/png', 'content-length': '2097153' } }), new Response(Buffer.alloc(2097153), { headers: { 'content-type': 'image/png' } })]) {
      expect((await importImageURL('https://images.example/a', options(response))).ok).toBe(false);
    }
  });
  it('does not expose network error details', async () => {
    const result = await importImageURL('https://images.example/a', { lookup, fetch: async () => { throw new Error('private diagnostic token'); } });
    expect(result.ok).toBe(false);
    expect(result.error).not.toContain('private diagnostic');
  });
  it('times out even when DNS resolution hangs', async () => {
    vi.useFakeTimers();
    try {
      const pending = importImageURL('https://images.example/a', { lookup: () => new Promise(() => {}) });
      await vi.advanceTimersByTimeAsync(10000);
      expect((await pending).ok).toBe(false);
    } finally { vi.useRealTimers(); }
  });
  it.each(['image/jpeg', 'image/gif'])('accepts supported MIME signatures %s', async mime => {
    const bytes = mime === 'image/jpeg' ? Buffer.from('ffd8ffe00010', 'hex') : Buffer.from('GIF89a1234');
    expect((await importImageURL('https://images.example/a', options(new Response(bytes, { headers: { 'content-type': mime } })))).ok).toBe(true);
  });
  it.each(['0.1.2.3','100.64.0.1','172.16.0.1','192.0.0.1','192.88.99.1','198.18.0.1','198.19.0.1','198.51.100.1','203.0.113.1','224.0.0.1','2001:db8::1','2002:808:808::1','fd00::1','fe80::1'])('rejects nonpublic destination %s', async address => {
    const host = address.includes(':') ? `[${address}]` : address;
    const opts = options(new Response(png));
    expect((await importImageURL(`https://${host}/image`, opts)).ok).toBe(false);
    expect(opts.fetch).not.toHaveBeenCalled();
  });
  it.each([[], null, [{address:'not-an-IP',family:4}]])('rejects unusable DNS answers %j', async addresses => {
    const opts = { ...options(new Response(png)), lookup: async () => addresses };
    expect((await importImageURL('https://images.example/a', opts)).ok).toBe(false);
    expect(opts.fetch).not.toHaveBeenCalled();
  });
  it.each(['https://8.8.8.8/', 'https://[2606:4700:4700::1111]/'])('accepts public numeric addresses %s', async url => {
    const opts = options(new Response(png, {headers:{'content-type':'image/png'}}));
    expect((await importImageURL(url, opts)).ok).toBe(true);
    expect(opts.fetch).toHaveBeenCalledTimes(1);
  });
  it.each([undefined, {}, 42])('rejects non-string URLs without fetching', async url => {
    const opts = options(new Response(png));
    expect((await importImageURL(url, opts)).ok).toBe(false);
    expect(opts.fetch).not.toHaveBeenCalled();
  });
  it('rejects excessively long URLs', async () => {
    expect((await importImageURL(`https://images.example/${'a'.repeat(8200)}`, options(new Response(png)))).ok).toBe(false);
  });
  it.each([new Response(null,{status:404}),new Response(null,{status:302}),new Response(png),new Response(null,{headers:{'content-type':'image/png'}})])('rejects missing content and bad server responses', async response => {
    expect((await importImageURL('https://images.example/a', options(response))).ok).toBe(false);
  });
  it.each([
    ['image/png',Buffer.from([0x89])],
    ['image/jpeg',Buffer.from([0xff,0xd8])],
    ['image/jpeg',Buffer.from([0,0xd8,0xff])],
    ['image/jpeg',Buffer.from([0xff,0,0xff])],
    ['image/jpeg',Buffer.from([0xff,0xd8,0])],
    ['image/gif',Buffer.from('GIF00a')],
    ['image/webp',Buffer.from('RIFF')],
    ['image/webp',Buffer.from('NOPE1234WEBPVP8 data')],
    ['image/webp',Buffer.from('RIFF1234NOPEVP8 data')],
    ['image/webp',Buffer.from('RIFF1234WEBPNOPEdata')],
  ])('rejects invalid %s signatures', async (mime,bytes) => {
    expect((await importImageURL('https://images.example/a', options(new Response(bytes,{headers:{'content-type':mime}})))).ok).toBe(false);
  });
  it.each([['https:',https],['http:',http]])('pins the socket DNS lookup for %s', async (protocol,transport) => {
    const pin = vi.fn();
    const response = Object.assign(Readable.from([png]),{statusCode:200,headers:{'content-type':'image/png'}});
    const spy = vi.spyOn(transport,'get').mockImplementation((_url:any, config:any, ready:any) => {
      config.lookup('images.example',{all:true},pin);
      config.lookup('images.example',{},pin);
      ready(response);
      return new EventEmitter();
    });
    try {
      const result = await importImageURL(`${protocol}//images.example/a`,{lookup});
      expect(result.ok).toBe(true);
      expect(pin.mock.calls).toEqual([[null,[{address:'8.8.8.8',family:4}]],[null,'8.8.8.8',4]]);
      expect(lookup).toHaveBeenCalledWith('images.example',{all:true,verbatim:true});
    } finally { spy.mockRestore(); }
  });
  it('handles socket errors without leaking details', async () => {
    const spy = vi.spyOn(https,'get').mockImplementation(() => {
      const request = new EventEmitter();
      queueMicrotask(()=>request.emit('error',new Error('private connection detail')));
      return request;
    });
    try { expect((await importImageURL('https://images.example/a',{lookup})).ok).toBe(false); }
    finally { spy.mockRestore(); }
  });
  it('decodes the filename and safely preserves invalid percent escapes', async () => {
    for (const [name,alt] of [['My%20photo.png','My photo.png'],['bad%ff.png','bad%ff.png'],['%00photo.png','photo.png']]) {
      expect((await importImageURL(`https://images.example/${name}`,options(new Response(png,{headers:{'content-type':'image/png'}})))).alt).toBe(alt);
    }
  });
});
