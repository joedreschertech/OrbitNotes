import {cp,mkdir,lstat,readlink,rename,rm,symlink,writeFile,access} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {dirname,resolve} from 'node:path';
const require=createRequire(import.meta.url),source=dirname(require.resolve('pdfjs-dist/package.json'));
const destination=resolve(import.meta.dirname,'../public/pdfjs/6.4.299');
// Keep generated assets out of cloud-synced source folders. Repeated dev servers
// must not rewrite hundreds of files and create iCloud conflict copies.
const cache=resolve(source,'../.cache/joenotes-pdfjs/6.4.299');
try{await access(resolve(cache,'.ready'));}
catch{
 const temporary=`${cache}-${process.pid}-${Date.now()}`;
 await mkdir(temporary,{recursive:true});
 try{
  for(const directory of ['cmaps','standard_fonts','wasm','iccs'])await cp(resolve(source,directory),resolve(temporary,directory),{recursive:true});
  await cp(resolve(source,'LICENSE'),resolve(temporary,'LICENSE'));
  await writeFile(resolve(temporary,'.ready'),'6.4.299\n');
  try{await rename(temporary,cache);}catch(error){if(!['EEXIST','ENOTEMPTY'].includes(error.code))throw error;}
 }finally{await rm(temporary,{recursive:true,force:true});}
}
await mkdir(dirname(destination),{recursive:true});
let existing;try{existing=await lstat(destination);}catch(error){if(error.code!=='ENOENT')throw error;}
if(existing?.isSymbolicLink()&&await readlink(destination)===cache)process.exit(0);
if(existing)await rename(destination,resolve(dirname(cache),`previous-public-${Date.now()}`));
try{await symlink(cache,destination,'dir');}catch(error){if(error.code!=='EEXIST')throw error;}
