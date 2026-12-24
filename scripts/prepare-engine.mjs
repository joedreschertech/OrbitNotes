import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const dir=new URL('../public/joecells/',import.meta.url);
const {files}=JSON.parse(await readFile(new URL('runtime-manifest.json',dir),'utf8'));
if(process.env.VERCEL){
 const html=new URL('../dist/joecells/index.html',import.meta.url);
 await writeFile(html,(await readFile(html,'utf8')).replace('<head>','<head><meta name="split-engine">'));
}
for(const name of ['soffice.data','soffice.wasm']){
 const bytes=gunzipSync(await readFile(new URL('../../vendor/'+name+'.gz',dir)),{maxOutputLength:files[name].bytes});
 if(createHash('sha256').update(bytes).digest('hex')!==files[name].sha256)throw Error('Invalid engine asset '+name);
 if(process.env.VERCEL){
  const target=new URL('../dist/joecells/',import.meta.url);
  await mkdir(target,{recursive:true});
  for(let i=0;i<2;i++)await writeFile(new URL(name+'.'+i,target),bytes.subarray(i*Math.ceil(bytes.length/2),(i+1)*Math.ceil(bytes.length/2)));
 }else await writeFile(new URL(name,dir),bytes);
}
