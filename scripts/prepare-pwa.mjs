import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),dist=process.env.JOENOTES_BUILD_OUTPUT?path.resolve(process.env.JOENOTES_BUILD_OUTPUT):path.join(project,'dist');
async function files(directory,relative=''){
 const entries=await fs.readdir(directory,{withFileTypes:true});
 return (await Promise.all(entries.map(entry=>entry.isDirectory()?files(path.join(directory,entry.name),path.posix.join(relative,entry.name)):path.posix.join(relative,entry.name)))).flat();
}
// Cache both app entry points, every lazy module, math/editor font and Home Screen icon.
const assets=(await files(dist)).filter(file=>!file.startsWith('joecells/')&&file!=='sw.js'&&!file.endsWith('.map')&&!file.split('/').some(part=>part.startsWith('.'))).sort();
if(!assets.includes('index.html')||!assets.includes('notebook.html'))throw new Error('Both OrbitNotes and notebook entry points must be built.');
const digest=createHash('sha256');
for(const asset of assets){digest.update(asset);digest.update(await fs.readFile(path.join(dist,asset)));}
const template=await fs.readFile(path.join(project,'public','sw.js'),'utf8');
await fs.writeFile(path.join(dist,'sw.js'),template.replace('__JOENOTES_BUILD__',digest.digest('hex').slice(0,16)).replace("['__JOENOTES_ASSETS__']",JSON.stringify(assets)));
console.log(`Prepared offline OrbitNotes with ${assets.length} app, notebook and font assets.`);
