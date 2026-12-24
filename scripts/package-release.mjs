// Builds all four preview packages on macOS. This command never installs any
// app or publishes anything. Each build uses a fresh, private output directory.
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import * as asar from '@electron/asar';

const root=fileURLToPath(new URL('../',import.meta.url));
const version=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8')).version;
const names=['OrbitNotes-Mac-arm64.zip','OrbitNotes-Mac-x64.zip','OrbitNotes-Windows-x64.zip','OrbitNotes-Linux-x64.tar.gz'];
const dmgNames=['OrbitNotes-Mac-arm64.dmg','OrbitNotes-Mac-x64.dmg'];
const run=(cmd,args,options={})=>new Promise((res,rej)=>{
  const child=spawn(cmd,args,{cwd:root,stdio:'inherit',...options});
  child.once('error',rej);child.once('exit',(code,signal)=>code===0?res():rej(Error(cmd+' failed: '+(signal||code))));
});

async function checkAsar(file){
  const files=asar.listPackage(file);
  for(const item of files){
    const parts=item.split(/[\\/]/);
    if(parts.some(p=>/^\.env|^\.git$|^\.vercel$|^\.DS_Store$|^node_modules$|^vault\.json(?:[.-]|$)|^ai-(?:history|usage|credentials)\.json(?:[.-]|$)|\.map$/i.test(p)))throw Error('Private or development file in app archive');
  }
  for(const asset of ['package.json','LICENSE','dist/release.json','dist/third-party-licenses.md','dist/index.html','dist/joecells/soffice.wasm','dist/joecells/soffice.data','desktop/main.cjs']){
    if(!asar.statFile(file,asset)?.size)throw Error('Missing app asset: '+asset);
  }
  const metadata=JSON.parse(asar.extractFile(file,'package.json'));const release=JSON.parse(asar.extractFile(file,'dist/release.json'));
  if(metadata.version!==version||release.version!==version||metadata.productName!=='OrbitNotes')throw Error('App release metadata does not match source');
  const html=asar.extractFile(file,'dist/index.html').toString();
  if(!html.includes('Content-Security-Policy')||!html.includes('<title>OrbitNotes'))throw Error('Incorrect packaged entry point');
}

if(process.platform!=='darwin')throw Error('Run the complete release build on macOS');
if(!process.argv[2])throw Error('Provide a NEW, empty output directory');
const output=path.resolve(process.argv[2]);await fs.mkdir(output,{recursive:true,mode:0o700});
if((await fs.readdir(output)).length)throw Error('Refusing to write over any existing assets. Choose an empty directory.');
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'orbitnotes-release-verify-'));
try{
  if(process.argv[3]!=='--reuse-dist'){
    process.env.JOENOTES_BUILD_OUTPUT=path.join(temp,'dist');
    await run('npm',['run','build']);
  }
  for(const [i,arch] of ['arm64','x64'].entries()){
    await run(process.execPath,['scripts/build-mac.mjs'],{env:{...process.env,MAC_ARCH:arch}});
    const app=path.join(os.homedir(),'.cache','joenotes-build',...(arch==='x64'?['Intel']:[]),'OrbitNotes.app');
    const archive=path.join(output,names[i]);
    await run('ditto',['-c','-k','--norsrc','--noextattr','--keepParent',app,archive]);
    const extracted=path.join(temp,arch);
    await run('ditto',['-x','-k',archive,extracted]);
    const distApp=path.join(extracted,'OrbitNotes.app');const contents=path.join(distApp,'Contents');
    await run('codesign',['--verify','--deep','--strict',distApp]);
    for(const bin of [path.join(contents,'MacOS','OrbitNotes'),path.join(contents,'Resources','PhotosPicker.app','Contents','MacOS','PhotosPicker')])await run('lipo',['-verify_arch',arch==='x64'?'x86_64':'arm64',bin]);
    await checkAsar(path.join(contents,'Resources','app.asar'));
    for(const license of ['OrbitNotes-LICENSE.txt','Electron-LICENSE.txt','Chromium-licenses.html','Frontend-dependencies.md'])await fs.access(path.join(contents,'Resources','licenses',license));
    await run(process.execPath,['scripts/create-mac-dmg.mjs',distApp,path.join(output,dmgNames[i]),arch]);
    await fs.rm(extracted,{recursive:true,force:true});
  }
  await run(process.execPath,['scripts/build-portable.mjs',output]);
  await run('unzip',['-q','-j',path.join(output,names[2]),'OrbitNotes/resources/app.asar','-d',temp]);
  await checkAsar(path.join(temp,'app.asar'));
  await run('tar',['-xzf',path.join(output,names[3]),'-C',temp,'OrbitNotes/resources/app.asar']);
  await checkAsar(path.join(temp,'OrbitNotes/resources/app.asar'));
  const hashes=[];
  for(const name of [...dmgNames,...names]){
    const hash=createHash('sha256');
    for await(const chunk of createReadStream(path.join(output,name)))hash.update(chunk);
    hashes.push(hash.digest('hex')+'  '+name);
  }
  await fs.writeFile(path.join(output,'SHA256SUMS.txt'),hashes.join('\n')+'\n');
  await run('shasum',['-a','256','-c','SHA256SUMS.txt'],{cwd:output});
  console.log('Verified two disk images and four archives for OrbitNotes '+version+'. No release has been uploaded.');
}finally{await fs.rm(temp,{recursive:true,force:true});}
