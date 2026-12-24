import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile),project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'joenotes-ipad-')),folder=path.join(temporary,'OrbitNotes-iPad'),release=path.join(project,'release');
try{
 await fs.mkdir(folder);await fs.cp(path.join(project,'dist'),folder,{recursive:true});
 await fs.copyFile(path.join(project,'scripts','IPAD-README.txt'),path.join(folder,'README.txt'));
 await fs.mkdir(release,{recursive:true});const target=path.join(release,'OrbitNotes-iPad.zip');await fs.rm(target,{force:true});
 await run('/usr/bin/zip',['-qr','-X',target,'OrbitNotes-iPad'],{cwd:temporary});
 console.log(`Packaged ${target}`);
}finally{await fs.rm(temporary,{recursive:true,force:true});}
