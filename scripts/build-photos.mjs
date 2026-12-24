import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);
const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export async function buildPhotosPicker(destination){
  const executable=path.join(destination,'Contents','MacOS','PhotosPicker');
  await fs.mkdir(path.dirname(executable),{recursive:true});
  await fs.copyFile(path.join(project,'native','PhotosPicker-Info.plist'),path.join(destination,'Contents','Info.plist'));
  await run('/usr/bin/xcrun',['swiftc','-swift-version','5','-target',process.env.MAC_ARCH==='x64'?'x86_64-apple-macosx13.0':'arm64-apple-macosx13.0',path.join(project,'native','PhotosPicker.swift'),'-o',executable],{maxBuffer:2_000_000});
  await run('/usr/bin/codesign',['--force','--sign','-','--identifier','com.josephdrescher.joenotes.photos',destination]);
  return executable;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const destination=process.argv[2];
  if(!destination)throw Error('Provide the destination PhotosPicker.app path.');
  await buildPhotosPicker(path.resolve(destination));
  console.log('Built native Photos picker.');
}
