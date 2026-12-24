import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const run=promisify(execFile),project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'joenotes-pwa-test-'));
try{
 for(const folder of ['scripts','public','dist/assets'])await fs.mkdir(path.join(temporary,folder),{recursive:true});
 for(const file of ['scripts/prepare-pwa.mjs','public/sw.js'])await fs.copyFile(path.join(project,file),path.join(temporary,file));
 const assets=['index.html','notebook.html','assets/pen.js','assets/pdf-export.js','assets/math-font.woff2','assets/alternate.ttf','manifest.webmanifest'];
 for(const asset of assets)await fs.writeFile(path.join(temporary,'dist',asset),asset);
 await fs.writeFile(path.join(temporary,'dist/assets/source.js.map'),'source map');
 const prepare=()=>run(process.execPath,[path.join(temporary,'scripts/prepare-pwa.mjs')]);
 await prepare();
 const source=await fs.readFile(path.join(temporary,'dist/sw.js'),'utf8');
 assert(!source.includes('__JOENOTES_'));
 for(const asset of assets)assert(source.includes(`"${asset}"`),`${asset} must be prepared offline`);
 assert(!source.includes('source.js.map'));
 await prepare();assert.equal(await fs.readFile(path.join(temporary,'dist/sw.js'),'utf8'),source,'Identical builds must retain the same cache version');
 await fs.writeFile(path.join(temporary,'dist/assets/pen.js'),'updated');await prepare();
 assert.notEqual(await fs.readFile(path.join(temporary,'dist/sw.js'),'utf8'),source,'Changed ink code must change the cache version');
 await fs.rm(path.join(temporary,'dist/notebook.html'));
 await assert.rejects(prepare(),error=>error.stderr.includes('Both OrbitNotes and notebook entry points must be built.'));
 console.log('PWA preparation passed: all entries, lazy modules and fonts cached; stable versions; incomplete builds rejected.');
}finally{await fs.rm(temporary,{recursive:true,force:true});}
