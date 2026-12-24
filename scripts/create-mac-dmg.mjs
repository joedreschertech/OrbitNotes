// Package an already built, signed OrbitNotes.app without installing or modifying it.
// Usage: node scripts/create-mac-dmg.mjs /path/OrbitNotes.app /path/OrbitNotes-Mac-arm64.dmg arm64
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';

const run=(cmd,args)=>new Promise((resolve,reject)=>{
  const child=spawn(cmd,args,{stdio:'inherit'});
  child.once('error',reject);
  child.once('exit',(code,signal)=>code===0?resolve():reject(new Error(cmd+' failed: '+(signal||code))));
});
async function sha256(file){
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function verifyApp(app,arch){
  await run('codesign',['--verify','--deep','--strict',app]);
  for(const binary of [path.join(app,'Contents','MacOS','OrbitNotes'),path.join(app,'Contents','Resources','PhotosPicker.app','Contents','MacOS','PhotosPicker')]){
    await run('lipo',['-verify_arch',arch==='x64'?'x86_64':'arm64',binary]);
  }
}
if(process.platform!=='darwin') throw new Error('macOS is required to create a disk image');
const [source,output,arch]=process.argv.slice(2);
if(!source||!output||!['arm64','x64'].includes(arch))throw new Error('Specify source app, output .dmg and arm64 or x64');
const app=path.resolve(source), target=path.resolve(output);
if(path.basename(app)!=='OrbitNotes.app'||!target.endsWith('.dmg'))throw new Error('Expected OrbitNotes.app and a .dmg output');
try{await fs.access(target);throw new Error('Refusing to overwrite an existing disk image');}catch(e){if(e.code!=='ENOENT')throw e;}
await fs.mkdir(path.dirname(target),{recursive:true});
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'orbitnotes-dmg-'));
const staging=path.join(temp,'staging'), mount=path.join(temp,'mounted');
let attached=false;
try{
  await verifyApp(app,arch);
  await fs.mkdir(staging);
  await run('ditto',[app,path.join(staging,'OrbitNotes.app')]);
  await fs.symlink('/Applications',path.join(staging,'Applications'));
  await run('hdiutil',['create','-srcfolder',staging,'-volname',arch==='arm64'?'OrbitNotes (Apple silicon)':'OrbitNotes (Intel)','-fs','HFS+','-format','UDZO','-imagekey','zlib-level=6',target]);
  await run('hdiutil',['verify',target]);
  await fs.mkdir(mount);
  await run('hdiutil',['attach','-readonly','-nobrowse','-mountpoint',mount,target]);attached=true;
  const installed=path.join(mount,'OrbitNotes.app');
  await verifyApp(installed,arch);
  if(await fs.readlink(path.join(mount,'Applications'))!=='/Applications')throw new Error('Missing drag-to-Applications shortcut');
  const archive=app=>path.join(app,'Contents','Resources','app.asar');
  if(await sha256(archive(app))!==await sha256(archive(installed)))throw new Error('Disk image does not match the original app');
  console.log('Verified drag-to-Applications disk image:',target);
}finally{
  if(attached)await run('hdiutil',['detach',mount]);
  await fs.rm(temp,{recursive:true,force:true});
}
