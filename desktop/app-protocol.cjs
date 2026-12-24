'use strict';
const path=require('node:path');
const fs=require('node:fs/promises');
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.webmanifest':'application/manifest+json','.wasm':'application/wasm','.woff':'font/woff','.woff2':'font/woff2','.ttf':'font/ttf','.otf':'font/otf','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon','.pdf':'application/pdf'};
const ISOLATION={'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff'};
const CALC_POLICY="default-src 'self'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-src 'self'";
function resolveAppPath(raw,root){
 try{
  const url=new URL(raw);
  if(url.protocol!=='joenotes:'||url.hostname!=='app'||url.username||url.password||url.port)return null;
  const decoded=decodeURIComponent(url.pathname);
  if(decoded.includes('\0')||decoded.includes('\\')||decoded.startsWith('//'))return null;
  const relative=decoded.slice(1)||'index.html';
  const resolved=path.resolve(root,relative);
  return resolved.startsWith(path.resolve(root)+path.sep)?resolved:null;
 }catch{return null;}
}
function appResponseHeaders(filename){
 return {...ISOLATION,'Content-Type':TYPES[path.extname(filename)]||'application/octet-stream',...(filename.includes(path.sep+'joecells'+path.sep)?{'Content-Security-Policy':CALC_POLICY}:{})};
}
function installAppProtocol(protocol,root,migration){
 const entry=fs.readFile(path.join(root,'index.html'),'utf8').then(html=>{
  const module=html.match(/<script\b[^>]*type="module"[^>]*src="([^"]+)"[^>]*><\/script>/);
  if(!module)throw new Error('The application entry point is missing.');
  return {html,module};
 });
 protocol.handle('joenotes',async request=>{
  const filename=resolveAppPath(request.url,root);
  if(!filename||!['GET','HEAD'].includes(request.method))return new Response('Not found',{status:404,headers:ISOLATION});
  try{
   if(new URL(request.url).pathname==='/origin-migration.js')return new Response(request.method==='HEAD'?null:migration((await entry).module[1]),{headers:{...ISOLATION,'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'}});
   const real=await fs.realpath(filename);
   const realRoot=await fs.realpath(root);
   if(!real.startsWith(realRoot+path.sep))return new Response('Not found',{status:404,headers:ISOLATION});
   let data=await fs.readFile(real);
   if(path.relative(root,filename)==='index.html'){
    const {html,module}=await entry;
    data=Buffer.from(html.replace(module[0],'<script type="module" src="./origin-migration.js"></script>'));
   }
   return new Response(request.method==='HEAD'?null:data,{headers:appResponseHeaders(real)});
  }catch{return new Response('Not found',{status:404,headers:ISOLATION});}
 });
}
module.exports={resolveAppPath,appResponseHeaders,installAppProtocol,CALC_POLICY};
